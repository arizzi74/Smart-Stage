// Package app owns the single authoritative playback coordinator and show state.
package app

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"strings"
	"sync"
	"time"

	"smartstage/internal/files"
	"smartstage/internal/identity"
	"smartstage/internal/model"
	"smartstage/internal/playback"
)

type Error struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (e *Error) Error() string           { return e.Message }
func problem(code, message string) error { return &Error{code, message} }

type Persistence interface{ Save(model.Config) error }
type PlayRequest struct {
	RequestID         string   `json:"requestId"`
	InstanceID        string   `json:"instanceId"`
	StopEpoch         uint64   `json:"stopEpoch"`
	CueID             string   `json:"cueId"`
	Action            string   `json:"action,omitempty"`
	Generation        uint64   `json:"generation,omitempty"`
	TransportRevision uint64   `json:"transportRevision,omitempty"`
	Position          *float64 `json:"position,omitempty"`
	Volume            *float64 `json:"volume,omitempty"`
}
type StopRequest struct {
	RequestID string `json:"requestId"`
}
type Ack struct {
	Accepted          bool   `json:"accepted"`
	Duplicate         bool   `json:"duplicate"`
	InstanceID        string `json:"instanceId"`
	Revision          uint64 `json:"revision"`
	Generation        uint64 `json:"generation"`
	StopEpoch         uint64 `json:"stopEpoch"`
	TransportRevision uint64 `json:"transportRevision"`
}
type CueView struct {
	ID                string  `json:"id"`
	SectionID         string  `json:"sectionId"`
	Label             string  `json:"label"`
	Color             string  `json:"color,omitempty"`
	Hidden            bool    `json:"hidden,omitempty"`
	Background        bool    `json:"background,omitempty"`
	KeepVideo         bool    `json:"keepVideo,omitempty"`
	MixAudio          bool    `json:"mixAudio,omitempty"`
	Selected          bool    `json:"selected"`
	State             string  `json:"state"`
	Paused            bool    `json:"paused"`
	Generation        uint64  `json:"generation"`
	TransportRevision uint64  `json:"transportRevision"`
	Elapsed           float64 `json:"elapsed"`
	SeekPending       bool    `json:"seekPending"`
	Position          int     `json:"position"`
	Kind              string  `json:"kind"`
	Duration          float64 `json:"duration"`
	Validation        string  `json:"validation"`
	Volume            float64 `json:"volume"`
}
type ValidationJob struct {
	Running   bool `json:"running"`
	Completed int  `json:"completed"`
	Total     int  `json:"total"`
}
type State struct {
	InstanceID              string              `json:"instanceId"`
	Revision                uint64              `json:"revision"`
	PlaylistRevision        uint64              `json:"playlistRevision"`
	State                   string              `json:"state"`
	ActiveCueID             string              `json:"activeCueId"`
	ActivePosition          int                 `json:"activePosition"`
	Elapsed                 float64             `json:"elapsed"`
	Duration                float64             `json:"duration"`
	LastError               string              `json:"lastError"`
	Outputs                 model.Outputs       `json:"outputs"`
	Stage                   model.StageSettings `json:"stage"`
	BackgroundCueID         string              `json:"backgroundCueId"`
	BackgroundOverrideCueID string              `json:"backgroundOverrideCueId"`
	ImageCueID              string              `json:"imageCueId"`
	BackgroundError         string              `json:"backgroundError"`
	DMXError                string              `json:"dmxError,omitempty"`
	DMXConnected            bool                `json:"dmxConnected,omitempty"`
	ShowDMXSection          bool                `json:"showDMXSection,omitempty"`
	DMXPresets              []DMXPresetView     `json:"dmxPresets,omitempty"`
	ResolvedAudioID         string              `json:"resolvedAudioId"`
	StageEnabled            bool                `json:"stageEnabled"`
	OutputFault             bool                `json:"outputFault"`
	Generation              uint64              `json:"generation"`
	StopEpoch               uint64              `json:"stopEpoch"`
	TransportRevision       uint64              `json:"transportRevision"`
	Paused                  bool                `json:"paused"`
	SeekPending             bool                `json:"seekPending"`
	Cues                    []CueView           `json:"cues"`
	Sections                []model.Section     `json:"sections"`
	ValidationJob           ValidationJob       `json:"validationJob"`
	UpdatePending           bool                `json:"updatePending"`
	MasterVolume            float64             `json:"masterVolume"`
}
type cachedRequest struct {
	fingerprint [32]byte
	ack         Ack
}
type loadJob struct {
	ctx         context.Context
	generation  uint64
	cue         model.Cue
	outputs     model.Outputs
	stageSerial uint64
	mix         bool
	lighting    cueLighting
}

type Service struct {
	mu                  sync.Mutex
	editMu              sync.Mutex // only persistence operations; never acquired by STOP
	backend             playback.Backend
	files               *files.Browser
	store               Persistence
	config              model.Config
	state               State
	ctx                 context.Context
	cancel              context.CancelFunc
	loadCancel          context.CancelFunc
	loads               chan loadJob // latest-only mailbox, no cue queue
	validation          chan struct{}
	requests            map[string]cachedRequest
	requestOrder        []string
	subscribers         map[chan struct{}]struct{}
	removing            map[string]bool
	configBusy          bool
	stageEnablePending  bool
	closed              bool
	sceneRevision       uint64
	sceneGeneration     uint64
	stageSerial         uint64
	stageDesired        bool
	foreground          presentationSource
	audioLayers         []presentationSource
	pending             presentationSource
	mixPending          map[string]*pendingAudio
	mixLoads            chan loadJob
	generationSequence  uint64
	transportSequence   uint64
	backgroundMuted     bool
	fadeOut             fadeOutState
	defaultVisible      bool
	defaultBackgroundID string
	image               presentationSource
	background          presentationSource
	visualLoads         chan visualJob
	backgroundLoads     chan visualJob
	visualSequence      uint64
	backgroundSequence  uint64
	visualCancel        context.CancelFunc
	backgroundCancel    context.CancelFunc
	pendingImageID      string
	legacyForegroundID  uint64
	legacyStage         bool
	dmxApply            func(context.Context, model.DMXAction) error
	dmxInterruptFade    func()
	dmxScene            *runningDMXScene
	dmxPresets          []DMXPresetView
	dmxSettingsRevision uint64
	dmxJobs             chan cueDMXJob
	dmxEpoch            uint64
	dmxSequence         uint64
}

func New(backend playback.Backend, browser *files.Browser, store Persistence, config model.Config) *Service {
	ctx, cancel := context.WithCancel(context.Background())
	config = config.Clone()
	config.NormalizeSections()
	if config.Stage.AudioFadeSeconds == 0 {
		config.Stage.AudioFadeSeconds = 1
	}
	if config.Stage.VisualFadeSeconds == 0 {
		config.Stage.VisualFadeSeconds = 1
	}
	s := &Service{backend: backend, files: browser, store: store, config: config.Clone(), ctx: ctx, cancel: cancel,
		loads: make(chan loadJob, 1), mixLoads: make(chan loadJob, model.MaxCues), mixPending: map[string]*pendingAudio{}, validation: make(chan struct{}, 1), requests: map[string]cachedRequest{},
		subscribers: map[chan struct{}]struct{}{}, removing: map[string]bool{}, visualLoads: make(chan visualJob, 1), backgroundLoads: make(chan visualJob, 1), dmxJobs: make(chan cueDMXJob, 1)}
	s.generationSequence = 1
	s.state = State{InstanceID: identity.New(), Revision: 1, State: "stopped", Generation: 1, StopEpoch: 1, MasterVolume: model.DefaultMasterVolume}
	// Cached results never prove readiness in a new process.
	for i := range s.config.Cues {
		s.config.Cues[i].Cache.Status = "unchecked"
	}
	go s.loadLoop()
	go s.eventLoop()
	go s.validationLoop()
	go s.visualLoop(s.visualLoads, false)
	go s.visualLoop(s.backgroundLoads, true)
	s.mu.Lock()
	go s.dmxLoop()
	s.selectBackgroundLocked(config.Stage.BackgroundCueID, cueLighting{})
	s.mu.Unlock()
	return s
}

func (s *Service) Snapshot(admin bool) State {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.state
	out.PlaylistRevision = s.config.PlaylistRevision
	out.ShowDMXSection = s.config.ShowDMXSection
	if admin {
		out.DMXPresets = s.dmxPresets
	} else if out.ShowDMXSection {
		for _, preset := range s.dmxPresets {
			if !preset.RemoteHidden {
				out.DMXPresets = append(out.DMXPresets, preset)
			}
		}
	}
	if !admin {
		out.DMXError = ""
		out.DMXConnected = false
	}
	out.Outputs = s.config.Outputs
	out.Stage = s.config.Stage
	if !admin {
		out.Stage.BackgroundDMX = model.DMXAction{}
	}
	out.Sections = append([]model.Section{}, s.config.Sections...)
	out.Cues = make([]CueView, 0, len(s.config.Cues))
	for i, c := range s.config.Cues {
		out.Cues = append(out.Cues, CueView{ID: c.ID, SectionID: c.SectionID, Label: c.Label, Color: c.Color, Hidden: c.Hidden, Background: c.Background, Position: i + 1, Kind: c.Cache.Media.Kind, Duration: c.Cache.Media.Duration, Validation: c.Cache.Status, Volume: c.PlaybackVolume(), KeepVideo: c.KeepVideo, MixAudio: c.MixAudio})
		s.cuePlaybackViewLocked(&out.Cues[len(out.Cues)-1])
		if c.ID == out.ActiveCueID {
			out.ActivePosition = i + 1
		}
	}
	if !admin && out.LastError != "" {
		out.LastError = "Playback or output error. Check Admin Status before retrying."
	}
	if !admin && out.BackgroundError != "" {
		out.BackgroundError = "Background unavailable. Check Admin."
	}
	return out
}
func (s *Service) Playlist() model.Config  { s.mu.Lock(); defer s.mu.Unlock(); return s.config.Clone() }
func (s *Service) Browser() *files.Browser { return s.files }
func (s *Service) Devices(ctx context.Context) (playback.Devices, error) {
	return s.backend.Devices(ctx)
}

func (s *Service) changedLocked() {
	s.state.Revision++
	for ch := range s.subscribers {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}
func (s *Service) Subscribe() (<-chan struct{}, func(), error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || len(s.subscribers) >= 64 {
		return nil, nil, problem("overloaded", "Too many event connections")
	}
	ch := make(chan struct{}, 1)
	ch <- struct{}{}
	s.subscribers[ch] = struct{}{}
	var once sync.Once
	return ch, func() {
		once.Do(func() {
			s.mu.Lock()
			defer s.mu.Unlock()
			if _, ok := s.subscribers[ch]; ok {
				delete(s.subscribers, ch)
				close(ch)
			}
		})
	}, nil
}

func requestID(id string) bool {
	if len(id) < 8 || len(id) > 128 {
		return false
	}
	for _, r := range id {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}
func fingerprint(v any) [32]byte { data, _ := json.Marshal(v); return sha256.Sum256(data) }
func (s *Service) duplicateLocked(id string, hash [32]byte) (Ack, bool, error) {
	if !requestID(id) {
		return Ack{}, false, problem("invalid_request", "requestId must contain 8–128 letters, digits, underscores or hyphens")
	}
	if old, ok := s.requests[id]; ok {
		if old.fingerprint != hash {
			return Ack{}, false, problem("request_conflict", "requestId was already used with different content")
		}
		ack := old.ack
		ack.Duplicate = true
		return ack, true, nil
	}
	return Ack{}, false, nil
}
func (s *Service) rememberLocked(id string, hash [32]byte) Ack {
	a := Ack{Accepted: true, InstanceID: s.state.InstanceID, Revision: s.state.Revision, Generation: s.state.Generation, StopEpoch: s.state.StopEpoch, TransportRevision: s.state.TransportRevision}
	if len(s.requestOrder) >= 4096 {
		delete(s.requests, s.requestOrder[0])
		s.requestOrder = s.requestOrder[1:]
	}
	s.requestOrder = append(s.requestOrder, id)
	s.requests[id] = cachedRequest{hash, a}
	return a
}
func (s *Service) invalidateLocked() {
	s.cancelPreparationsLocked()
	s.nextCommandLocked()
}
func (s *Service) nextCommandLocked() {
	s.generationSequence++
	s.state.Generation = s.generationSequence
	s.transportSequence++
	s.state.TransportRevision = s.transportSequence
}
func (s *Service) clearActiveLocked() {
	s.state.ActiveCueID = ""
	s.state.ActivePosition = 0
	s.state.Elapsed = 0
	s.state.Duration = 0
	s.state.ResolvedAudioID = ""
	s.state.Paused = false
	s.state.SeekPending = false
}

func (s *Service) Play(r PlayRequest) (Ack, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := fingerprint(r)
	if a, ok, err := s.duplicateLocked(r.RequestID, hash); ok || err != nil {
		return a, err
	}
	if s.closed {
		return Ack{}, problem("unavailable", "Application is shutting down")
	}
	if s.state.UpdatePending {
		return Ack{}, problem("updating", "An application update is being prepared; playback is temporarily unavailable")
	}
	if r.InstanceID != s.state.InstanceID {
		return Ack{}, problem("stale_instance", "Refresh state from this application instance")
	}
	if r.StopEpoch != s.state.StopEpoch {
		return Ack{}, problem("stale_epoch", "Playback changed. Refresh state and try again.")
	}
	if r.Action == "dmx" {
		if err := s.remoteDMXLocked(r); err != nil {
			return Ack{}, err
		}
		return s.rememberLocked(r.RequestID, hash), nil
	}
	if r.Action == "fade" {
		if r.CueID != "" || r.Volume != nil || r.Position != nil {
			return Ack{}, problem("invalid_action", "Fade applies to the current playback")
		}
		if err := s.fadePlaybackLocked(); err != nil {
			return Ack{}, err
		}
		return s.rememberLocked(r.RequestID, hash), nil
	}
	if r.Action == "volume" {
		if r.Volume == nil || !model.ValidVolume(*r.Volume) || r.CueID != "" || r.Position != nil {
			return Ack{}, problem("invalid_volume", "Master volume must be between 0 and 100 percent")
		}
		s.state.MasterVolume = *r.Volume
		if err := s.applySceneLocked(false); err != nil {
			return Ack{}, err
		}
		s.changedLocked()
		return s.rememberLocked(r.RequestID, hash), nil
	}
	if r.Volume != nil {
		return Ack{}, problem("invalid_volume", "Use the volume action to adjust master volume")
	}
	if s.configBusy || s.removing[r.CueID] {
		return Ack{}, problem("busy", "Configuration is being saved; try again")
	}
	if s.state.OutputFault {
		return Ack{}, problem("output_unavailable", "Select and save available outputs in Admin before retrying")
	}
	if r.Action != "" && r.Action != "play" {
		if err := s.transportLocked(r); err != nil {
			return Ack{}, err
		}
		return s.rememberLocked(r.RequestID, hash), nil
	}
	var cue *model.Cue
	for i := range s.config.Cues {
		if s.config.Cues[i].ID == r.CueID {
			c := s.config.Cues[i]
			cue = &c
			break
		}
	}
	if cue == nil {
		return Ack{}, problem("cue_not_found", "Cue does not exist")
	}
	// Selected image buttons retain their toggle behavior. Foreground buttons
	// pause/resume, including intent accepted while preparation is still pending.
	if !cue.Background {
		if cue.ID == s.pendingImageID || cue.ID == s.state.ImageCueID && s.stageDesired {
			s.stopImageLocked()
			return s.rememberLocked(r.RequestID, hash), nil
		}
		if source := s.sourceForCueLocked(cue.ID); source != nil {
			if err := s.pauseSourceLocked(source, !source.paused); err != nil {
				return Ack{}, err
			}
			return s.rememberLocked(r.RequestID, hash), nil
		}
	}
	// A selected session override can always be cleared, even if subsequent
	// validation found its source missing. A duplicate request was handled above
	// and must never turn an accepted selection into this second-press toggle.
	if cue.Background && cue.ID == s.state.BackgroundOverrideCueID {
		s.fadeOut = fadeOutState{}
		s.clearBackgroundOverrideLocked()
		s.changedLocked()
		return s.rememberLocked(r.RequestID, hash), nil
	}
	if cue.Cache.Status == "missing" || cue.Cache.Status == "unsupported" || cue.Cache.Status == "error" {
		return Ack{}, problem("cue_invalid", "Cue needs successful validation in Admin before playback")
	}
	lighting := cueLighting{action: cue.DMX, epoch: s.dmxEpoch}
	if cue.Background {
		s.fadeOut = fadeOutState{}
		s.state.BackgroundOverrideCueID = cue.ID
		s.selectBackgroundLocked(cue.ID, lighting)
		s.changedLocked()
		return s.rememberLocked(r.RequestID, hash), nil
	}
	if cue.Cache.Media.Kind == "image" || cue.Cache.Media.Kind == "" && imageFile(cue.Path) {
		s.selectImageLocked(*cue, lighting)
		s.changedLocked()
		return s.rememberLocked(r.RequestID, hash), nil
	}
	// Additive audio requests keep each independently pending addition. A normal
	// replacement retains its latest-only behavior and cancels older additions.
	mix := cue.MixAudio && cue.Cache.Media.Kind != "video" && cue.Cache.Media.Kind != "image" && !imageFile(cue.Path)
	if mix {
		s.nextCommandLocked()
	} else {
		s.invalidateLocked()
	}
	s.state.State = "loading"
	s.state.ActiveCueID = cue.ID
	s.state.LastError = ""
	s.state.Elapsed = 0
	s.state.Duration = cue.Cache.Media.Duration
	s.state.ResolvedAudioID = ""
	s.state.Paused = false
	s.state.SeekPending = false
	source := presentationSource{id: s.state.Generation, cueID: cue.ID, kind: cue.Cache.Media.Kind, duration: cue.Cache.Media.Duration, state: "loading", transportRevision: s.state.TransportRevision}
	// All preparation is serialized by loadLoop. Deadlines start at acceptance,
	// including time awaiting that one worker; current native sources keep playing.
	ctx, cancel := context.WithTimeout(s.ctx, 35*time.Second)
	job := loadJob{ctx: ctx, generation: source.id, cue: *cue, outputs: s.config.Outputs, stageSerial: s.stageSerial, mix: mix, lighting: lighting}
	if mix {
		s.mixPending[cue.ID] = &pendingAudio{source: source, cancel: cancel}
		if !s.enqueueMixLocked(job) {
			s.removePendingLocked(source.id)
			s.syncSelectedLocked()
			s.changedLocked()
			return Ack{}, problem("overloaded", "Too many audio cues are being prepared; try again")
		}
	} else {
		s.loadCancel = cancel
		s.pending = source
		s.loads <- job
	}
	go s.watchPreparation(ctx, source.id)
	s.changedLocked()
	return s.rememberLocked(r.RequestID, hash), nil
}
func (s *Service) Stop(r StopRequest) (Ack, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := fingerprint(struct {
		Kind    string
		Request StopRequest
	}{"stop", r})
	if a, ok, err := s.duplicateLocked(r.RequestID, hash); ok || err != nil {
		return a, err
	}
	s.stopLocked()
	return s.rememberLocked(r.RequestID, hash), nil
}
func (s *Service) stopLocked() {
	s.stopForegroundLocked(true, false)
}

func (s *Service) stopForegroundLocked(clearImage, hard bool) {
	s.cancelCueDMXLocked()
	s.invalidateLocked()
	s.state.StopEpoch++
	s.clearActiveLocked()
	s.foreground = presentationSource{}
	s.audioLayers = nil
	s.backgroundMuted = false
	s.fadeOut = fadeOutState{}
	if clearImage {
		s.clearImageLocked()
	}
	s.state.State = "stopping"
	s.state.LastError = ""
	if err := s.applySceneLocked(hard); err != nil {
		s.state.State = "error"
		s.state.LastError = err.Error()
	}
	s.changedLocked()
}
func (s *Service) failLocked(message string) {
	s.cancelCueDMXLocked()
	s.invalidateLocked()
	s.state.StopEpoch++
	s.clearActiveLocked()
	s.foreground = presentationSource{}
	s.audioLayers = nil
	s.backgroundMuted = false
	s.fadeOut = fadeOutState{}
	s.clearImageLocked()
	s.stageDesired = false
	s.stageSerial++
	s.stageEnablePending = false
	s.state.StageEnabled = false
	s.state.State = "error"
	s.state.LastError = message
	_ = s.applySceneLocked(true)
	s.changedLocked()
}
func (s *Service) loadLoop() {
	for {
		// A replacement command takes precedence over queued additions it cancelled.
		select {
		case <-s.ctx.Done():
			return
		case job := <-s.loads:
			s.prepare(job)
			continue
		default:
		}
		select {
		case <-s.ctx.Done():
			return
		case job := <-s.loads:
			s.prepare(job)
		case job := <-s.mixLoads:
			s.prepare(job)
		}
	}
}
func (s *Service) inspect(ctx context.Context, path string) model.Validation {
	resolved, info, err := s.files.File(path)
	if err != nil {
		status := "error"
		if errors.Is(err, os.ErrNotExist) {
			status = "missing"
		}
		return model.Validation{Status: status, Reason: err.Error()}
	}
	m, err := s.backend.Inspect(ctx, resolved)
	v := model.Validation{Status: "ready", Media: m, Size: info.Size(), Modified: info.ModTime().UnixNano()}
	if err != nil {
		v.Status = "unsupported"
		v.Reason = err.Error()
	}
	return v
}
func (s *Service) InspectFile(ctx context.Context, path string) model.Validation {
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	return s.inspect(ctx, path)
}

func (s *Service) prepare(job loadJob) {
	// Filesystem access and decoder preparation run here, never on the command
	// mutex, HTTP STOP path, or native UI event loop.
	path, info, err := s.files.File(job.cue.Path)
	cache := job.cue.Cache
	if err != nil {
		cache.Status = "error"
		if errors.Is(err, os.ErrNotExist) {
			cache.Status = "missing"
		}
		cache.Reason = err.Error()
	}
	if err == nil && (cache.Status != "ready" || info.Size() != cache.Size || info.ModTime().UnixNano() != cache.Modified) {
		cache = s.inspect(job.ctx, path)
		if cache.Status != "ready" {
			err = errors.New(cache.Reason)
		}
	}
	var devices playback.Devices
	if err == nil {
		devices, err = s.backend.Devices(job.ctx)
	}
	resolvedAudio := ""
	if err == nil && cache.Media.HasAudio {
		for _, d := range devices.Audio {
			if d.ID == job.outputs.AudioID || job.outputs.AudioID == "default" && d.Default {
				resolvedAudio = d.ID
				break
			}
		}
		if resolvedAudio == "" {
			err = errors.New("Selected audio output is unavailable; select an output in Admin")
		}
	}
	if err == nil && (cache.Media.HasVideo || cache.Media.Kind == "image") {
		err = checkDisplay(devices, job.outputs)
	}
	if job.ctx.Err() != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	pending := s.pendingForIDLocked(job.generation)
	if pending == nil || s.closed || job.ctx.Err() != nil {
		return
	}
	for i := range s.config.Cues {
		if s.config.Cues[i].ID == job.cue.ID && s.config.Cues[i].Path == job.cue.Path {
			s.config.Cues[i].Cache = cache
		}
	}
	if err != nil {
		// A failed replacement/addition never cuts an already running presentation.
		// Its unique identity is discarded; late completions cannot attach to it.
		s.removePendingLocked(job.generation)
		if s.foreground.id != 0 || len(s.audioLayers) != 0 || s.newestPendingLocked() != nil {
			s.state.LastError = err.Error()
			s.syncSelectedLocked()
			s.changedLocked()
		} else {
			s.failLocked(err.Error())
		}
		return
	}
	// An image added before validation still preserves any existing music.
	// Usually images are dispatched directly by Play after playlist validation.
	if cache.Media.Kind == "image" {
		s.removePendingLocked(job.generation)
		// Inspection corrected an unknown/stale kind to image. Retain every
		// independent source with its existing identity and transport revision.
		s.syncSelectedLocked()
		s.image = presentationSource{cueID: job.cue.ID, path: path, kind: "image"}
		s.state.ImageCueID = job.cue.ID
		if job.stageSerial == s.stageSerial {
			s.stageDesired = true
		}
		if err = s.applySceneLocked(false); err != nil {
			s.failLocked(err.Error())
			return
		}
		s.triggerCueDMXLocked(job.lighting)
		s.changedLocked()
		return
	}
	source := presentationSource{id: job.generation, cueID: job.cue.ID, path: path, kind: cache.Media.Kind, hasAudio: cache.Media.HasAudio, audioID: resolvedAudio, duration: cache.Media.Duration, paused: pending.paused, transportRevision: pending.transportRevision, state: "loading", mixAudio: cache.Media.Kind == "audio" && job.cue.MixAudio, lighting: job.lighting}
	s.removePendingLocked(job.generation)
	if job.mix && source.kind != "audio" {
		s.cancelOlderPreparationsLocked(source.id)
	}
	s.commitSourceLocked(source, job.cue)
	s.syncSelectedLocked()
	if cache.Media.HasVideo && job.stageSerial == s.stageSerial {
		s.stageDesired = true
	}
	if err = s.applySceneLocked(false); err != nil {
		s.failLocked(err.Error())
		return
	}
	s.changedLocked()
}
func checkDisplay(devices playback.Devices, outputs model.Outputs) error {
	for _, d := range devices.Displays {
		if d.ID == outputs.DisplayID {
			if (d.Primary || len(devices.Displays) == 1) && !outputs.AllowPrimary {
				return problem("primary_confirmation", "Confirm use of the primary/only display in Admin Outputs")
			}
			return nil
		}
	}
	return problem("display_unavailable", "Select an available stage display in Admin")
}
func (s *Service) eventLoop() {
	for {
		select {
		case <-s.ctx.Done():
			return
		case e, ok := <-s.backend.Events():
			if !ok {
				s.mu.Lock()
				if !s.closed {
					s.failLocked("Native backend event stream closed")
				}
				s.mu.Unlock()
				return
			}
			s.nativeEvent(e)
		}
	}
}
func (s *Service) nativeEvent(e playback.Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return
	}
	if e.Kind == "devices" {
		s.changedLocked()
		return
	}
	// A local emergency STOP, like an HTTP STOP, has no stale-generation
	// precondition. It must still stop a concurrently accepted controller PLAY.
	if e.Kind == "escape" {
		s.stageDesired = false
		s.stageSerial++
		s.stopForegroundLocked(true, true)
		// Escape closes the stage as well as stopping. Apply the decision to
		// the current generation even when a concurrent PLAY made the native
		// key event's generation stale.
		s.state.StageEnabled = false
		s.changedLocked()
		return
	}
	if e.Kind == "stage" || e.Kind == "background-error" {
		if e.SceneRevision != s.sceneRevision {
			return
		}
		s.state.StageEnabled = e.StageEnabled
		s.stageEnablePending = false
		if e.Kind == "background-error" {
			s.state.BackgroundError = e.Message
		}
		s.changedLocked()
		return
	}
	// Output loss belongs to the currently committed native scene, including
	// while a replacement cue is still being inspected. Cancel that replacement
	// instead of letting it rearm a scene after the native emergency shutdown.
	if e.Kind == "device-lost" && e.SceneRevision != 0 && e.SceneRevision == s.sceneRevision {
		s.state.OutputFault = true
		s.failLocked(e.Message)
		return
	}
	// Global failures of the committed scene (for example a stage operation
	// during replacement inspection) belong to its command generation rather
	// than the previous source's independent transport revision.
	if e.Kind == "error" && e.SceneRevision != 0 && e.SceneRevision == s.sceneRevision && e.Generation == s.sceneGeneration && e.TransportRevision == 0 {
		s.failLocked(e.Message)
		return
	}
	if e.Kind == "stopped" {
		// Legacy Stage reports its visibility through a stopped event even while
		// foreground playback continues. Acknowledge visibility without ending it.
		if _, native := s.backend.(playback.SceneBackend); !native && e.Generation == s.state.Generation {
			s.state.StageEnabled = e.StageEnabled
			s.stageEnablePending = false
			if s.state.State == "stopping" || s.state.State == "stopped" {
				s.state.State = "stopped"
			}
			s.changedLocked()
			return
		}
		if e.Generation != s.state.Generation || s.state.State != "stopping" && s.state.State != "stopped" {
			return
		}
		s.state.State = "stopped"
		if e.SceneRevision == s.sceneRevision || e.SceneRevision == 0 {
			s.state.StageEnabled = e.StageEnabled
		}
		s.changedLocked()
		return
	}
	s.sourceEventLocked(e)
}

func finitePosition(value float64) bool {
	return value >= 0 && !math.IsNaN(value) && !math.IsInf(value, 0)
}
func (s *Service) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return
	}
	s.stageDesired = false
	s.stageSerial++
	s.stopForegroundLocked(true, true)
	s.closed = true
	s.cancel()
	for ch := range s.subscribers {
		close(ch)
		delete(s.subscribers, ch)
	}
}

func ValidateLabel(label string) error {
	if strings.TrimSpace(label) == "" || len(label) > 512 || strings.ContainsAny(label, "\x00\r\n") {
		return problem("invalid_label", "Labels must contain 1–512 UTF-8 bytes without line breaks")
	}
	return nil
}
func (s *Service) String() string {
	return fmt.Sprintf("Smart Stage instance %s", s.Snapshot(false).InstanceID)
}
