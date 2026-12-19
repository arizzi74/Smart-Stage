package dmxino

import (
	"context"
	"errors"
	"math"
	"net/http"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"
)

// Mixer adds the on-disk controller connection and fixture configurations to
// the protocol client. The DMX file lives alongside, but outside, the playlist.
type Mixer struct {
	*Controller
	path         string
	manual       sync.Mutex
	output       sync.Mutex
	blackPending atomic.Bool
	fadeEpoch    atomic.Uint64

	mu             sync.Mutex
	settings       Settings
	reconnect      string
	reconnectError string
	autoCancel     context.CancelFunc
	autoDone       chan struct{}
	layoutChanged  func()
}

func Open(ctx context.Context, dir string) (*Mixer, error) {
	return openMixer(ctx, dir, newHTTPClient(), time.Minute, 3*time.Second)
}

func openMixer(ctx context.Context, dir string, client *http.Client, window, interval time.Duration) (*Mixer, error) {
	path := filepath.Join(dir, "dmx.json")
	settings, err := loadSettings(path)
	if err != nil {
		return nil, err
	}
	m := &Mixer{Controller: newController(ctx, client), path: path, settings: settings}
	if settings.Connection != (Connection{}) {
		autoCtx, cancel := context.WithCancel(m.ctx)
		m.autoCancel, m.autoDone, m.reconnect = cancel, make(chan struct{}), "retrying"
		go m.reconnectSaved(autoCtx, settings.Connection, window, interval)
	}
	return m, nil
}

func (m *Mixer) reconnectSaved(ctx context.Context, connection Connection, window, interval time.Duration) {
	defer close(m.autoDone)
	defer m.autoCancel()
	attemptCtx, finishStartup := context.WithTimeout(ctx, window)
	defer finishStartup()
	startup := true
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for attemptCtx.Err() == nil {
		if startup || m.Controller.Snapshot().Lost {
			m.setReconnect("retrying", "")
			_, err := m.Controller.Connect(attemptCtx, connection.Address, connection.Code)
			switch {
			case err == nil:
				// Once the startup connection succeeds, a later drop may be
				// retried for the rest of the app session.
				startup, attemptCtx = false, ctx
				finishStartup()
				m.setReconnect("", "")
			case attemptCtx.Err() == nil && (errors.Is(err, ErrDenied) || errors.Is(err, ErrRate)):
				// Leave the controller's pairing attempts for the operator.
				m.setReconnect("rejected", err.Error())
				return
			}
		}
		select {
		case <-attemptCtx.Done():
		case <-ticker.C:
		}
	}
	if startup && ctx.Err() == nil && errors.Is(attemptCtx.Err(), context.DeadlineExceeded) {
		m.setReconnect("timedOut", "")
	}
}

func (m *Mixer) setReconnect(state, message string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.reconnect, m.reconnectError = state, message
}

func (m *Mixer) stopReconnect() {
	if m.autoDone != nil {
		m.autoCancel()
		<-m.autoDone
	}
}

func (m *Mixer) Close() {
	m.stopReconnect()
	m.Controller.Close()
}

func (m *Mixer) Snapshot() Snapshot {
	s := m.Controller.Snapshot()
	m.mu.Lock()
	s.Reconnect, s.ReconnectError = m.reconnect, m.reconnectError
	m.mu.Unlock()
	return s
}

func (m *Mixer) Connect(ctx context.Context, address, code string) (Snapshot, error) {
	ip, err := validateConnection(address, code)
	if err != nil {
		return Snapshot{}, err
	}
	if !m.manual.TryLock() {
		return Snapshot{}, ErrBusy
	}
	defer m.manual.Unlock()
	m.mu.Lock()
	saved := m.settings.Connection
	m.mu.Unlock()
	connection := Connection{Address: ip.String(), Code: code}
	if current := m.Controller.Snapshot(); current.Session != 0 {
		if connection == saved {
			return current, nil
		}
		return Snapshot{}, ErrBusy
	}
	m.stopReconnect()
	m.setReconnect("", "")
	if current := m.Controller.Snapshot(); current.Session != 0 && connection == saved {
		return current, nil
	}
	state, err := m.Controller.Connect(ctx, connection.Address, connection.Code)
	if err != nil || connection == saved {
		return state, err
	}
	m.mu.Lock()
	next := m.settings
	next.Connection = connection
	err = saveSettings(m.path, next)
	if err == nil {
		m.settings = next
	}
	m.mu.Unlock()
	if err != nil {
		_ = m.Controller.Disconnect(m.ctx, state.Session)
		return Snapshot{}, err
	}
	return state, nil
}

func (m *Mixer) Disconnect(ctx context.Context, id uint64) error {
	if !m.manual.TryLock() {
		return ErrBusy
	}
	defer m.manual.Unlock()
	if id == 0 {
		// An operator can cancel while the automatic connection is pending.
		if m.autoDone == nil {
			return ErrSession
		}
		select {
		case <-m.autoDone:
			return ErrSession
		default:
		}
	}
	c := m.Controller
	c.mu.Lock()
	if id != 0 && c.session != nil && id != c.id {
		c.mu.Unlock()
		return ErrSession
	}
	// Cancel before clearing the session so an in-flight pair cannot replace it.
	if m.autoCancel != nil {
		m.autoCancel()
	}
	err := c.disconnect(ctx)
	c.mu.Unlock()
	m.stopReconnect()
	m.setReconnect("", "")
	return err
}

func (m *Mixer) Settings() Settings {
	m.mu.Lock()
	defer m.mu.Unlock()
	// Layouts are replaced, never edited in place, so snapshots can be read
	// while another request saves a different layout.
	return m.settings
}

func (m *Mixer) SaveLayout(revision uint64, layout Layout) (Settings, error) {
	if err := validateLayout(layout); err != nil {
		return Settings{}, err
	}
	m.mu.Lock()
	var notify func()
	defer func() {
		if notify != nil {
			notify()
		}
	}()
	defer m.mu.Unlock()
	if revision != m.settings.Revision {
		return Settings{}, ErrConflict
	}
	next := m.settings
	next.Layout, next.Revision = layout, revision+1
	if err := saveSettings(m.path, next); err != nil {
		return Settings{}, err
	}
	m.settings = next
	notify = m.layoutChanged
	return next, nil
}

func (m *Mixer) SetLayoutChanged(notify func()) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.layoutChanged = notify
}

func (m *Mixer) Write(ctx context.Context, session uint64, channel, level int) error {
	if !m.beginOutput() {
		return ErrFadeBusy
	}
	defer m.output.Unlock()
	return m.Controller.Write(ctx, session, channel, level)
}

func (m *Mixer) beginOutput() bool {
	if m.blackPending.Load() || !m.output.TryLock() {
		return false
	}
	if m.blackPending.Load() {
		m.output.Unlock()
		return false
	}
	return true
}

// InterruptFade lets remote BLACK end a ramp while the cue worker is busy.
// The worker can then run the queued blackout with the current session intact.
func (m *Mixer) InterruptFade() {
	m.fadeEpoch.Add(1)
}

func (m *Mixer) targets(revision uint64, fixtureName, presetName string) (Fixture, *Preset, error) {
	settings := m.Settings()
	if revision != settings.Revision {
		return Fixture{}, nil, ErrConflict
	}
	for _, profile := range settings.Layout.Profiles {
		if profile.Name != settings.Layout.Active {
			continue
		}
		for _, fixture := range profile.Fixtures {
			if fixture.Name != fixtureName {
				continue
			}
			if presetName == "" {
				return fixture, nil, nil
			}
			for _, preset := range fixture.Presets {
				if preset.Name == presetName {
					return fixture, &preset, nil
				}
			}
		}
	}
	return Fixture{}, nil, ErrPreset
}

func (m *Mixer) Recall(ctx context.Context, session, revision uint64, fixtureName, presetName string) (Snapshot, error) {
	epoch := m.fadeEpoch.Load()
	fixture, preset, err := m.targets(revision, fixtureName, presetName)
	if err != nil {
		return Snapshot{}, err
	}
	if preset == nil {
		return Snapshot{}, ErrPreset
	}
	if !m.beginOutput() {
		return Snapshot{}, ErrFadeBusy
	}
	defer m.output.Unlock()
	if !preset.FadeIn && !preset.FadeOut || len(fixture.Masters) == 0 {
		return m.Controller.recall(ctx, session, fixture.Start, preset.Levels)
	}
	// Apply the entire non-master look before changing any dimmer, including
	// masters that will snap because their direction is not set to fade.
	state, err := m.Controller.changeLevels(ctx, session, true, func(universe *[Channels]byte) {
		for i, level := range preset.Levels[:min(Faders, Channels-fixture.Start+1)] {
			if !fixture.isMaster(i) {
				universe[fixture.Start+i-1] = byte(level)
			}
		}
	})
	if err != nil {
		return Snapshot{}, err
	}
	return m.transitionMasters(ctx, ctx, session, state, fixture.masterLevels(preset.Levels),
		fadeDuration(preset.FadeIn, 1), fadeDuration(preset.FadeOut, 1), epoch)
}

// Fade interpolates only the physical dimmer channels marked by the operator.
// A preset supplies Fade In targets. Fade Out uses zero for each dimmer.
func (m *Mixer) Fade(ctx context.Context, session, revision uint64, fixtureName, presetName string, durationMS int) (Snapshot, error) {
	epoch := m.fadeEpoch.Load()
	if durationMS < 100 || durationMS > 10000 {
		return Snapshot{}, ErrFadeDuration
	}
	fixture, preset, err := m.targets(revision, fixtureName, presetName)
	if err != nil {
		return Snapshot{}, err
	}
	hasMaster := false
	for i, master := range fixture.Masters {
		hasMaster = hasMaster || master && fixture.Start+i <= Channels
	}
	if !hasMaster {
		return Snapshot{}, ErrMaster
	}
	if !m.beginOutput() {
		return Snapshot{}, ErrFadeBusy
	}
	defer m.output.Unlock()
	state, err := m.Controller.changeLevels(ctx, session, true, nil)
	if err != nil {
		return Snapshot{}, err
	}
	target := make([]int, Faders)
	if preset != nil {
		target = preset.Levels
	}
	duration := time.Duration(durationMS) * time.Millisecond
	return m.transitionMasters(ctx, ctx, session, state, fixture.masterLevels(target), duration, duration, epoch)
}

func (f Fixture) masterLevels(levels []int) []ChannelLevel {
	var targets []ChannelLevel
	for offset := range f.channelCount() {
		if f.isMaster(offset) {
			targets = append(targets, ChannelLevel{Channel: f.Start + offset, Level: levels[offset]})
		}
	}
	return targets
}

func fadeDuration(enabled bool, seconds float64) time.Duration {
	if !enabled {
		return 0
	}
	if seconds == 0 {
		return time.Second
	}
	return time.Duration(seconds * float64(time.Second))
}

// The caller holds output, so neither a slider nor another preset can
// interrupt the ordered non-master and master writes.
func (m *Mixer) transitionMasters(ctx, wireCtx context.Context, session uint64, state Snapshot, targets []ChannelLevel, fadeIn, fadeOut time.Duration, epoch uint64) (Snapshot, error) {
	type dimmer struct {
		index    int
		from, to byte
		duration time.Duration
	}
	var ramp, immediate []dimmer
	var longest time.Duration
	for _, target := range targets {
		index := target.Channel - 1
		from, to := state.Levels[index], byte(target.Level)
		if from == to {
			continue
		}
		duration := fadeOut
		if to > from {
			duration = fadeIn
		}
		d := dimmer{index: index, from: from, to: to, duration: duration}
		if duration == 0 {
			immediate = append(immediate, d)
		} else {
			ramp = append(ramp, d)
			longest = max(longest, duration)
		}
	}
	if m.blackPending.Load() || m.fadeEpoch.Load() != epoch {
		return Snapshot{}, ErrBlackInterrupted
	}
	if err := ctx.Err(); err != nil {
		return Snapshot{}, err
	}
	var err error
	if len(immediate) != 0 {
		state, err = m.Controller.changeLevels(wireCtx, session, false, func(universe *[Channels]byte) {
			for _, d := range immediate {
				universe[d.index] = d.to
			}
		})
	}
	if err != nil || len(ramp) == 0 {
		return state, err
	}
	started := time.Now()
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return Snapshot{}, ctx.Err()
		case <-m.ctx.Done():
			return Snapshot{}, ErrSession
		case <-ticker.C:
		}
		if m.blackPending.Load() || m.fadeEpoch.Load() != epoch {
			return Snapshot{}, ErrBlackInterrupted
		}
		elapsed := time.Since(started)
		state, err = m.Controller.changeLevels(wireCtx, session, false, func(universe *[Channels]byte) {
			for _, d := range ramp {
				from, to := float64(d.from), float64(d.to)
				progress := min(1, float64(elapsed)/float64(d.duration))
				universe[d.index] = byte(math.Round(from + (to-from)*progress))
			}
		})
		if err != nil || elapsed >= longest {
			return state, err
		}
	}
}
