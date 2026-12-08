package app

import (
	"context"
	"testing"

	"smartstage/internal/model"
	"smartstage/internal/playback"
)

func TestFadeStopsAudioLayersAndKeepsVideoPlaying(t *testing.T) {
	settings := model.DefaultConfig().Stage
	settings.FadeOutSeconds = 1.75
	s, f, _, _ := sceneSetup(t, settings)
	setAudioFlags(s, "music", false, true)
	setAudioFlags(s, "next", false, true)
	video := scenePlaying(t, s, f, "video")
	startLayer(t, s, f, "music")
	startLayer(t, s, f, "next")
	before := s.Snapshot(true)
	request := PlayRequest{RequestID: "fade-playing", InstanceID: before.InstanceID, StopEpoch: before.StopEpoch, Action: "fade"}
	ack, err := s.Play(request)
	if err != nil {
		t.Fatal(err)
	}
	faded := f.latest()
	if faded.AudioFadeSeconds != 1.75 || faded.VisualFadeSeconds != 0 || !faded.ForegroundMuted ||
		faded.ForegroundID != video.ForegroundID || faded.ForegroundPaused || faded.VideoBlackout || len(faded.AudioLayers) != 0 ||
		faded.MasterVolume != before.MasterVolume || ack.StopEpoch != before.StopEpoch+1 {
		t.Fatalf("Fade changed the wrong playback: %+v", faded)
	}
	if state := s.Snapshot(true); state.ActiveCueID != "video" || state.State != "playing" {
		t.Fatalf("The video did not keep its transport: %+v", state)
	}
	if duplicate, err := s.Play(request); err != nil || !duplicate.Duplicate || f.latest().Revision != faded.Revision {
		t.Fatalf("Fade retry produced a new scene: %+v, %v", duplicate, err)
	}
	if _, err := s.Play(PlayRequest{RequestID: "old-cue-after-fade", InstanceID: before.InstanceID, StopEpoch: before.StopEpoch, CueID: "music"}); err == nil {
		t.Fatal("Fade allowed a delayed cue to restart playback")
	}
}

func TestFadeToBlackAndStopKeepBackgroundVideoPrepared(t *testing.T) {
	settings := model.DefaultConfig().Stage
	settings.BackgroundCueID, settings.BackgroundAudio = "background-video", true
	settings.FadeOutVideo, settings.FadeOutSeconds = true, 2.45
	s, f, _, paths := sceneSetup(t, settings)
	if err := s.Stage(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	eventually(t, func() bool { return f.latest().BackgroundPath == paths["background-video"] })
	background := f.latest()
	if !background.StageEnabled || !background.BackgroundAudio || background.BackgroundAudioID == "" {
		t.Fatalf("Background video was not ready: %+v", background)
	}
	scenePlaying(t, s, f, "video")
	before := s.Snapshot(true)
	if _, err := s.Play(PlayRequest{RequestID: "fade-to-black", InstanceID: before.InstanceID, StopEpoch: before.StopEpoch, Action: "fade"}); err != nil {
		t.Fatal(err)
	}
	faded := f.latest()
	if !faded.StageEnabled || !faded.VideoBlackout || faded.ForegroundID != 0 || faded.BackgroundAudio ||
		faded.AudioFadeSeconds != 2.45 || faded.VisualFadeSeconds != 2.45 ||
		faded.BackgroundPath != background.BackgroundPath || faded.BackgroundAudioID != background.BackgroundAudioID {
		t.Fatalf("Fade to black discarded the background or used the wrong settings: %+v", faded)
	}
	f.events <- playback.Event{Kind: "stopped", Generation: faded.Generation, SceneRevision: faded.Revision, StageEnabled: true}
	eventually(t, func() bool { return s.Snapshot(true).State == "stopped" })
	if _, err := s.Stop(StopRequest{RequestID: "stop-after-blackout"}); err != nil {
		t.Fatal(err)
	}
	if stopped := f.latest(); stopped.VideoBlackout || !stopped.BackgroundAudio || !stopped.StageEnabled ||
		stopped.BackgroundPath != background.BackgroundPath || stopped.BackgroundAudioID != background.BackgroundAudioID {
		t.Fatalf("STOP did not restore the retained background: %+v", stopped)
	}
}
