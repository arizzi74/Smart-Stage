package dmxino

import (
	"bytes"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/chacha20poly1305"
)

type testTransport func(*http.Request) (*http.Response, error)

func (f testTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// firmware models the controller side with independent P-256 and transcript
// construction. It checks the client proof and authenticates every command.
func firmware(t *testing.T, corruptProof bool, levels *[512]byte, commands chan byte) *http.Client {
	return firmwareWithFrames(t, corruptProof, levels, commands, nil)
}

func firmwareWithFrames(t *testing.T, corruptProof bool, levels *[512]byte, commands chan byte, frames chan<- [Channels]byte) *http.Client {
	const pin = "012345"
	curve := elliptic.P256()
	decode := func(s string) []byte {
		b, err := hex.DecodeString(s)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	mX, mY := elliptic.UnmarshalCompressed(curve, decode("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f"))
	nX, nY := elliptic.UnmarshalCompressed(curve, decode("03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49"))
	w := sha256.Sum256([]byte("DMXino v2 PIN" + pin + "\x00"))
	y := sha256.Sum256([]byte("fixed controller scalar for test"))
	maskX, maskY := curve.ScalarMult(nX, nY, w[:])
	baseX, baseY := curve.ScalarBaseMult(y[:])
	bX, bY := curve.Add(baseX, baseY, maskX, maskY)
	pB := elliptic.Marshal(curve, bX, bY)
	var proofA, proofB, keys []byte
	var sequence, lastNOOP uint32
	var paired bool
	return &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		body, err := io.ReadAll(r.Body)
		r.Body.Close()
		if err != nil || r.Host != "192.168.1.23" || r.Method != "POST" || r.Proto != "HTTP/1.1" || r.Header.Get("Content-Type") != "application/octet-stream" || int(r.ContentLength) != len(body) {
			t.Errorf("Unexpected controller request: %s %s", r.Method, r.URL)
		}
		if bytes.Contains(body, []byte(pin)) {
			t.Error("Sent the raw pairing code to the controller")
		}
		answer := func(code int, payload []byte) (*http.Response, error) {
			w := httptest.NewRecorder()
			w.Header().Set("Content-Type", "application/octet-stream")
			w.WriteHeader(code)
			w.Write(payload)
			r := w.Result()
			r.ContentLength = int64(len(payload))
			return r, nil
		}
		switch r.URL.Path {
		case "/v2/pair/start":
			aX, aY := elliptic.Unmarshal(curve, body)
			if aX == nil {
				return answer(400, nil)
			}
			mwx, mwy := curve.ScalarMult(mX, mY, w[:])
			negative := new(big.Int).Sub(curve.Params().P, mwy)
			unmaskedX, unmaskedY := curve.Add(aX, aY, mwx, negative)
			kX, kY := curve.ScalarMult(unmaskedX, unmaskedY, y[:])
			var tt bytes.Buffer
			for _, field := range [][]byte{[]byte("client"), []byte("controller"), body, pB, elliptic.Marshal(curve, kX, kY), w[:]} {
				_ = binary.Write(&tt, binary.LittleEndian, uint64(len(field)))
				tt.Write(field)
			}
			hash := sha256.Sum256(tt.Bytes())
			confirm, _ := hkdf.Key(sha256.New, hash[16:], nil, "ConfirmationKeysDMXino v2", 32)
			mac := hmac.New(sha256.New, confirm[:16])
			mac.Write(tt.Bytes())
			proofA = mac.Sum(nil)
			mac = hmac.New(sha256.New, confirm[16:])
			mac.Write(tt.Bytes())
			proofB = mac.Sum(nil)
			keys, _ = hkdf.Key(sha256.New, hash[:16], nil, "DMXino v2 traffic keys", 64)
			return answer(200, pB)
		case "/v2/pair/finish":
			if !hmac.Equal(proofA, body) {
				return answer(401, nil)
			}
			paired, sequence, lastNOOP = true, 0, 0
			if corruptProof {
				proofB[0] ^= 1
			}
			return answer(200, proofB)
		case "/v2/control":
			if !paired || len(body) < 21 {
				return answer(401, nil)
			}
			if seq := binary.BigEndian.Uint32(body); seq != sequence+1 {
				t.Errorf("Got sequence %d, expected %d", seq, sequence+1)
				return answer(401, nil)
			}
			sequence++
			var nonce [12]byte
			copy(nonce[8:], body[:4])
			incoming, _ := chacha20poly1305.New(keys[:32])
			command, err := incoming.Open(nil, nonce[:], body[4:], body[:4])
			if err != nil || len(command) == 0 {
				return answer(401, nil)
			}
			commands <- command[0]
			result := []byte{0}
			switch command[0] {
			case 1:
				next := binary.BigEndian.Uint32(command[1:])
				if next <= lastNOOP {
					t.Errorf("NOOP sequence did not advance: %d", next)
				}
				lastNOOP = next
			case 2:
				result = append(result, 1, 0, 0, 0, 1, 0, 0, 0, 0)
			case 4:
				levels[binary.BigEndian.Uint16(command[1:])-1] = command[3]
			case 5:
				result = append(result, levels[:]...)
			case 6:
				if len(command) != 513 {
					t.Errorf("Unexpected universe packet length: %d", len(command))
				}
				copy(levels[:], command[1:])
				if frames != nil {
					frames <- *levels
				}
			case 8:
				paired = false
			default:
				t.Errorf("Unexpected DMX operation: %d", command[0])
				result[0] = 2
			}
			outgoing, _ := chacha20poly1305.New(keys[32:])
			return answer(200, outgoing.Seal(bytes.Clone(body[:4]), nonce[:], result, body[:4]))
		}
		return answer(404, nil)
	})}
}

func TestControllerPairsReadsWritesAndKeepsAlive(t *testing.T) {
	levels := [512]byte{0: 19, 100: 87, 511: 9}
	commands := make(chan byte, 16)
	c := newController(t.Context(), firmware(t, false, &levels, commands))
	t.Cleanup(c.Close)
	connections := make(chan bool, 3)
	c.SetConnectionChanged(func(connected bool) { connections <- connected })
	if <-connections {
		t.Fatal("new controller reported an active session")
	}
	state, err := c.Connect(t.Context(), "192.168.1.23", "012345")
	if err != nil || state.Session == 0 || state.Levels == nil || *state.Levels != levels {
		t.Fatalf("failed to pair and read all channels: %v", err)
	}
	select {
	case connected := <-connections:
		if !connected {
			t.Fatal("successful pairing did not enable DMX controls")
		}
	default:
		t.Fatal("successful pairing did not report the connection")
	}
	expect := func(want byte) {
		t.Helper()
		select {
		case got := <-commands:
			if got != want {
				t.Fatalf("got operation %d, expected %d", got, want)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("missing operation %d", want)
		}
	}
	expect(2)
	expect(5)
	expect(1)
	for _, ch := range []int{0, 513} {
		if err := c.Write(t.Context(), state.Session, ch, 255); !errors.Is(err, ErrChannel) {
			t.Fatalf("allowed invalid channel %d", ch)
		}
	}
	if err := c.Write(t.Context(), state.Session+1, 512, 255); !errors.Is(err, ErrSession) {
		t.Fatal("accepted a write from a stale session")
	}
	if err := c.Write(t.Context(), state.Session, 512, 255); err != nil {
		t.Fatal(err)
	}
	expect(4)
	if state := c.Snapshot(); state.Levels == nil || state.Levels[511] != 255 || state.Levels[100] != 87 {
		t.Fatal("write failed or affected another channel")
	}
	expect(1)
	if err := c.Disconnect(t.Context(), state.Session); err != nil {
		t.Fatal(err)
	}
	select {
	case connected := <-connections:
		if connected {
			t.Fatal("disconnect left DMX controls enabled")
		}
	default:
		t.Fatal("disconnect did not report the change")
	}
	expect(8)
	if c.Snapshot().Session != 0 || levels[511] != 255 {
		t.Fatal("disconnect must revoke the session and preserve DMX output")
	}
}

func TestControllerRejectsWrongPINAndUnverifiedProof(t *testing.T) {
	for _, test := range []struct {
		name         string
		pin          string
		corruptProof bool
	}{
		{name: "wrong PIN", pin: "654321"},
		{name: "wrong proof", pin: "012345", corruptProof: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			commands := make(chan byte, 1)
			c := newController(t.Context(), firmware(t, test.corruptProof, new([512]byte), commands))
			t.Cleanup(c.Close)
			state, err := c.Connect(t.Context(), "192.168.1.23", test.pin)
			if !errors.Is(err, ErrDenied) || state.Session != 0 || len(commands) != 0 {
				t.Fatalf("controller proof was not required before encrypted control: %v", err)
			}
		})
	}
}

func TestControllerRequiresLocalIPv4AndDoesNotFollowRedirects(t *testing.T) {
	client := newHTTPClient()
	transport := client.Transport.(*http.Transport)
	if transport.Proxy != nil {
		t.Fatal("controller requests must bypass environment proxies")
	}
	client.Transport = testTransport(func(*http.Request) (*http.Response, error) {
		t.Error("invalid address reached the HTTP transport")
		return nil, errors.New("unexpected request")
	})
	c := newController(t.Context(), client)
	t.Cleanup(c.Close)
	for _, addr := range []string{"127.0.0.1", "169.254.169.254:80", "8.8.8.8", "http://10.0.0.1", "10.0.0.1/home", "local.test", "::ffff:192.168.0.1"} {
		if _, err := c.Connect(t.Context(), addr, "012345"); !errors.Is(err, ErrAddress) {
			t.Errorf("accepted invalid IP %q: %v", addr, err)
		}
	}
	if _, err := c.Connect(t.Context(), "192.168.1.23", "12345"); !errors.Is(err, ErrPIN) {
		t.Fatalf("short pairing code: %v", err)
	}
	follow, _ := http.NewRequest("GET", "http://untrusted.test", strings.NewReader(""))
	if err := client.CheckRedirect(follow, nil); !errors.Is(err, http.ErrUseLastResponse) {
		t.Fatalf("unsafe redirect policy: %v", err)
	}
}
