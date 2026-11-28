package httpapi

import (
	"context"
	"errors"
	"net/http"

	"smartstage/internal/dmxino"
)

// DMXFixture is installed on the loopback Admin listener only.
type DMXFixture interface {
	Snapshot() dmxino.Snapshot
	Connect(context.Context, string, string) (dmxino.Snapshot, error)
	Write(context.Context, uint64, int, int) error
	Disconnect(context.Context, uint64) error
}

func (a *API) SetDMXFixture(fixture DMXFixture) {
	if a.role != "admin" {
		return
	}
	a.mu.Lock()
	a.dmxFixture = fixture
	a.mu.Unlock()
}

func (a *API) dmxRequest(w http.ResponseWriter, r *http.Request) {
	a.mu.RLock()
	fixture := a.dmxFixture
	a.mu.RUnlock()
	if fixture == nil {
		fail(w, http.StatusNotImplemented, "dmx_unavailable", "DMX Fixture is unavailable in this host.")
		return
	}
	switch r.URL.Path {
	case "/api/dmx":
		writeJSON(w, http.StatusOK, fixture.Snapshot())
	case "/api/dmx/connect":
		var body struct {
			Address string `json:"address"`
			Code    string `json:"code"`
		}
		if !decodeLimit(w, r, &body, 256) {
			return
		}
		state, err := fixture.Connect(r.Context(), body.Address, body.Code)
		if err != nil {
			failDMX(w, err)
			return
		}
		writeJSON(w, http.StatusOK, state)
	case "/api/dmx/channel":
		var body struct {
			Session uint64 `json:"session"`
			Channel int    `json:"channel"`
			Level   *int   `json:"level"`
		}
		if !decodeLimit(w, r, &body, 256) {
			return
		}
		if body.Session == 0 || body.Level == nil {
			failDMX(w, dmxino.ErrChannel)
			return
		}
		if err := fixture.Write(r.Context(), body.Session, body.Channel, *body.Level); err != nil {
			failDMX(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"acknowledged": true})
	case "/api/dmx/disconnect":
		var body struct {
			Session uint64 `json:"session"`
		}
		if !decodeLimit(w, r, &body, 256) {
			return
		}
		if body.Session == 0 {
			failDMX(w, dmxino.ErrSession)
			return
		}
		if err := fixture.Disconnect(r.Context(), body.Session); err != nil {
			failDMX(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"disconnected": true})
	}
}

func failDMX(w http.ResponseWriter, err error) {
	status, code := http.StatusBadGateway, "dmx_controller_error"
	switch {
	case errors.Is(err, dmxino.ErrAddress), errors.Is(err, dmxino.ErrPIN), errors.Is(err, dmxino.ErrChannel):
		status, code = http.StatusBadRequest, "dmx_invalid_input"
	case errors.Is(err, dmxino.ErrBusy), errors.Is(err, dmxino.ErrSession):
		status, code = http.StatusConflict, "dmx_session_unavailable"
	case errors.Is(err, dmxino.ErrRate):
		status, code = http.StatusTooManyRequests, "dmx_rate_limited"
	case errors.Is(err, dmxino.ErrDenied):
		// A controller denial must not look like an expired Smart Stage session.
		status, code = http.StatusForbidden, "dmx_pair_denied"
	}
	fail(w, status, code, err.Error())
}
