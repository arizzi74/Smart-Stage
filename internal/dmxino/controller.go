package dmxino

import (
	"context"
	"encoding/binary"
	"errors"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

// Controller owns one serialized session. The pairing code is used only in
// Connect. The current session and levels live in memory for this app launch.
type Controller struct {
	ctx    context.Context
	cancel context.CancelFunc
	done   chan struct{}
	client *http.Client

	pairing           sync.Mutex
	mu                sync.Mutex
	session           *session
	id                uint64
	levels            [Channels]byte
	lost              bool
	connectionChanged func(bool)
}

type Snapshot struct {
	Session        uint64          `json:"session,omitempty"`
	Address        string          `json:"address,omitempty"`
	Levels         *[Channels]byte `json:"levels,omitempty"`
	Lost           bool            `json:"lost,omitempty"`
	Reconnect      string          `json:"reconnect,omitempty"`
	ReconnectError string          `json:"reconnectError,omitempty"`
}

func newController(ctx context.Context, client *http.Client) *Controller {
	ctx, cancel := context.WithCancel(ctx)
	c := &Controller{ctx: ctx, cancel: cancel, client: client, done: make(chan struct{})}
	go c.run()
	return c
}

func (c *Controller) Close() {
	c.cancel()
	<-c.done
}

func (c *Controller) run() {
	defer close(c.done)
	defer c.client.CloseIdleConnections()
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-c.ctx.Done():
			c.mu.Lock()
			ctx, cancel := context.WithTimeout(context.Background(), time.Second)
			_ = c.disconnect(ctx)
			cancel()
			c.mu.Unlock()
			return
		case <-ticker.C:
			c.mu.Lock()
			if c.session != nil && c.ctx.Err() == nil {
				if err := c.session.keepalive(c.ctx, c.client); err != nil && c.ctx.Err() == nil {
					c.setSessionLocked(nil, true)
				}
			}
			c.mu.Unlock()
		}
	}
}

func (c *Controller) snapshot() Snapshot {
	if c.session == nil {
		return Snapshot{Lost: c.lost}
	}
	levels := c.levels
	return Snapshot{Session: c.id, Address: c.session.address, Levels: &levels}
}

func (c *Controller) Snapshot() Snapshot {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.snapshot()
}

// SetConnectionChanged reports the current connection and subsequent changes
// in order. The callback must not call back into the controller.
func (c *Controller) SetConnectionChanged(notify func(bool)) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.connectionChanged = notify
	if notify != nil {
		notify(c.session != nil)
	}
}

func (c *Controller) setSessionLocked(next *session, lost bool) {
	wasConnected := c.session != nil
	c.session, c.lost = next, lost
	if connected := next != nil; connected != wasConnected && c.connectionChanged != nil {
		c.connectionChanged(connected)
	}
}

func validateConnection(address, pin string) (netip.Addr, error) {
	ip, err := netip.ParseAddr(strings.TrimSpace(address))
	if err != nil || !ip.Is4() || !(ip.IsPrivate() || ip.IsLinkLocalUnicast()) {
		return netip.Addr{}, ErrAddress
	}
	if len(pin) != 6 || strings.ContainsFunc(pin, func(r rune) bool { return r < '0' || r > '9' }) {
		return netip.Addr{}, ErrPIN
	}
	return ip, nil
}

func (c *Controller) Connect(ctx context.Context, address, pin string) (Snapshot, error) {
	ip, err := validateConnection(address, pin)
	if err != nil {
		return Snapshot{}, err
	}
	if !c.pairing.TryLock() {
		return Snapshot{}, ErrBusy
	}
	defer c.pairing.Unlock()
	if c.Snapshot().Session != 0 {
		return Snapshot{}, ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	stop := context.AfterFunc(c.ctx, cancel)
	defer stop()
	defer cancel()
	if c.ctx.Err() != nil {
		return Snapshot{}, ErrSession
	}
	pairCtx, finishPairing := context.WithTimeout(ctx, 7*time.Second)
	s, err := pair(pairCtx, c.client, ip.String(), pin)
	finishPairing()
	if err != nil {
		return Snapshot{}, err
	}
	flags, err := s.command(ctx, c.client, []byte{status}, 9)
	if err != nil {
		return Snapshot{}, err
	}
	if flags[0]&1 == 0 {
		return Snapshot{}, ErrOutput
	}
	levels, err := s.command(ctx, c.client, []byte{readUniverse}, Channels)
	if err != nil {
		return Snapshot{}, err
	}
	if err := s.keepalive(ctx, c.client); err != nil {
		return Snapshot{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.ctx.Err() != nil || ctx.Err() != nil {
		release, cancel := context.WithTimeout(context.Background(), time.Second)
		_, _ = s.command(release, c.client, []byte{revoke}, 0)
		cancel()
		return Snapshot{}, ErrSession
	}
	copy(c.levels[:], levels)
	c.id++
	c.setSessionLocked(s, false)
	return c.snapshot(), nil
}

// Recall writes the fixture's channels in one universe update, preserving
// the controller's current levels on every channel outside the fixture.
func (c *Controller) recall(ctx context.Context, id uint64, start int, levels []int) (Snapshot, error) {
	return c.changeLevels(ctx, id, true, func(universe *[Channels]byte) {
		for i, value := range levels[:min(len(levels), Channels-start+1)] {
			universe[start+i-1] = byte(value)
		}
	})
}

func (c *Controller) changeLevels(ctx context.Context, id uint64, readCurrent bool, change func(*[Channels]byte)) (Snapshot, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.changeLevelsLocked(ctx, id, readCurrent, change)
}

func (c *Controller) blackout(ctx context.Context, preserve [Channels]bool) (Snapshot, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.session == nil || ctx.Err() != nil {
		return Snapshot{}, ErrSession
	}
	// Retire fader and preset requests that still use the pre-BLACK session
	// ID. The encrypted wire session and its packet counter carry on.
	c.id++
	var readCurrent bool
	for _, keep := range preserve {
		readCurrent = readCurrent || keep
	}
	return c.changeLevelsLocked(ctx, c.id, readCurrent, func(universe *[Channels]byte) {
		for i, keep := range preserve {
			if !keep {
				universe[i] = 0
			}
		}
	})
}

func (c *Controller) changeLevelsLocked(ctx context.Context, id uint64, readCurrent bool, change func(*[Channels]byte)) (Snapshot, error) {
	if c.session == nil || id != c.id || ctx.Err() != nil || c.ctx.Err() != nil {
		return Snapshot{}, ErrSession
	}
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(c.ctx, cancel)
	defer stop()
	defer cancel()

	universe := c.levels
	var err error
	if readCurrent {
		var readback []byte
		readback, err = c.session.command(ctx, c.client, []byte{readUniverse}, Channels)
		copy(universe[:], readback)
	}
	if err == nil && change != nil {
		change(&universe)
		_, err = c.session.command(ctx, c.client, append([]byte{writeUniverse}, universe[:]...), 0)
	}
	if err != nil {
		if !errors.Is(err, ErrOutput) && c.ctx.Err() == nil {
			c.setSessionLocked(nil, true)
		}
		return Snapshot{}, err
	}
	c.levels = universe
	return c.snapshot(), nil
}

func (c *Controller) Write(ctx context.Context, id uint64, channel, level int) error {
	if channel < 1 || channel > Channels || level < 0 || level > 255 {
		return ErrChannel
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.session == nil || id != c.id || ctx.Err() != nil || c.ctx.Err() != nil {
		return ErrSession
	}
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(c.ctx, cancel)
	defer stop()
	defer cancel()
	command := binary.BigEndian.AppendUint16([]byte{writeChannel}, uint16(channel))
	_, err := c.session.command(ctx, c.client, append(command, byte(level)), 0)
	switch {
	case err == nil:
		c.levels[channel-1] = byte(level)
	case !errors.Is(err, ErrOutput) && c.ctx.Err() == nil:
		c.setSessionLocked(nil, true)
	}
	return err
}

func (c *Controller) Disconnect(ctx context.Context, id uint64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if id != c.id && c.session != nil {
		return ErrSession
	}
	return c.disconnect(ctx)
}

func (c *Controller) disconnect(ctx context.Context) error {
	s := c.session
	c.setSessionLocked(nil, false)
	if s == nil {
		return nil
	}
	_, err := s.command(ctx, c.client, []byte{revoke}, 0)
	c.client.CloseIdleConnections()
	return err
}
