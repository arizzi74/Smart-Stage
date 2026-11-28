// Package dmxino controls one local DMXino controller using its v2 protocol.
package dmxino

import (
	"bytes"
	"context"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"math"
	"net"
	"net/http"
	"time"

	"golang.org/x/crypto/chacha20poly1305"
)

const (
	Channels       = 512
	noop           = 1
	status         = 2
	writeChannel   = 4
	readUniverse   = 5
	writeUniverse  = 6
	revoke         = 8
	packetOverhead = 4 + chacha20poly1305.Overhead
)

var (
	ErrAddress  = errors.New("Enter a private or link-local IPv4 address for DMXino.")
	ErrPIN      = errors.New("Enter the six-digit pairing code shown on DMXino.")
	ErrBusy     = errors.New("DMXino is already connected or pairing. Disconnect the current remote or wait a few seconds.")
	ErrRate     = errors.New("DMXino is limiting pairing attempts. Wait up to two minutes before retrying.")
	ErrDenied   = errors.New("DMXino pairing failed. Check the six-digit code.")
	ErrNetwork  = errors.New("Could not reach DMXino. Check its IP address, local network and macOS Local Network permission.")
	ErrSession  = errors.New("The DMXino connection has ended. Pair again to continue.")
	ErrOutput   = errors.New("DMXino reports that its DMX output is unavailable.")
	ErrChannel  = errors.New("Choose a DMX channel from 1 to 512 and a level from 0 to 255.")
	errProtocol = errors.New("DMXino returned an invalid v2 response.")
)

type session struct {
	address  string
	send     cipher.AEAD
	receive  cipher.AEAD
	sequence uint32
	noops    uint32
}

func newHTTPClient() *http.Client {
	return &http.Client{
		Transport: &http.Transport{
			DialContext:  (&net.Dialer{Timeout: 2500 * time.Millisecond}).DialContext,
			MaxIdleConns: 1, MaxIdleConnsPerHost: 1, IdleConnTimeout: 2 * time.Second,
			MaxResponseHeaderBytes: 4096, DisableCompression: true,
		},
		Timeout:       3 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

func post(ctx context.Context, client *http.Client, address, path string, payload []byte, maxResponse int) ([]byte, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://"+address+path, bytes.NewReader(payload))
	if err != nil {
		return nil, 0, errProtocol
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	// Never automatically replay a request if its result is lost. The next
	// command needs a fresh packet sequence, even after a network failure.
	req.GetBody = nil
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, ErrNetwork
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, res.StatusCode, nil
	}
	if res.Header.Get("Content-Type") != "application/octet-stream" || res.ContentLength < 1 || res.ContentLength > int64(maxResponse) {
		return nil, 0, errProtocol
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, int64(maxResponse)+1))
	if err != nil || int64(len(body)) != res.ContentLength {
		return nil, 0, errProtocol
	}
	return body, res.StatusCode, nil
}

func pair(ctx context.Context, client *http.Client, address, pin string) (*session, error) {
	exchange, err := startExchange(pin)
	if err != nil {
		return nil, err
	}
	pairPost := func(path string, payload []byte, size int) ([]byte, error) {
		body, code, err := post(ctx, client, address, path, payload, size)
		if err != nil {
			return nil, err
		}
		switch code {
		case http.StatusOK:
			if len(body) == size {
				return body, nil
			}
		case http.StatusUnauthorized:
			return nil, ErrDenied
		case http.StatusConflict:
			return nil, ErrBusy
		case http.StatusTooManyRequests:
			return nil, ErrRate
		}
		return nil, errProtocol
	}
	pB, err := pairPost("/v2/pair/start", exchange.pA, pointSize)
	if err != nil {
		return nil, err
	}
	proof, expected, keys, err := exchange.finish(pB)
	if err != nil {
		return nil, err
	}
	actual, err := pairPost("/v2/pair/finish", proof, sha256.Size)
	if err != nil {
		return nil, err
	}
	if !hmac.Equal(actual, expected) {
		return nil, ErrDenied
	}
	send, _ := chacha20poly1305.New(keys[:chacha20poly1305.KeySize])
	receive, _ := chacha20poly1305.New(keys[chacha20poly1305.KeySize:])
	return &session{address: address, send: send, receive: receive}, nil
}

func (s *session) command(ctx context.Context, client *http.Client, command []byte, resultSize int) ([]byte, error) {
	if s.sequence == math.MaxUint32 {
		return nil, ErrSession
	}
	s.sequence++
	var nonce [chacha20poly1305.NonceSize]byte
	sequence := nonce[8:]
	binary.BigEndian.PutUint32(sequence, s.sequence)
	packet := s.send.Seal(bytes.Clone(sequence), nonce[:], command, sequence)
	body, code, err := post(ctx, client, s.address, "/v2/control", packet, packetOverhead+1+resultSize)
	if err != nil {
		return nil, err
	}
	if code == http.StatusUnauthorized {
		return nil, ErrSession
	}
	if code != http.StatusOK || len(body) <= packetOverhead || !bytes.Equal(body[:4], sequence) {
		return nil, errProtocol
	}
	result, err := s.receive.Open(nil, nonce[:], body[4:], sequence)
	if err != nil || len(result) == 0 {
		return nil, errProtocol
	}
	if result[0] == 4 && len(result) == 1 {
		return nil, ErrOutput
	}
	if result[0] != 0 || len(result) != resultSize+1 {
		return nil, errProtocol
	}
	return result[1:], nil
}

func (s *session) keepalive(ctx context.Context, client *http.Client) error {
	if s.noops == math.MaxUint32 {
		return ErrSession
	}
	s.noops++
	command := binary.BigEndian.AppendUint32([]byte{noop}, s.noops)
	_, err := s.command(ctx, client, command, 0)
	return err
}
