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
		autoCtx, cancel := context.WithTimeout(m.ctx, window)
		m.autoCancel, m.autoDone, m.reconnect = cancel, make(chan struct{}), "retrying"
		go m.reconnectSaved(autoCtx, settings.Connection, interval)
	}
	return m, nil
}

func (m *Mixer) reconnectSaved(ctx context.Context, connection Connection, interval time.Duration) {
	defer close(m.autoDone)
	defer m.autoCancel()
	state, message := "", ""
	for ctx.Err() == nil {
		_, err := m.Controller.Connect(ctx, connection.Address, connection.Code)
		if err == nil || ctx.Err() != nil {
			break
		}
		// An explicit code rejection or rate limit needs operator action.
		// Continuing here would consume pairing attempts or prolong the lockout.
		if errors.Is(err, ErrDenied) || errors.Is(err, ErrRate) {
			state, message = "rejected", err.Error()
			break
		}
		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
		case <-timer.C:
		}
		timer.Stop()
	}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) && m.Controller.Snapshot().Session == 0 {
		state = "timedOut"
	}
	m.mu.Lock()
	m.reconnect, m.reconnectError = state, message
	m.mu.Unlock()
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
	m.stopReconnect()
	m.mu.Lock()
	m.reconnect, m.reconnectError = "", ""
	saved := m.settings.Connection
	m.mu.Unlock()
	connection := Connection{Address: ip.String(), Code: code}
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
	return m.transitionMasters(ctx, session, state, fixture, *preset, time.Second)
}

// Fade interpolates only the physical dimmer channels marked by the operator.
// A preset supplies Fade In targets. Fade Out uses zero for each dimmer.
func (m *Mixer) Fade(ctx context.Context, session, revision uint64, fixtureName, presetName string, durationMS int) (Snapshot, error) {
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
	target := Preset{Levels: make([]int, Faders), FadeIn: true, FadeOut: true}
	if preset != nil {
		target.Levels = preset.Levels
	}
	return m.transitionMasters(ctx, session, state, fixture, target, time.Duration(durationMS)*time.Millisecond)
}

// The caller holds output, so neither a slider nor another preset can
// interrupt the ordered non-master and master writes.
func (m *Mixer) transitionMasters(ctx context.Context, session uint64, state Snapshot, fixture Fixture, target Preset, duration time.Duration) (Snapshot, error) {
	type dimmer struct {
		index    int
		from, to byte
	}
	var ramp, immediate []dimmer
	for i, master := range fixture.Masters {
		index := fixture.Start + i - 1
		if !master || index >= Channels {
			continue
		}
		from, to := state.Levels[index], byte(target.Levels[i])
		switch {
		case from == to:
			continue
		case to > from && target.FadeIn || to < from && target.FadeOut:
			ramp = append(ramp, dimmer{index, from, to})
		default:
			immediate = append(immediate, dimmer{index, from, to})
		}
	}
	var err error
	if len(immediate) != 0 {
		state, err = m.Controller.changeLevels(ctx, session, false, func(universe *[Channels]byte) {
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
			return Snapshot{}, ErrSession
		case <-m.ctx.Done():
			return Snapshot{}, ErrSession
		case <-ticker.C:
		}
		if m.blackPending.Load() {
			return Snapshot{}, ErrBlackInterrupted
		}
		progress := min(1, time.Since(started).Seconds()/duration.Seconds())
		state, err = m.Controller.changeLevels(ctx, session, false, func(universe *[Channels]byte) {
			for _, d := range ramp {
				from, to := float64(d.from), float64(d.to)
				universe[d.index] = byte(math.Round(from + (to-from)*progress))
			}
		})
		if err != nil || progress == 1 {
			return state, err
		}
	}
}
