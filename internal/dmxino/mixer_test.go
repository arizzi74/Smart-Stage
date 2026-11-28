package dmxino

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"testing"
	"time"
)

var sampleConnection = Connection{Address: "192.168.1.23", Code: "012345"}

func openTestMixer(t *testing.T, dir string, client *http.Client, window time.Duration) *Mixer {
	t.Helper()
	m, err := openMixer(t.Context(), dir, client, window, 10*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Close)
	return m
}

func TestMixerPersistsConnectionLayoutAndPresetsAndAutoReconnects(t *testing.T) {
	dir := t.TempDir()
	levels := [512]byte{0: 19, 99: 87, 100: 23, 109: 91, 511: 58}
	commands := make(chan byte, 32)
	client := firmware(t, false, &levels, commands)
	m := openTestMixer(t, dir, client, time.Second)
	if m.Settings().Layout.Active != DefaultProfile {
		t.Fatal("new mixers should use the default configuration")
	}
	state, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil || state.Session == 0 {
		t.Fatalf("pairing: %v", err)
	}
	layout := defaultSettings().Layout
	layout.Profiles[0].Fixtures[0].Name = "Wash"
	named := Profile{Name: "Theatre", Fixtures: []Fixture{{Name: "Spot", Start: 101,
		Labels:  []string{"Intensity", "Red", "Green", "Blue", "", "", "", ""},
		Presets: []Preset{{Name: "Opening", Levels: []int{21, 42, 63, 84, 0, 128, 255, 10}}},
	}}}
	layout.Profiles = append(layout.Profiles, named)
	layout.Active = named.Name
	saved, err := m.SaveLayout(m.Settings().Revision, layout)
	if err != nil || saved.Connection != sampleConnection {
		t.Fatalf("save layout: %v", err)
	}
	if _, err := m.SaveLayout(saved.Revision-1, layout); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale layout edit: %v", err)
	}
	path := filepath.Join(dir, "dmx.json")
	original, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	stat, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && stat.Mode().Perm() != 0600 {
		t.Fatalf("credential file permissions: %o", stat.Mode().Perm())
	}
	var alternate Settings
	if err := json.Unmarshal(original, &alternate); err != nil {
		t.Fatal(err)
	}
	alternate.Layout.Profiles[1].Fixtures[0].Presets[0].Levels[0] = 999
	if _, err := m.SaveLayout(saved.Revision, alternate.Layout); !errors.Is(err, ErrSettings) {
		t.Fatalf("invalid preset accepted: %v", err)
	}
	afterFailure, err := os.ReadFile(path)
	if err != nil || string(afterFailure) != string(original) {
		t.Fatal("failed layout edit replaced the previous config")
	}
	m.Close()

	m = openTestMixer(t, dir, client, time.Second)
	<-m.autoDone
	state = m.Snapshot()
	if state.Session == 0 || state.Levels[100] != 23 || m.Settings().Connection != sampleConnection {
		t.Fatal("saved connection failed to reopen and read current levels")
	}
	reopened := m.Settings()
	if reopened.Layout.Active != "Theatre" || reopened.Layout.Profiles[0].Fixtures[0].Name != "Wash" || reopened.Layout.Profiles[1].Fixtures[0].Labels[0] != "Intensity" {
		t.Fatal("saved layouts or channel labels did not survive reopening")
	}
	for len(commands) > 0 {
		if command := <-commands; command == writeUniverse || command == writeChannel {
			t.Fatal("reconnection or config editing changed lighting output")
		}
	}
	recalled, err := m.Recall(t.Context(), state.Session, reopened.Revision, "Spot", "Opening")
	if err != nil || recalled.Levels == nil {
		t.Fatalf("recall: %v", err)
	}
	for i, value := range named.Fixtures[0].Presets[0].Levels {
		if recalled.Levels[100+i] != byte(value) {
			t.Fatalf("channel %d did not apply the saved level", 101+i)
		}
	}
	if recalled.Levels[99] != 87 || recalled.Levels[109] != 91 || recalled.Levels[511] != 58 {
		t.Fatal("recall disturbed channels outside the selected fixture")
	}
	if <-commands != readUniverse || <-commands != writeUniverse {
		t.Fatal("recall must read existing levels and send the fixture as one universe update")
	}
}

func TestStartupReconnectStopsAtDeadlineUntilManualConnect(t *testing.T) {
	dir := t.TempDir()
	settings := defaultSettings()
	settings.Connection = sampleConnection
	if err := saveSettings(filepath.Join(dir, "dmx.json"), settings); err != nil {
		t.Fatal(err)
	}
	var online atomic.Bool
	var attempts atomic.Int32
	device := firmware(t, false, new([512]byte), make(chan byte, 16))
	client := &http.Client{Transport: testTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path == "/v2/pair/start" {
			attempts.Add(1)
		}
		if !online.Load() {
			return nil, errors.New("offline")
		}
		return device.Transport.RoundTrip(req)
	})}
	m := openTestMixer(t, dir, client, 120*time.Millisecond)
	select {
	case <-m.autoDone:
	case <-time.After(3 * time.Second):
		t.Fatal("reconnect failed to stop at its deadline")
	}
	before := attempts.Load()
	if before < 2 || m.Snapshot().Reconnect != "timedOut" {
		t.Fatalf("expected retry then timeout: %d attempts, %s", before, m.Snapshot().Reconnect)
	}
	online.Store(true)
	// Refreshing the popup status and saved fields never starts another pair.
	for range 3 {
		if m.Settings().Connection != sampleConnection || m.Snapshot().Session != 0 {
			t.Fatal("saved fields or disconnected state changed after timeout")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if attempts.Load() != before {
		t.Fatal("startup pairing continued after its retry window")
	}
	state, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil || state.Session == 0 || attempts.Load() != before+1 || m.Snapshot().Reconnect != "" {
		t.Fatalf("manual connection after timeout: %v", err)
	}
}

func TestManualConnectCancelsAnInFlightStartupAttempt(t *testing.T) {
	dir := t.TempDir()
	settings := defaultSettings()
	settings.Connection = sampleConnection
	if err := saveSettings(filepath.Join(dir, "dmx.json"), settings); err != nil {
		t.Fatal(err)
	}
	started := make(chan struct{})
	var attempts atomic.Int32
	device := firmware(t, false, new([512]byte), make(chan byte, 16))
	client := &http.Client{Transport: testTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path == "/v2/pair/start" && attempts.Add(1) == 1 {
			close(started)
			<-req.Context().Done()
			return nil, req.Context().Err()
		}
		return device.Transport.RoundTrip(req)
	})}
	m := openTestMixer(t, dir, client, 30*time.Second)
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("startup did not try saved DMXino")
	}
	if m.Snapshot().Reconnect != "retrying" {
		t.Fatal("a pending pair must expose startup progress without waiting for the controller")
	}
	ctx, cancel := context.WithTimeout(t.Context(), time.Second)
	defer cancel()
	state, err := m.Connect(ctx, sampleConnection.Address, sampleConnection.Code)
	if err != nil || state.Session == 0 || attempts.Load() != 2 {
		t.Fatalf("manual connect did not take over from startup: %v", err)
	}
}

func TestMixerFadesOnlyMarkedMasterChannels(t *testing.T) {
	levels := [512]byte{8: 93, 9: 200, 10: 59, 11: 80, 12: 147, 17: 251}
	commands := make(chan byte, 40)
	device := firmware(t, false, &levels, commands)
	var frames [][Channels]byte
	client := &http.Client{Transport: testTransport(func(req *http.Request) (*http.Response, error) {
		response, err := device.Transport.RoundTrip(req)
		if len(commands) != 0 {
			for len(commands) > 0 {
				if <-commands == writeUniverse {
					frames = append(frames, levels)
				}
			}
		}
		return response, err
	})}
	m := openTestMixer(t, t.TempDir(), client, time.Second)
	connected, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil {
		t.Fatal(err)
	}
	layout := defaultSettings().Layout
	f := &layout.Profiles[0].Fixtures[0]
	f.Start = 10
	f.Masters = []bool{true, false, true, false, false, false, false, false}
	f.Presets = []Preset{{Name: "Bright", Levels: []int{233, 211, 121, 181, 140, 130, 120, 110}}}
	saved, err := m.SaveLayout(m.Settings().Revision, layout)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.Fade(t.Context(), connected.Session, saved.Revision, f.Name, "", 0); !errors.Is(err, ErrFadeDuration) {
		t.Fatalf("duration validation: %v", err)
	}
	out, err := m.Fade(t.Context(), connected.Session, saved.Revision, f.Name, "", 300)
	if err != nil || out.Levels[9] != 0 || out.Levels[11] != 0 {
		t.Fatalf("fade out did not reach zero: %v", err)
	}
	outFrames := len(frames)
	in, err := m.Fade(t.Context(), connected.Session, saved.Revision, f.Name, "Bright", 300)
	if err != nil || in.Levels[9] != 233 || in.Levels[11] != 121 {
		t.Fatalf("fade in did not reach the preset: %v", err)
	}
	if outFrames < 2 || len(frames)-outFrames < 2 || frames[0][9] == 0 || frames[0][9] == 200 || frames[outFrames][9] == 0 || frames[outFrames][9] == 233 {
		t.Fatal("fade did not emit intermediate dimmer levels")
	}
	for _, frame := range frames {
		for i, value := range connected.Levels {
			if i != 9 && i != 11 && frame[i] != value {
				t.Fatalf("fade altered unmarked channel %d", i+1)
			}
		}
	}

	updated := defaultSettings().Layout
	withFades := &updated.Profiles[0].Fixtures[0]
	*withFades = *f
	withFades.Presets = []Preset{
		{Name: "Mixed", Levels: []int{250, 38, 60, 50, 0, 0, 0, 0}, FadeIn: true, FadeOut: true},
		{Name: "Fade down only", Levels: []int{130, 18, 200, 10, 0, 0, 0, 0}, FadeOut: true},
	}
	saved, err = m.SaveLayout(saved.Revision, updated)
	if err != nil {
		t.Fatal(err)
	}
	onDisk, err := loadSettings(m.path)
	if err != nil || !onDisk.Layout.Profiles[0].Fixtures[0].Presets[0].FadeIn || !onDisk.Layout.Profiles[0].Fixtures[0].Presets[0].FadeOut {
		t.Fatal("preset fade flags were not written to disk")
	}

	frames = nil
	started := time.Now()
	mixed, err := m.Recall(t.Context(), connected.Session, saved.Revision, f.Name, "Mixed")
	if err != nil || len(frames) < 3 || time.Since(started) < time.Second || mixed.Levels[9] != 250 || mixed.Levels[11] != 60 {
		t.Fatalf("recall did not ramp both directions for a second: %v", err)
	}
	if frames[0][9] != 233 || frames[0][11] != 121 || frames[0][10] != 38 || frames[0][12] != 50 {
		t.Fatal("first recall frame must set non-master channels before moving the masters")
	}
	if frames[1][9] <= 233 || frames[1][9] >= 250 || frames[1][11] >= 121 || frames[1][11] <= 60 {
		t.Fatal("both master channels must ramp in the requested directions")
	}
	for _, frame := range frames {
		if frame[8] != 93 || frame[17] != 251 || frame[10] != 38 || frame[12] != 50 {
			t.Fatal("recall changed another fixture or delayed the non-master channels")
		}
	}

	frames = nil
	down, err := m.Recall(t.Context(), connected.Session, saved.Revision, f.Name, "Fade down only")
	if err != nil || len(frames) < 4 || down.Levels[9] != 130 || down.Levels[11] != 200 {
		t.Fatalf("direction-specific recall did not reach its targets: %v", err)
	}
	if frames[0][9] != 250 || frames[0][11] != 60 || frames[0][10] != 18 ||
		frames[1][9] != 250 || frames[1][11] != 200 || frames[2][9] >= 250 || frames[2][9] <= 130 {
		t.Fatal("Fade Out must snap increasing masters after the non-master write and ramp decreasing masters")
	}
}
