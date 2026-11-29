package app

import (
	"context"
	"encoding/hex"
	"slices"

	"smartstage/internal/model"
)

type DMXPresetView struct {
	ID string `json:"id"`
	model.DMXPreset
}

type cueLighting struct {
	action model.DMXAction
	epoch  uint64
}

type cueDMXJob struct {
	lighting cueLighting
	sequence uint64
}

type runningDMXScene struct {
	action model.DMXAction
	cancel context.CancelFunc
	done   chan struct{}
}

func (s *Service) SetDMXControl(apply func(context.Context, model.DMXAction) error, interruptFade func()) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.dmxApply = apply
	s.dmxInterruptFade = interruptFade
}

func (s *Service) SetDMXConnected(connected bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.closed && s.state.DMXConnected != connected {
		s.state.DMXConnected = connected
		if !connected {
			s.cancelCueDMXLocked()
		}
		s.changedLocked()
	}
}

func (s *Service) SetDMXPresets(revision uint64, presets []model.DMXPreset) {
	views := make([]DMXPresetView, 0, len(presets))
	for _, preset := range presets {
		hash := fingerprint(preset.DMXAction)
		views = append(views, DMXPresetView{ID: hex.EncodeToString(hash[:16]), DMXPreset: preset})
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if revision <= s.dmxSettingsRevision {
		return
	}
	s.dmxSettingsRevision = revision
	s.dmxPresets = views
	if s.dmxScene != nil && !slices.ContainsFunc(views, func(preset DMXPresetView) bool {
		return preset.DMXAction == s.dmxScene.action
	}) {
		s.cancelCueDMXLocked()
	}
	s.changedLocked()
}

// CancelCueDMX drops automatic lighting work waiting behind a pending cue
// or DMX fade. The mixer's BLACK still interrupts a running fade.
func (s *Service) CancelCueDMX() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cancelCueDMXLocked()
}

// WaitForDMXSceneStop lets an explicit mixer recall take control as soon as
// the cancelled scene's final in-flight frame has finished.
func (s *Service) WaitForDMXSceneStop(ctx context.Context) error {
	s.mu.Lock()
	running := s.dmxScene
	s.cancelCueDMXLocked()
	s.mu.Unlock()
	if running == nil {
		return nil
	}
	select {
	case <-running.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (s *Service) cancelCueDMXLocked() {
	s.dmxEpoch++
	if s.dmxScene != nil {
		s.dmxScene.cancel()
	}
	select {
	case <-s.dmxJobs:
	default:
	}
}

func (s *Service) triggerCueDMXLocked(lighting cueLighting) {
	if s.dmxApply == nil || lighting.action.Kind == "" || lighting.epoch != s.dmxEpoch {
		return
	}
	s.state.DMXError = ""
	if s.dmxScene != nil {
		s.dmxScene.cancel()
	}
	s.dmxSequence++
	// DMX writes are ordered with one worker. While a fade is in progress,
	// only the newest lighting selection is relevant to the live show.
	select {
	case <-s.dmxJobs:
	default:
	}
	s.dmxJobs <- cueDMXJob{lighting: lighting, sequence: s.dmxSequence}
}

func (s *Service) PlayDMXScene(profile, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || s.state.UpdatePending || !s.state.DMXConnected || s.dmxApply == nil {
		return problem("unavailable", "DMXino is disconnected or unavailable.")
	}
	action := model.DMXAction{Kind: "scene", Profile: profile, Preset: name}
	for _, preset := range s.dmxPresets {
		if preset.DMXAction == action {
			s.triggerCueDMXLocked(cueLighting{action: action, epoch: s.dmxEpoch})
			s.changedLocked()
			return nil
		}
	}
	return problem("dmx_preset_unavailable", "That DMX scene is no longer available.")
}

func (s *Service) remoteDMXLocked(r PlayRequest) error {
	if !s.config.ShowDMXSection || s.dmxApply == nil || r.Position != nil || r.Volume != nil {
		return problem("dmx_preset_unavailable", "That DMX preset is no longer available.")
	}
	var action model.DMXAction
	if r.CueID == "black" {
		s.cancelCueDMXLocked()
		if s.dmxInterruptFade != nil {
			s.dmxInterruptFade()
		}
		action.Kind = "black"
	} else {
		for _, preset := range s.dmxPresets {
			if preset.ID == r.CueID && !preset.RemoteHidden {
				action = preset.DMXAction
				break
			}
		}
	}
	if action.Kind == "" {
		return problem("dmx_preset_unavailable", "That DMX preset is no longer available.")
	}
	s.triggerCueDMXLocked(cueLighting{action: action, epoch: s.dmxEpoch})
	s.changedLocked()
	return nil
}

func (s *Service) dmxLoop() {
	for {
		select {
		case <-s.ctx.Done():
			return
		case job := <-s.dmxJobs:
			s.mu.Lock()
			apply := s.dmxApply
			current := !s.closed && job.lighting.epoch == s.dmxEpoch && job.sequence == s.dmxSequence
			if !current || apply == nil {
				s.mu.Unlock()
				continue
			}
			ctx := s.ctx
			var cancel context.CancelFunc
			if job.lighting.action.Kind == "scene" {
				ctx, cancel = context.WithCancel(s.ctx)
				s.dmxScene = &runningDMXScene{action: job.lighting.action, cancel: cancel, done: make(chan struct{})}
			}
			s.mu.Unlock()
			err := apply(ctx, job.lighting.action)
			s.mu.Lock()
			if cancel != nil {
				cancel()
				close(s.dmxScene.done)
				s.dmxScene = nil
			}
			if err != nil && !s.closed && s.dmxEpoch == job.lighting.epoch && s.dmxSequence == job.sequence {
				s.state.DMXError = err.Error()
				s.changedLocked()
			}
			s.mu.Unlock()
		}
	}
}
