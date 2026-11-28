package app

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"time"

	"smartstage/internal/identity"
	"smartstage/internal/model"
)

type CueEdit struct {
	ID         string           `json:"id"`
	SectionID  *string          `json:"sectionId,omitempty"`
	Label      string           `json:"label"`
	Path       string           `json:"path"`
	Color      *string          `json:"color,omitempty"`
	Hidden     *bool            `json:"hidden,omitempty"`
	Background *bool            `json:"background,omitempty"`
	KeepVideo  *bool            `json:"keepVideo,omitempty"`
	MixAudio   *bool            `json:"mixAudio,omitempty"`
	DMX        *model.DMXAction `json:"dmx,omitempty"`
	Volume     *float64         `json:"volume,omitempty"`
}
type PlaylistEdit struct {
	ExpectedRevision uint64           `json:"expectedRevision"`
	Cues             []CueEdit        `json:"cues"`
	Sections         *[]model.Section `json:"sections,omitempty"`
	ShowDMXSection   *bool            `json:"showDMXSection,omitempty"`
}

func (s *Service) EditPlaylist(edit PlaylistEdit) (model.Config, error) {
	s.editMu.Lock()
	defer s.editMu.Unlock()
	return s.editPlaylistLocked(edit)
}

// editPlaylistLocked requires editMu. Native host-file imports share this
// transaction with browser edits so an append cannot overwrite a concurrent
// rename, reorder, color change or completed persistence operation.
func (s *Service) editPlaylistLocked(edit PlaylistEdit) (model.Config, error) {
	return s.editPlaylistTransactionLocked(edit, true)
}

func (s *Service) editPlaylistTransactionLocked(edit PlaylistEdit, validate bool) (model.Config, error) {
	if len(edit.Cues) > model.MaxCues {
		return model.Config{}, problem("too_many_cues", "A show may contain at most 500 cues")
	}
	s.mu.Lock()
	if s.closed || s.state.UpdatePending {
		s.mu.Unlock()
		return model.Config{}, problem("updating", "Wait for the application update before editing the show")
	}
	base := s.config.Clone()
	s.mu.Unlock()
	if edit.ExpectedRevision != base.PlaylistRevision {
		return model.Config{}, problem("revision_conflict", "The playlist changed in another tab; reload it before editing")
	}
	old := map[string]model.Cue{}
	for _, c := range base.Cues {
		old[c.ID] = c
	}
	seen := map[string]bool{}
	next := base.Clone()
	next.Cues = []model.Cue{}
	if edit.ShowDMXSection != nil {
		next.ShowDMXSection = *edit.ShowDMXSection
	}
	if edit.Sections != nil {
		next.Sections = append([]model.Section{}, (*edit.Sections)...)
	}
	if err := model.ValidateSections(next.Sections); err != nil {
		return model.Config{}, problem("invalid_sections", err.Error())
	}
	sectionIDs := make(map[string]bool, len(next.Sections))
	for _, section := range next.Sections {
		sectionIDs[section.ID] = true
	}
	needsValidation := false
	for _, item := range edit.Cues {
		id := item.ID
		if id == "" {
			id = identity.New()
		} else if _, ok := old[id]; !ok {
			return model.Config{}, problem("invalid_cue_id", "New cues must omit id; existing IDs must belong to this playlist")
		}
		if seen[id] {
			return model.Config{}, problem("duplicate_cue_id", "Cue IDs must be unique; add the same file as a new cue to repeat it")
		}
		seen[id] = true
		path := item.Path
		previous, exists := old[id]
		cache := previous.Cache
		sectionID := previous.SectionID
		if item.SectionID != nil {
			sectionID = *item.SectionID
		}
		if sectionID == "" {
			sectionID = next.Sections[0].ID
		}
		if !sectionIDs[sectionID] {
			return model.Config{}, problem("invalid_section", "Each cue must refer to a section in the playlist")
		}
		if !exists || path != previous.Path {
			needsValidation = true
			resolved, _, err := s.files.File(path)
			if err != nil {
				return model.Config{}, problem("invalid_path", err.Error())
			}
			path = resolved
			cache = model.Validation{Status: "unchecked"}
		}
		label := item.Label
		if label == "" && !exists {
			label = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		}
		if err := ValidateLabel(label); err != nil {
			return model.Config{}, err
		}
		color := previous.Color
		if item.Color != nil {
			color = *item.Color
		}
		if !model.ValidCueColor(color) {
			return model.Config{}, problem("invalid_color", "Cue colors must be empty for the default or use #RRGGBB")
		}
		hidden, background := previous.Hidden, previous.Background
		keepVideo, mixAudio := previous.KeepVideo, previous.MixAudio
		if item.KeepVideo != nil {
			keepVideo = *item.KeepVideo
		}
		if item.MixAudio != nil {
			mixAudio = *item.MixAudio
		}
		dmx := previous.DMX
		if item.DMX != nil {
			dmx = *item.DMX
		}
		if !dmx.Valid() {
			return model.Config{}, problem("invalid_dmx_action", "Choose None, Black, or a DMX preset.")
		}
		volume := previous.Volume
		if item.Volume != nil {
			if !model.ValidVolume(*item.Volume) {
				return model.Config{}, problem("invalid_volume", "Track volume must be between 0 and 100 percent")
			}
			value := *item.Volume
			volume = &value
		}
		if item.Hidden != nil {
			hidden = *item.Hidden
		}
		if item.Background != nil {
			if *item.Background != background {
				needsValidation = true
			}
			background = *item.Background
		}
		if background && cache.Status == "ready" && cache.Media.Kind != "image" && cache.Media.Kind != "video" {
			return model.Config{}, problem("invalid_background", "Only image and video cues can act as background buttons")
		}
		next.Cues = append(next.Cues, model.Cue{ID: id, SectionID: sectionID, Label: label, Path: path, Color: color, Hidden: hidden, Background: background, KeepVideo: keepVideo, MixAudio: mixAudio, DMX: dmx, Volume: volume, Cache: cache})
	}
	removing := map[string]bool{}
	for id, c := range old {
		found := false
		for _, n := range next.Cues {
			if n.ID == id && n.Path == c.Path {
				found = true
				break
			}
		}
		if !found {
			removing[id] = true
		}
	}
	s.mu.Lock()
	if s.config.PlaylistRevision != edit.ExpectedRevision {
		s.mu.Unlock()
		return model.Config{}, problem("revision_conflict", "Playlist changed; reload before editing")
	}
	activeRemoved := removing[s.state.ActiveCueID] || removing[s.state.ImageCueID] || removing[s.pendingImageID]
	for id := range removing {
		if s.sourceForCueLocked(id) != nil {
			activeRemoved = true
		}
	}
	if activeRemoved {
		s.mu.Unlock()
		return model.Config{}, problem("active_cue", "Stop the active/loading cue before removing or replacing its source")
	}
	s.removing = removing
	if removing[next.Stage.BackgroundCueID] {
		next.Stage.BackgroundCueID = ""
	}
	next.PlaylistRevision++
	s.configBusy = true
	s.mu.Unlock()
	err := s.store.Save(next)
	s.mu.Lock()
	s.configBusy = false
	s.removing = map[string]bool{}
	if err != nil {
		s.mu.Unlock()
		return model.Config{}, problem("save_failed", err.Error())
	}
	// Merge newer derived validation results that arrived during disk I/O.
	for i := range next.Cues {
		for _, current := range s.config.Cues {
			if current.ID == next.Cues[i].ID && current.Path == next.Cues[i].Path {
				next.Cues[i].Cache = current.Cache
			}
		}
	}
	defaultChanged := s.config.Stage.BackgroundCueID != next.Stage.BackgroundCueID
	volumeChanged := false
	for _, cue := range next.Cues {
		if previous, ok := old[cue.ID]; ok && previous.PlaybackVolume() != cue.PlaybackVolume() {
			volumeChanged = true
		}
	}
	s.config = next
	validOverride := false
	for _, cue := range next.Cues {
		if cue.ID == s.state.BackgroundOverrideCueID && cue.Background && !removing[cue.ID] {
			validOverride = true
			break
		}
	}
	if defaultChanged || s.state.BackgroundOverrideCueID != "" && !validOverride || removing[s.state.BackgroundCueID] {
		s.clearBackgroundOverrideLocked()
	}
	if volumeChanged && !s.closed && s.sceneRevision != 0 {
		if err := s.applySceneLocked(false); err != nil {
			s.failLocked(err.Error())
		}
	}
	s.changedLocked()
	result := s.config.Clone()
	s.mu.Unlock()
	if validate && needsValidation {
		s.queueValidation()
	}
	return result, nil
}

func (s *Service) ConfigureOutputs(ctx context.Context, out model.Outputs) error {
	if len(out.AudioID) > 4096 || len(out.DisplayID) > 4096 {
		return problem("invalid_output", "Output identity is too long")
	}
	if out.AudioID == "" {
		out.AudioID = "default"
	}
	devices, err := s.backend.Devices(ctx)
	if err != nil {
		return err
	}
	if out.AudioID != "default" {
		available := false
		for _, d := range devices.Audio {
			if d.ID == out.AudioID {
				available = true
				break
			}
		}
		if !available {
			return problem("output_unavailable", "Select an available audio output")
		}
	}
	if out.DisplayID != "" {
		if err := checkDisplay(devices, out); err != nil {
			return err
		}
	}
	s.editMu.Lock()
	defer s.editMu.Unlock()
	s.mu.Lock()
	if s.closed || s.state.UpdatePending {
		s.mu.Unlock()
		return problem("updating", "Wait for the application update before changing outputs")
	}
	if s.foreground.id != 0 || len(s.audioLayers) != 0 || s.newestPendingLocked() != nil || s.state.State != "stopped" && s.state.State != "error" {
		s.mu.Unlock()
		return problem("must_stop", "STOP playback before changing outputs")
	}
	s.configBusy = true
	next := s.config.Clone()
	next.Outputs = out
	s.mu.Unlock()
	err = s.store.Save(next)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.configBusy = false
	if err != nil {
		return problem("save_failed", err.Error())
	}
	s.config.Outputs = out
	s.state.OutputFault = false
	s.stageDesired = false
	s.stageSerial++
	s.state.StageEnabled = false
	s.stopForegroundLocked(true, true)
	// Moving output configuration disarms presentation until explicitly enabled
	// or a new intentional video cue starts with these choices.
	s.selectBackgroundLocked(s.state.BackgroundCueID, cueLighting{})
	return nil
}

func (s *Service) Stage(ctx context.Context, enabled bool) error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return problem("unavailable", "Application is shutting down")
	}
	s.stageSerial++
	serial := s.stageSerial
	out := s.config.Outputs
	if !enabled {
		s.stageDesired = false
		s.stageEnablePending = false
		err := s.applySceneLocked(false)
		if err != nil {
			s.state.LastError = err.Error()
			err = problem("stage_failed", "Stage output could not be changed; check Admin Status")
		}
		s.changedLocked()
		s.mu.Unlock()
		return err
	}
	s.mu.Unlock()
	devices, err := s.backend.Devices(ctx)
	if err != nil {
		return err
	}
	if err = checkDisplay(devices, out); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || s.state.UpdatePending {
		return problem("updating", "Wait for the application update before enabling the stage")
	}
	if s.stageSerial != serial || s.config.Outputs != out || s.configBusy {
		return problem("busy", "Stage settings changed; try again")
	}
	if s.state.OutputFault {
		return problem("output_unavailable", "Re-select and save available outputs before enabling the stage")
	}
	s.stageDesired = true
	if err := s.applySceneLocked(false); err != nil {
		s.state.LastError = err.Error()
		s.changedLocked()
		return problem("stage_failed", "Stage output could not be changed; check Admin Status")
	}
	s.stageEnablePending = true
	s.changedLocked()
	return nil
}

func (s *Service) queueValidation() {
	select {
	case s.validation <- struct{}{}:
	default:
	}
}
func (s *Service) Validate() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || s.state.UpdatePending {
		return problem("updating", "Wait for the application update before validating cues")
	}
	if s.state.ValidationJob.Running || len(s.validation) > 0 {
		return problem("busy", "Validation is already running")
	}
	s.queueValidation()
	return nil
}
func (s *Service) validationLoop() {
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-s.validation:
			s.mu.Lock()
			cues := s.config.Clone().Cues
			s.state.ValidationJob = ValidationJob{Running: true, Total: len(cues)}
			s.changedLocked()
			s.mu.Unlock()
			for _, cue := range cues {
				if s.ctx.Err() != nil {
					return
				}
				s.mu.Lock()
				for i := range s.config.Cues {
					if s.config.Cues[i].ID == cue.ID && s.config.Cues[i].Path == cue.Path {
						s.config.Cues[i].Cache.Status = "checking"
					}
				}
				s.changedLocked()
				s.mu.Unlock()
				ctx, cancel := context.WithTimeout(s.ctx, 35*time.Second)
				result := s.inspect(ctx, cue.Path)
				cancel()
				if errors.Is(s.ctx.Err(), context.Canceled) {
					return
				}
				s.mu.Lock()
				for i := range s.config.Cues {
					if s.config.Cues[i].ID == cue.ID && s.config.Cues[i].Path == cue.Path {
						s.config.Cues[i].Cache = result
					}
				}
				s.state.ValidationJob.Completed++
				s.changedLocked()
				s.mu.Unlock()
			}
			s.mu.Lock()
			s.state.ValidationJob.Running = false
			s.changedLocked()
			s.mu.Unlock()
		}
	}
}
