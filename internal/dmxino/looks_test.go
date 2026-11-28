package dmxino

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"smartstage/internal/model"
)

func patchFixture(name string, start int, masters []bool) Fixture {
	return Fixture{Name: name, Start: start, Labels: make([]string, Faders), Masters: masters, Presets: []Preset{}}
}

func TestBlackInterruptsAnActiveFadeAndRetiresQueuedWrites(t *testing.T) {
	live := [Channels]byte{9: 200, 10: 71, 11: 72, 29: 221, 49: 231, 511: 199}
	commands := make(chan byte, 64)
	m := openTestMixer(t, t.TempDir(), firmware(t, false, &live, commands), time.Second)
	state, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil {
		t.Fatal(err)
	}
	layout := defaultSettings().Layout
	layout.Profiles[0].Fixtures = []Fixture{
		patchFixture("Wash", 10, []bool{true, false, false, false, false, false, false, false}),
		patchFixture("LED", 30, nil),
	}
	settings, err := m.SaveLayout(m.Settings().Revision, layout)
	if err != nil {
		t.Fatal(err)
	}
	for len(commands) > 0 {
		<-commands
	}
	fade := make(chan error, 1)
	go func() {
		_, err := m.Fade(t.Context(), state.Session, settings.Revision, "Wash", "", 10000)
		fade <- err
	}()
	deadline := time.After(2 * time.Second)
waitForFade:
	for {
		select {
		case command := <-commands:
			if command == writeUniverse {
				break waitForFade
			}
		case <-deadline:
			t.Fatal("initial fade did not write a frame")
		}
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	black, err := m.Black(ctx)
	if err != nil || black.Session <= state.Session || black.Levels == nil {
		t.Fatalf("BLACK failed to preempt fade: %v", err)
	}
	if err := <-fade; !errors.Is(err, ErrBlackInterrupted) {
		t.Fatalf("fade was not interrupted: %v", err)
	}
	for i, level := range black.Levels {
		var want byte
		switch i {
		case 10:
			want = 71
		case 11:
			want = 72
		}
		if level != want {
			t.Fatalf("channel %d after BLACK = %d, want %d", i+1, level, want)
		}
	}
	if err := m.Write(t.Context(), state.Session, 10, 255); !errors.Is(err, ErrSession) {
		t.Fatalf("queued fader was allowed to relight the fixture: %v", err)
	}
	if err := m.Write(t.Context(), black.Session, 10, 42); err != nil {
		t.Fatalf("fresh intentional fader edit: %v", err)
	}
}

func TestGlobalPresetAndPortableConfiguration(t *testing.T) {
	levels := [Channels]byte{0: 80, 7: 33, 8: 90, 19: 15, 99: 82, 106: 30, 511: 77}
	commands := make(chan byte, 64)
	m := openTestMixer(t, t.TempDir(), firmware(t, false, &levels, commands), time.Second)
	state, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil {
		t.Fatal(err)
	}
	layout := defaultSettings().Layout
	front := patchFixture("Front", 1, []bool{true, false, false, false, false, false, false, false})
	front.Labels[0] = "Dimmer"
	front.Presets = []Preset{{Name: "Opening", Levels: []int{80, 10, 20, 0, 0, 0, 0, 0}, FadeIn: true}}
	layout.Profiles[0].Fixtures = []Fixture{front, patchFixture("Back", 100, nil), patchFixture("End", 512, nil)}
	settings, err := m.SaveLayout(m.Settings().Revision, layout)
	if err != nil {
		t.Fatal(err)
	}
	settings, err = m.SaveGlobalPreset(t.Context(), state.Session, settings.Revision, "Show")
	if err != nil || len(settings.Layout.Profiles[0].GlobalPresets[0].Levels) != 17 {
		t.Fatalf("save live fixture levels: %v", err)
	}
	if _, err := m.SaveGlobalPreset(t.Context(), state.Session, settings.Revision-1, "Stale"); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale global save: %v", err)
	}
	layout = m.Settings().Layout
	layout.Profiles = slices.Clone(layout.Profiles)
	layout.Profiles[0].GlobalPresets = slices.Clone(layout.Profiles[0].GlobalPresets)
	layout.Profiles[0].GlobalPresets[0].Color = "#a9015f"
	settings, err = m.SaveLayout(settings.Revision, layout)
	if err != nil {
		t.Fatal(err)
	}
	settings, err = m.SaveGlobalPreset(t.Context(), state.Session, settings.Revision, "Show")
	if err != nil || settings.Layout.Profiles[0].GlobalPresets[0].Color != "#a9015f" {
		t.Fatalf("saving a global preset lost its color: %v", err)
	}
	for _, channel := range []int{1, 8, 20, 100, 107, 512} {
		if err := m.Write(t.Context(), state.Session, channel, 123); err != nil {
			t.Fatal(err)
		}
	}
	revision, choices := m.CuePresets()
	if revision != settings.Revision || len(choices) != 2 || choices[0].Color != "#a9015f" || choices[1].Fixture != "Front" {
		t.Fatalf("wrong active DMX choices: %+v", choices)
	}
	err = m.ApplyCueDMX(t.Context(), choices[0].DMXAction)
	recalled := m.Snapshot()
	if err != nil || recalled.Levels[0] != 80 || recalled.Levels[7] != 33 || recalled.Levels[99] != 82 ||
		recalled.Levels[106] != 30 || recalled.Levels[511] != 77 || recalled.Levels[19] != 123 {
		t.Fatalf("global recall changed the wrong range or missed a fixture: %v", err)
	}
	document, err := m.ExportConfiguration(settings.Revision)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(document)
	if err != nil || bytes.Contains(raw, []byte(sampleConnection.Code)) || bytes.Contains(raw, []byte(sampleConnection.Address)) {
		t.Fatal("configuration export includes DMXino connection details")
	}
	document, err = DecodeConfiguration(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	for len(commands) > 0 {
		<-commands
	}
	imported, err := m.ImportConfiguration(settings.Revision, document)
	if err != nil || imported.Layout.Active != "default (2)" || imported.Connection != sampleConnection || len(commands) != 0 {
		t.Fatalf("import should create a copy and preserve connection and live output: %v", err)
	}
	newProfile := imported.Layout.activeProfile()
	if len(newProfile.GlobalPresets) != 1 || newProfile.GlobalPresets[0].Color != "#a9015f" || len(newProfile.Fixtures) != 3 || !newProfile.Fixtures[0].Masters[0] || !newProfile.Fixtures[0].Presets[0].FadeIn {
		t.Fatal("configuration copy omitted fixture flags or presets")
	}
	if err := m.ApplyCueDMX(t.Context(), model.DMXAction{Kind: "global", Profile: "default", Preset: "Show"}); !errors.Is(err, ErrPreset) {
		t.Fatalf("recalled a preset from an inactive configuration: %v", err)
	}
	if _, err := DecodeConfiguration(strings.NewReader(`{"format":"smartstage-dmx","version":1,"connection":{"code":"012345"}}`)); !errors.Is(err, ErrConfigurationFile) {
		t.Fatalf("configuration import accepted credentials: %v", err)
	}
	document.Version = 2
	if _, err := m.ImportConfiguration(imported.Revision, document); !errors.Is(err, ErrConfigurationFile) {
		t.Fatalf("configuration import accepted an unsupported schema: %v", err)
	}
}
