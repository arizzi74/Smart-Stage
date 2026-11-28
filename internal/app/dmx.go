package app

import (
	"context"
	"encoding/hex"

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
	s.changedLocked()
}

// CancelCueDMX drops automatic lighting work waiting behind a pending cue
// or DMX fade. The mixer's BLACK still interrupts a running fade.
func (s *Service) CancelCueDMX() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cancelCueDMXLocked()
}

func (s *Service) cancelCueDMXLocked() {
	s.dmxEpoch++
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
	s.dmxSequence++
	// DMX writes are ordered with one worker. While a fade is in progress,
	// only the newest lighting selection is relevant to the live show.
	select {
	case <-s.dmxJobs:
	default:
	}
	s.dmxJobs <- cueDMXJob{lighting: lighting, sequence: s.dmxSequence}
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
			if preset.ID == r.CueID {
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
			s.mu.Unlock()
			if !current || apply == nil {
				continue
			}
			if err := apply(s.ctx, job.lighting.action); err != nil {
				s.mu.Lock()
				if !s.closed && s.dmxEpoch == job.lighting.epoch && s.dmxSequence == job.sequence {
					s.state.DMXError = err.Error()
					s.changedLocked()
				}
				s.mu.Unlock()
			}
		}
	}
}
