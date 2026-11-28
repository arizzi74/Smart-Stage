package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"smartstage/internal/auth"
	"smartstage/internal/dmxino"
	"smartstage/internal/web"
)

type testDMXFixture struct {
	state dmxino.Snapshot
	calls int
}

func (f *testDMXFixture) Snapshot() dmxino.Snapshot { return f.state }
func (f *testDMXFixture) Connect(_ context.Context, address, code string) (dmxino.Snapshot, error) {
	f.calls++
	if code != "012345" {
		return dmxino.Snapshot{}, dmxino.ErrDenied
	}
	f.state = dmxino.Snapshot{Session: 7, Address: address, Levels: &[512]byte{511: 210}}
	return f.state, nil
}
func (f *testDMXFixture) Write(_ context.Context, session uint64, channel, level int) error {
	if session != f.state.Session {
		return dmxino.ErrSession
	}
	f.state.Levels[channel-1] = byte(level)
	return nil
}
func (f *testDMXFixture) Disconnect(context.Context, uint64) error {
	f.state = dmxino.Snapshot{}
	return nil
}

func TestDMXFixtureAdminRoutes(t *testing.T) {
	const origin = "http://127.0.0.1:8787"
	const pairPath = "/api/dmx/connect"
	const credentials = `{"address":"192.168.1.23","code":"012345"}`
	api, authn, service, _ := setupAPI(t)
	admin, _ := authn.LocalAdmin("")
	remote, _ := authn.PairCommand(authn.CommandToken(), "dmx-remote")
	command := NewCommand(service, authn, web.Handler(), []string{"127.0.0.1"}, 8787)
	fixture := &testDMXFixture{}
	api.SetDMXFixture(fixture)
	command.SetDMXFixture(fixture)
	for _, tc := range []struct {
		api     *API
		session auth.Session
		origin  string
		want    int
	}{
		{api, auth.Session{}, origin, 401},
		{api, admin, "", 403},
		{api, admin, "http://127.0.0.1:1234", 403},
		{api, auth.Session{ID: admin.ID, CSRF: "bad"}, origin, 403},
		{command, remote, origin, 403},
	} {
		if res := request(tc.api, "POST", pairPath, credentials, tc.session, tc.origin); res.Code != tc.want || fixture.calls != 0 {
			t.Fatalf("unexpected permission result: HTTP %d, controller called %d", res.Code, fixture.calls)
		}
	}
	if res := request(command, "GET", "/assets/dmx-fixture.js", "", remote, ""); res.Code != http.StatusNotFound {
		t.Fatalf("remote received the Admin asset: HTTP %d", res.Code)
	}
	if res := request(api, "GET", "/assets/dmx-fixture.js", "", admin, ""); res.Code != http.StatusOK {
		t.Fatalf("Admin did not receive the feature module: HTTP %d", res.Code)
	}
	if res := request(api, "POST", pairPath, `{"address":"192.168.1.23","code":"123456"}`, admin, origin); res.Code != 403 || !strings.Contains(res.Body.String(), "dmx_pair_denied") {
		t.Fatal("Controller pairing denial was confused with expiration of the Admin session")
	}
	res := request(api, "POST", pairPath, credentials, admin, origin)
	var state dmxino.Snapshot
	if res.Code != 200 || strings.Contains(res.Body.String(), "012345") || json.Unmarshal(res.Body.Bytes(), &state) != nil || state.Session != 7 || state.Levels == nil || state.Levels[511] != 210 {
		t.Fatal("Admin did not get the requested levels or received the pairing code")
	}
	if res := request(api, "PUT", "/api/dmx/channel", `{"session":7,"channel":512,"level":0}`, admin, origin); res.Code != 200 || fixture.state.Levels[511] != 0 {
		t.Fatal("Admin could not set channel 512 to zero")
	}
	if res := request(api, "POST", "/api/dmx/disconnect", `{"session":7}`, admin, origin); res.Code != 200 || fixture.state.Session != 0 {
		t.Fatal("Admin could not disconnect the controller")
	}
}
