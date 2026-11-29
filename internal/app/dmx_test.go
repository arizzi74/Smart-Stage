package app

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"smartstage/internal/model"
	"smartstage/internal/playback"
)

func TestDMXSceneCanStartFromPlaybackAndBeReplaced(t *testing.T) {
	s, native, _, _ := sceneSetup(t, model.StageSettings{})
	starts := make(chan string, 2)
	stops := make(chan string, 2)
	fromCue := model.DMXAction{Kind: "scene", Profile: "default", Preset: "Opening"}
	manual := model.DMXAction{Kind: "scene", Profile: "default", Preset: "Closing"}
	s.SetDMXConnected(true)
	s.SetDMXPresets(1, []model.DMXPreset{{DMXAction: fromCue}, {DMXAction: manual}})
	s.SetDMXControl(func(ctx context.Context, action model.DMXAction) error {
		starts <- action.Preset
		<-ctx.Done()
		stops <- action.Preset
		return ctx.Err()
	}, nil)
	config := s.Playlist()
	edit := PlaylistEdit{ExpectedRevision: config.PlaylistRevision}
	for _, cue := range config.Cues {
		item := CueEdit{ID: cue.ID, Label: cue.Label, Path: cue.Path}
		if cue.ID == "music" {
			item.DMX = &fromCue
		}
		edit.Cues = append(edit.Cues, item)
	}
	if _, err := s.EditPlaylist(edit); err != nil {
		t.Fatal(err)
	}
	expect := func(events <-chan string, want string) {
		t.Helper()
		select {
		case got := <-events:
			if got != want {
				t.Fatalf("got scene %q, want %q", got, want)
			}
		case <-time.After(time.Second):
			t.Fatalf("scene %q did not change", want)
		}
	}
	scenePlaying(t, s, native, "music")
	expect(starts, fromCue.Preset)
	if err := s.PlayDMXScene(manual.Profile, manual.Preset); err != nil {
		t.Fatal(err)
	}
	expect(stops, fromCue.Preset)
	expect(starts, manual.Preset)
	if err := s.WaitForDMXSceneStop(t.Context()); err != nil {
		t.Fatal(err)
	}
	expect(stops, manual.Preset)
	if snapshot := s.Snapshot(true); snapshot.DMXError != "" || snapshot.State != "playing" {
		t.Fatalf("scene cancellation reported an error or interrupted playback: %+v", snapshot)
	}
}

func TestDefaultBackgroundDMXOnlyRecallsOnVisualActivation(t *testing.T) {
	action := model.DMXAction{Kind: "scene", Profile: "default", Preset: "Lobby"}
	s, native, _, paths := sceneSetup(t, model.StageSettings{BackgroundCueID: "backdrop", BackgroundDMX: action})
	applied := make(chan model.DMXAction, 8)
	s.SetDMXControl(func(_ context.Context, look model.DMXAction) error {
		applied <- look
		return nil
	}, nil)
	eventually(t, func() bool { return native.latest().BackgroundPath == paths["backdrop"] })
	expect := func() {
		t.Helper()
		select {
		case got := <-applied:
			if got != action {
				t.Fatalf("wrong default lighting: %+v", got)
			}
		case <-time.After(time.Second):
			t.Fatal("default background did not recall the configured lighting")
		}
	}
	if err := s.Stage(t.Context(), true); err != nil {
		t.Fatal(err)
	}
	expect()
	sceneStageCompletion(t, s, native, native.latest())
	scenePlaying(t, s, native, "music")
	s.mu.Lock()
	recalls := s.dmxSequence
	s.mu.Unlock()
	if recalls != 1 {
		t.Fatalf("audio playback changed background lighting %d times", recalls)
	}
	scenePlaying(t, s, native, "video")
	if _, err := s.Stop(StopRequest{RequestID: "stop-video-background"}); err != nil {
		t.Fatal(err)
	}
	expect()
	if _, err := play(s, "background-video", "select-background-override"); err != nil {
		t.Fatal(err)
	}
	eventually(t, func() bool { return native.latest().BackgroundPath == paths["background-video"] })
	if _, err := play(s, "background-video", "restore-default-dmx"); err != nil {
		t.Fatal(err)
	}
	expect()
	if err := s.Stage(t.Context(), false); err != nil {
		t.Fatal(err)
	}
	if err := s.Stage(t.Context(), true); err != nil {
		t.Fatal(err)
	}
	expect()
	if s.Snapshot(false).Stage.BackgroundDMX.Kind != "" || s.Snapshot(true).Stage.BackgroundDMX != action {
		t.Fatal("default DMX assignment should be visible in Admin only")
	}
	exported, err := s.ExportPlaylist()
	if err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(exported)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := DecodePlaylist(strings.NewReader(string(body)))
	if err != nil || decoded.Stage.BackgroundDMX != action {
		t.Fatalf("the default background lighting was lost in the playlist file: %v", err)
	}
}

func TestDMXCuesAndRemotePresets(t *testing.T) {
	s, native, _, _ := sceneSetup(t, model.StageSettings{})
	global := model.DMXAction{Kind: "global", Profile: "default", Preset: "Opening"}
	black := model.DMXAction{Kind: "black"}
	applied := make(chan model.DMXAction, 8)
	interruptions := 0
	s.SetDMXControl(func(_ context.Context, action model.DMXAction) error {
		applied <- action
		return nil
	}, func() { interruptions++ })
	s.SetDMXPresets(1, []model.DMXPreset{{DMXAction: global, Color: "#21a05f"}})
	config := s.Playlist()
	edit := PlaylistEdit{ExpectedRevision: config.PlaylistRevision}
	for _, cue := range config.Cues {
		item := CueEdit{ID: cue.ID, Label: cue.Label, Path: cue.Path}
		switch cue.ID {
		case "music":
			item.DMX = &global
		case "image":
			item.DMX = &black
		}
		edit.Cues = append(edit.Cues, item)
	}
	saved, err := s.EditPlaylist(edit)
	if err != nil {
		t.Fatal(err)
	}
	waitAction := func(want model.DMXAction) {
		t.Helper()
		select {
		case got := <-applied:
			if got != want {
				t.Fatalf("DMX action = %+v, want %+v", got, want)
			}
		case <-time.After(time.Second):
			t.Fatalf("did not receive DMX action %+v", want)
		}
	}
	presets := s.Snapshot(true).DMXPresets
	state := s.Snapshot(false)
	request := PlayRequest{RequestID: "dmx-hidden-001", InstanceID: state.InstanceID, StopEpoch: state.StopEpoch, Action: "dmx", CueID: presets[0].ID}
	if len(state.DMXPresets) != 0 {
		t.Fatal("remote received DMX presets before opt-in")
	}
	if _, err := s.Play(request); err == nil {
		t.Fatal("remote recalled a preset before opt-in")
	}
	blackRequest := request
	blackRequest.RequestID, blackRequest.CueID = "dmx-black-001", "black"
	if _, err := s.Play(blackRequest); err == nil {
		t.Fatal("remote accepted a blackout before opt-in")
	}
	if _, err := play(s, "music", "dmx-music-001"); err != nil {
		t.Fatal(err)
	}
	eventually(t, func() bool { return native.latest().ForegroundID != 0 })
	if len(applied) != 0 {
		t.Fatal("DMX ran before playback started")
	}
	scene := native.latest()
	event := playback.Event{Kind: "playing", Generation: scene.ForegroundID, SceneRevision: scene.Revision, TransportRevision: scene.TransportRevision}
	s.nativeEvent(event)
	waitAction(global)
	s.nativeEvent(event)
	if _, err := play(s, "image", "dmx-image-001"); err != nil {
		t.Fatal(err)
	}
	waitAction(black)

	file, err := s.ExportPlaylist()
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(file)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := DecodePlaylist(strings.NewReader(string(data)))
	if err != nil || decoded.Cues[0].DMX != global || decoded.Cues[2].DMX != black {
		t.Fatalf("playlist round trip lost DMX actions: %v", err)
	}
	enabled := true
	edit = PlaylistEdit{ExpectedRevision: saved.PlaylistRevision, ShowDMXSection: &enabled}
	for _, cue := range saved.Cues {
		edit.Cues = append(edit.Cues, CueEdit{ID: cue.ID, Label: cue.Label, Path: cue.Path})
	}
	updated, err := s.EditPlaylist(edit)
	if err != nil || updated.Cues[0].DMX != global || !updated.ShowDMXSection {
		t.Fatalf("enabling the remote row lost the saved lighting assignment: %v", err)
	}
	state = s.Snapshot(false)
	if !state.ShowDMXSection || len(state.DMXPresets) != 1 || state.DMXPresets[0].Color != "#21a05f" {
		t.Fatalf("remote DMX catalog was not enabled: %+v", state.DMXPresets)
	}
	request.RequestID = "dmx-remote-001"
	if _, err := s.Play(request); err != nil {
		t.Fatal(err)
	}
	waitAction(global)
	if ack, err := s.Play(request); err != nil || !ack.Duplicate {
		t.Fatalf("duplicate recall was not idempotent: %+v %v", ack, err)
	}
	if state := s.Snapshot(true); state.ActiveCueID != "music" || state.State != "playing" {
		t.Fatal("remote lighting interrupted the music")
	}
	s.SetDMXPresets(2, []model.DMXPreset{{DMXAction: global, RemoteHidden: true}})
	if len(s.Snapshot(false).DMXPresets) != 0 || len(s.Snapshot(true).DMXPresets) != 1 {
		t.Fatal("remote visibility affected the Admin catalog or leaked hidden items")
	}
	request.RequestID = "dmx-hidden-after-save"
	if _, err := s.Play(request); err == nil {
		t.Fatal("remote recalled a hidden preset using a stale button")
	}
	s.SetDMXPresets(3, nil)
	request.RequestID = "dmx-deleted-001"
	if _, err := s.Play(request); err == nil {
		t.Fatal("remote recalled a deleted preset")
	}
	if _, err := s.Play(blackRequest); err != nil {
		t.Fatalf("remote blackout should work with no saved presets: %v", err)
	}
	waitAction(black)
	if ack, err := s.Play(blackRequest); err != nil || !ack.Duplicate {
		t.Fatalf("duplicate blackout was not idempotent: %+v %v", ack, err)
	}
	if interruptions != 1 {
		t.Fatalf("fade interruptions = %d, want 1", interruptions)
	}
	if state := s.Snapshot(true); state.ActiveCueID != "music" || state.State != "playing" {
		t.Fatal("remote blackout interrupted playback")
	}
}
