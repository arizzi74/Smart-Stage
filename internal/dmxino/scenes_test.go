package dmxino

import (
	"context"
	"errors"
	"testing"
	"time"

	"smartstage/internal/model"
)

func TestSceneFadesBlankAndKeepsPairingOnCancellation(t *testing.T) {
	live := [Channels]byte{1: 8, 511: 25}
	frames := make(chan [Channels]byte, 128)
	m := openTestMixer(t, t.TempDir(), firmwareWithFrames(t, false, &live, make(chan byte, 128), frames), time.Second)
	state, err := m.Connect(t.Context(), sampleConnection.Address, sampleConnection.Code)
	if err != nil {
		t.Fatal(err)
	}
	layout := defaultSettings().Layout
	profile := &layout.Profiles[0]
	fixture := &profile.Fixtures[0]
	fixture.Masters = []bool{true, false, false, false, false, false, false, false}
	fixture.Presets = []Preset{{Name: "Warm", Levels: []int{200, 93, 0, 0, 0, 0, 0, 0}}}
	warm := PresetRef{Kind: "fixture", Fixture: fixture.Name, Name: "Warm"}
	scene := PresetRef{Kind: "scene", Name: "Entrance"}
	blank := PresetRef{Kind: "blank"}
	profile.Scenes = []Scene{
		{Name: scene.Name, Steps: []SceneStep{
			{Preset: warm, HoldSeconds: 0.15, FadeInSeconds: 0.2, FadeOutSeconds: 0.2},
			{Preset: blank},
		}},
		{Name: "Hold", Steps: []SceneStep{{Preset: warm, HoldSeconds: 3600}, {Preset: blank}}},
		{Name: "Stale", Steps: []SceneStep{{Preset: warm}, {Preset: PresetRef{Kind: "global", Name: "Removed"}}}},
	}
	profile.RemoteOrder = []PresetRef{scene, warm}
	profile.RemoteHidden = []PresetRef{warm}
	if _, err := m.SaveLayout(m.Settings().Revision, layout); err != nil {
		t.Fatal(err)
	}
	_, choices := m.CuePresets()
	if len(choices) != 4 || choices[0].RemotePosition != 2 || !choices[0].RemoteHidden || choices[1].RemotePosition != 1 || choices[1].Kind != "scene" || choices[1].RemoteHidden {
		t.Fatalf("wrong scene catalog and remote order: %+v", choices)
	}
	if err := m.ApplyCueDMX(t.Context(), scene.action(profile.Name)); err != nil {
		t.Fatal(err)
	}
	first := <-frames
	if first[0] != 0 || first[1] != 93 || first[511] != 25 {
		t.Fatalf("entrance must prepare non-masters first: %d %d %d", first[0], first[1], first[511])
	}
	var entrance, peak, exit bool
	for len(frames) > 0 {
		frame := <-frames
		if frame[0] > 0 && frame[0] < 200 {
			if peak {
				exit = true
			} else {
				entrance = true
			}
		}
		peak = peak || frame[0] == 200
	}
	got := m.Snapshot()
	if !entrance || !exit || got.Session != state.Session || got.Levels[0] != 0 || got.Levels[1] != 93 || got.Levels[511] != 0 {
		t.Fatalf("scene ramp or Blank failed: entrance %t, exit %t, final %d %d %d",
			entrance, exit, got.Levels[0], got.Levels[1], got.Levels[511])
	}
	if err := m.ApplyCueDMX(t.Context(), PresetRef{Kind: "scene", Name: "Stale"}.action(profile.Name)); !errors.Is(err, ErrPreset) || len(frames) != 0 {
		t.Fatalf("an invalid later step must leave the entire scene unapplied: %v", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		done <- m.ApplyCueDMX(ctx, model.DMXAction{Kind: "scene", Profile: profile.Name, Preset: "Hold"})
	}()
	select {
	case <-frames:
	case <-time.After(time.Second):
		t.Fatal("scene never played its first step")
	}
	cancel()
	select {
	case err := <-done:
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("wrong scene cancellation result: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("cancelled scene waited for its hold timer")
	}
	if state := m.Snapshot(); state.Session == 0 || state.Levels[0] != 200 || len(frames) != 0 {
		t.Fatal("cancelled scene dropped the connection or ran the next step")
	}
}
