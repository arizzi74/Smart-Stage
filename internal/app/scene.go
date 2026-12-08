package app

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"time"

	"smartstage/internal/model"
	"smartstage/internal/playback"
)

type presentationSource struct {
	lighting                        cueLighting
	id                              uint64
	cueID, path, kind, audioID      string
	hasAudio                        bool
	muted, mixAudio                 bool
	state                           string
	duration                        float64
	position                        float64
	paused                          bool
	seekPending                     bool
	transportRevision, seekRevision uint64
	seekSeconds                     float64
}

type visualJob struct {
	ctx                   context.Context
	sequence, stageSerial uint64
	cue                   model.Cue
	outputs               model.Outputs
	audio                 bool
	lighting              cueLighting
}

type StageEdit struct {
	ExpectedRevision uint64              `json:"expectedRevision"`
	Settings         model.StageSettings `json:"settings"`
}

type fadeOutState struct {
	seconds float64
	black   bool
}

func (s *Service) fadePlaybackLocked() error {
	black := s.config.Stage.FadeOutVideo && (s.foreground.kind == "video" ||
		(s.stageDesired && s.image.path == "" && s.background.kind == "video"))
	backgroundAudio := s.stageDesired && s.backgroundAudioEligibleLocked() && s.fadeOut.seconds == 0
	if s.foreground.id == 0 && len(s.audioLayers) == 0 && s.newestPendingLocked() == nil && !backgroundAudio && !black {
		return nil
	}
	s.invalidateLocked()
	s.state.StopEpoch++
	s.fadeOut = fadeOutState{seconds: s.config.Stage.FadeButtonSeconds(), black: black || s.fadeOut.black}
	if s.foreground.kind == "audio" || black {
		s.foreground = presentationSource{}
	}
	s.audioLayers = nil
	if black || s.pendingImageID != "" {
		s.clearImageLocked()
	}
	s.syncSelectedLocked()
	if s.state.State == "stopped" {
		s.state.State = "stopping"
	}
	s.state.LastError = ""
	if err := s.applySceneLocked(false); err != nil {
		s.failLocked(err.Error())
		return err
	}
	s.changedLocked()
	return nil
}

func imageFile(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".tif", ".tiff", ".heic", ".heif", ".webp", ".avif", ".ico":
		return true
	}
	return false
}

func (s *Service) applySceneLocked(hard bool) (err error) {
	defer func() {
		if err == nil {
			s.updateDefaultBackgroundDMXLocked()
		}
	}()
	s.sceneRevision++
	s.sceneGeneration = s.generationSequence
	audioFade, visualFade := 0.0, 0.0
	if s.config.Stage.AudioFadeEnabled && !hard {
		audioFade = s.config.Stage.AudioFadeSeconds
	}
	if s.config.Stage.VisualFadeEnabled && !hard {
		visualFade = s.config.Stage.VisualFadeSeconds
	}
	if !hard && s.fadeOut.seconds > 0 {
		// A later mixed cue uses the normal transition while the previous
		// soundtrack stays muted until an explicit replacement or STOP.
		if len(s.audioLayers) == 0 {
			audioFade = s.fadeOut.seconds
		}
		if s.fadeOut.black {
			visualFade = s.fadeOut.seconds
		}
	}
	scene := playback.Scene{
		Revision: s.sceneRevision, Generation: s.generationSequence,
		ForegroundID: s.foreground.id, ForegroundPath: s.foreground.path,
		ForegroundKind: s.foreground.kind, ForegroundHasAudio: s.foreground.hasAudio,
		ForegroundMuted: s.foreground.muted || s.fadeOut.seconds > 0, AudioLayers: s.sceneAudioLayersLocked(),
		ForegroundPaused: s.foreground.paused, TransportRevision: s.foreground.transportRevision,
		SeekRevision: s.foreground.seekRevision, SeekSeconds: s.foreground.seekSeconds,
		ImagePath: s.image.path, BackgroundPath: s.background.path,
		BackgroundKind:    s.background.kind,
		BackgroundAudio:   s.fadeOut.seconds == 0 && s.backgroundAudioEligibleLocked(),
		BackgroundAudioID: s.background.audioID, VideoBlackout: s.fadeOut.black,
		AudioID: s.foreground.audioID, DisplayID: s.config.Outputs.DisplayID,
		StageEnabled: s.stageDesired, AudioFadeSeconds: audioFade, VisualFadeSeconds: visualFade, HardStop: hard,
		MasterVolume: s.state.MasterVolume, ForegroundVolume: s.trackVolumeLocked(s.foreground.cueID), BackgroundVolume: s.trackVolumeLocked(s.background.cueID),
	}
	if scene.ForegroundID == 0 {
		scene.TransportRevision = s.state.TransportRevision
	}
	s.stageEnablePending = s.stageDesired && !s.state.StageEnabled
	if native, ok := s.backend.(playback.SceneBackend); ok {
		return native.ApplyScene(scene)
	}
	// Test/legacy backends retain the original boundary. Native production
	// backends always implement SceneBackend; harness calls remain independent.
	if hard || s.foreground.id == 0 && (s.legacyForegroundID != 0 || s.state.State == "stopping" || s.state.State == "error") {
		if err := s.backend.Stop(s.state.Generation); err != nil {
			return err
		}
	}
	if s.legacyStage != s.stageDesired || hard {
		if err := s.backend.Stage(s.state.Generation, s.config.Outputs.DisplayID, s.stageDesired); err != nil {
			return err
		}
		s.legacyStage = s.stageDesired
	}
	if s.foreground.id != 0 && s.foreground.id != s.legacyForegroundID {
		if err := s.backend.Start(playback.Start{Generation: s.foreground.id, Path: s.foreground.path, AudioID: s.foreground.audioID, DisplayID: s.config.Outputs.DisplayID, Video: s.foreground.kind == "video"}); err != nil {
			return err
		}
	}
	s.legacyForegroundID = s.foreground.id
	return nil
}

// Default lighting follows the visual transition, not audio changes or
// refreshes of the existing scene. Wait for selected media to be prepared.
func (s *Service) updateDefaultBackgroundDMXLocked() {
	id := s.config.Stage.BackgroundCueID
	shown := s.stageDesired && !s.fadeOut.black && s.state.BackgroundOverrideCueID == "" &&
		s.foreground.kind != "video" && s.image.path == "" &&
		s.state.BackgroundCueID == id && (id == "" || s.background.cueID == id)
	activated := shown && (!s.defaultVisible || s.defaultBackgroundID != id)
	s.defaultVisible, s.defaultBackgroundID = shown, id
	if activated {
		s.triggerCueDMXLocked(cueLighting{action: s.config.Stage.BackgroundDMX, epoch: s.dmxEpoch})
	}
}

func (s *Service) trackVolumeLocked(id string) float64 {
	for _, cue := range s.config.Cues {
		if cue.ID == id {
			return cue.PlaybackVolume()
		}
	}
	return model.DefaultTrackVolume
}

func (s *Service) clearImageLocked() {
	s.visualSequence++
	if s.visualCancel != nil {
		s.visualCancel()
		s.visualCancel = nil
	}
	select {
	case <-s.visualLoads:
	default:
	}
	s.image = presentationSource{}
	s.pendingImageID = ""
	s.state.ImageCueID = ""
}

func (s *Service) stopImageLocked() {
	s.clearImageLocked()
	if s.foreground.kind == "video" && len(s.audioLayers) == 0 {
		// Images can cover a running video. Removing that image should return
		// to the selected background or black, not uncover the old video.
		s.stopForegroundLocked(false, false)
		return
	}
	if s.foreground.kind == "video" {
		s.foreground = presentationSource{}
		s.syncSelectedLocked()
	}
	// Invalidate delayed PLAY requests without cancelling independent music or
	// changing its native identity, timeline, or loading/playing state.
	s.state.StopEpoch++
	s.state.LastError = ""
	if err := s.applySceneLocked(false); err != nil {
		s.failLocked(err.Error())
		return
	}
	s.changedLocked()
}

func (s *Service) selectImageLocked(cue model.Cue, lighting cueLighting) {
	s.clearImageLocked()
	ctx, cancel := context.WithCancel(s.ctx)
	s.visualCancel = cancel
	s.pendingImageID = cue.ID
	s.visualLoads <- visualJob{ctx: ctx, sequence: s.visualSequence, stageSerial: s.stageSerial, cue: cue, outputs: s.config.Outputs, lighting: lighting}
}

func (s *Service) selectBackgroundLocked(id string, lighting cueLighting) {
	s.backgroundSequence++
	s.backgroundMuted = false
	if s.backgroundCancel != nil {
		s.backgroundCancel()
		s.backgroundCancel = nil
	}
	select {
	case <-s.backgroundLoads:
	default:
	}
	s.state.BackgroundCueID = id
	s.state.BackgroundError = ""
	if id == "" {
		s.background = presentationSource{}
		if s.sceneRevision != 0 {
			_ = s.applySceneLocked(false)
		}
		return
	}
	for _, cue := range s.config.Cues {
		if cue.ID != id {
			continue
		}
		ctx, cancel := context.WithCancel(s.ctx)
		s.backgroundCancel = cancel
		s.backgroundLoads <- visualJob{ctx: ctx, sequence: s.backgroundSequence, stageSerial: s.stageSerial, cue: cue, outputs: s.config.Outputs, audio: s.config.Stage.BackgroundAudio, lighting: lighting}
		return
	}
	s.background = presentationSource{}
	s.state.BackgroundCueID = ""
}

func (s *Service) clearBackgroundOverrideLocked() {
	s.state.BackgroundOverrideCueID = ""
	s.selectBackgroundLocked(s.config.Stage.BackgroundCueID, cueLighting{})
}

func resolveAudio(devices playback.Devices, preference string) (string, error) {
	for _, d := range devices.Audio {
		if d.ID == preference || preference == "default" && d.Default {
			return d.ID, nil
		}
	}
	return "", errors.New("Selected audio output is unavailable; select an output in Admin")
}

func (s *Service) visualLoop(jobs <-chan visualJob, background bool) {
	for {
		select {
		case <-s.ctx.Done():
			return
		case job := <-jobs:
			s.prepareVisual(job, background)
		}
	}
}

func (s *Service) prepareVisual(job visualJob, background bool) {
	ctx, cancel := context.WithTimeout(job.ctx, 35*time.Second)
	defer cancel()
	path, _, err := s.files.File(job.cue.Path)
	var cache model.Validation
	var source presentationSource
	if err == nil {
		cache = s.inspect(ctx, path)
		if cache.Status != "ready" {
			err = errors.New(cache.Reason)
		}
	}
	if err == nil && cache.Media.Kind != "image" && (!background || cache.Media.Kind != "video") {
		err = errors.New("Choose an image or video for a stage background, or an image for an image cue")
	}
	if err == nil {
		source = presentationSource{cueID: job.cue.ID, path: path, kind: cache.Media.Kind, hasAudio: cache.Media.HasAudio, duration: cache.Media.Duration}
		if !background || job.audio && cache.Media.HasAudio {
			var devices playback.Devices
			devices, err = s.backend.Devices(ctx)
			if err == nil && !background {
				err = checkDisplay(devices, job.outputs)
			}
			if err == nil && background && job.audio && cache.Media.HasAudio {
				source.audioID, err = resolveAudio(devices, job.outputs.AudioID)
			}
		}
	}
	if job.ctx.Err() != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	current := s.visualSequence
	if background {
		current = s.backgroundSequence
	}
	if s.closed || current != job.sequence {
		return
	}
	for i := range s.config.Cues {
		if s.config.Cues[i].ID == job.cue.ID && s.config.Cues[i].Path == job.cue.Path && cache.Status != "" {
			s.config.Cues[i].Cache = cache
		}
	}
	if err != nil {
		if background {
			s.background = presentationSource{}
			s.state.BackgroundError = err.Error()
		} else {
			s.pendingImageID = ""
			s.state.LastError = err.Error()
		}
	} else if background {
		s.background = source
		s.state.BackgroundError = ""
	} else {
		s.fadeOut.black = false
		s.image = source
		s.pendingImageID = ""
		s.state.ImageCueID = job.cue.ID
		if job.stageSerial == s.stageSerial {
			s.stageDesired = true
		}
	}
	if e := s.applySceneLocked(false); e != nil {
		s.failLocked(e.Error())
		return
	}
	if err == nil {
		s.triggerCueDMXLocked(job.lighting)
	}
	s.changedLocked()
}

func (s *Service) ConfigureStage(ctx context.Context, edit StageEdit) (model.Config, error) {
	if !edit.Settings.BackgroundDMX.Valid() {
		return model.Config{}, problem("invalid_dmx_action", "Choose None, Black, or a DMX preset or scene.")
	}
	if !edit.Settings.Valid() {
		return model.Config{}, problem("invalid_stage", "Audio and visual fade durations must each be between 0.1 and 30 seconds")
	}
	s.editMu.Lock()
	defer s.editMu.Unlock()
	s.mu.Lock()
	if s.closed || s.state.UpdatePending {
		s.mu.Unlock()
		return model.Config{}, problem("updating", "Wait for the application update before changing stage settings")
	}
	next := s.config.Clone()
	s.mu.Unlock()
	if edit.ExpectedRevision != next.PlaylistRevision {
		return model.Config{}, problem("revision_conflict", "The show changed; reload it before saving stage settings")
	}
	if edit.Settings.BackgroundCueID != "" {
		found := false
		for _, cue := range next.Cues {
			if cue.ID != edit.Settings.BackgroundCueID {
				continue
			}
			found = true
			// Recheck the host path on every save, but avoid decoding an
			// unchanged, already validated background merely to edit its fade
			// or button settings. Foreground preparation uses the same cache
			// policy; a missing/changed file never inherits cached readiness.
			path, info, fileErr := s.files.File(cue.Path)
			validation := cue.Cache
			if fileErr != nil {
				validation = model.Validation{Status: "error", Reason: fileErr.Error()}
			} else if validation.Status != "ready" || info.Size() != validation.Size || info.ModTime().UnixNano() != validation.Modified {
				validation = s.InspectFile(ctx, path)
			}
			if validation.Status != "ready" || validation.Media.Kind != "image" && validation.Media.Kind != "video" {
				message := "Select a readable image or video as the stage background"
				if validation.Reason != "" {
					message += ": " + validation.Reason
				}
				return model.Config{}, problem("invalid_background", message)
			}
		}
		if !found {
			return model.Config{}, problem("cue_not_found", "The background cue no longer exists")
		}
	}
	next.Stage = edit.Settings
	next.PlaylistRevision++
	if err := s.store.Save(next); err != nil {
		return model.Config{}, problem("save_failed", err.Error())
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	// Keep validation that completed while the persisted settings were saved.
	next.Cues = s.config.Clone().Cues
	old := s.config.Stage
	s.config = next
	if s.closed {
		return s.config.Clone(), nil
	}
	if old.BackgroundCueID != next.Stage.BackgroundCueID {
		s.clearBackgroundOverrideLocked()
	} else if old.BackgroundAudio != next.Stage.BackgroundAudio {
		s.selectBackgroundLocked(s.state.BackgroundCueID, cueLighting{})
	}
	if err := s.applySceneLocked(false); err != nil {
		s.failLocked(err.Error())
		return model.Config{}, err
	}
	s.changedLocked()
	return s.config.Clone(), nil
}

func (s *Service) EmergencyStop(r StopRequest) (Ack, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := fingerprint(struct {
		Kind    string
		Request StopRequest
	}{"emergency-stop", r})
	if ack, ok, err := s.duplicateLocked(r.RequestID, hash); ok || err != nil {
		return ack, err
	}
	s.stageDesired = false
	s.stageSerial++
	s.state.StageEnabled = false
	s.stopForegroundLocked(true, true)
	return s.rememberLocked(r.RequestID, hash), nil
}
