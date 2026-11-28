package dmxino

import (
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"

	"filippo.io/nistec"
)

const pointSize = 65

// RFC 9382 section 6, in compressed SEC1 form. The second prefix has
// the opposite parity from N because the client subtracts w*N.
var (
	pointM = spakePoint("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f")
	minusN = spakePoint("02d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49")
)

func spakePoint(hexPoint string) *nistec.P256Point {
	encoded, _ := hex.DecodeString(hexPoint)
	point, err := nistec.NewP256Point().SetBytes(encoded)
	if err != nil {
		panic(err) // Invalid protocol constant.
	}
	return point
}

type exchange struct {
	x, w []byte
	pA   []byte
}

func startExchange(pin string) (exchange, error) {
	curve := ecdh.P256()
	var w []byte
	for counter := range 256 {
		candidate := append([]byte("DMXino v2 PIN"+pin), byte(counter))
		digest := sha256.Sum256(candidate)
		if _, err := curve.NewPrivateKey(digest[:]); err == nil {
			w = digest[:]
			break
		}
	}
	if w == nil {
		return exchange{}, errProtocol
	}
	key, err := curve.GenerateKey(rand.Reader)
	if err != nil {
		return exchange{}, err
	}
	// The scalar lengths come from SHA-256 and the P-256 private key API.
	x := key.Bytes()
	base, _ := nistec.NewP256Point().SetBytes(key.PublicKey().Bytes())
	mask, _ := nistec.NewP256Point().ScalarMult(pointM, w)
	pA := base.Add(base, mask).Bytes()
	if len(pA) != pointSize {
		return exchange{}, errProtocol
	}
	return exchange{x: x, w: w, pA: pA}, nil
}

func (e exchange) finish(pB []byte) (clientProof, controllerProof, traffic []byte, err error) {
	if len(pB) != pointSize || pB[0] != 4 {
		return nil, nil, nil, errProtocol
	}
	peer, err := nistec.NewP256Point().SetBytes(pB)
	if err != nil {
		return nil, nil, nil, errProtocol
	}
	mask, _ := nistec.NewP256Point().ScalarMult(minusN, e.w)
	peer.Add(peer, mask)
	shared, _ := peer.ScalarMult(peer, e.x)
	encoded := shared.Bytes()
	if len(encoded) != pointSize {
		return nil, nil, nil, errProtocol
	}

	// TT = len(A)||A||len(B)||B||len(pA)||pA||len(pB)||pB||len(K)||K||len(w)||w.
	var transcript []byte
	for _, field := range [][]byte{[]byte("client"), []byte("controller"), e.pA, pB, encoded, e.w} {
		transcript = binary.LittleEndian.AppendUint64(transcript, uint64(len(field)))
		transcript = append(transcript, field...)
	}
	digest := sha256.Sum256(transcript)
	confirmation, err := hkdf.Key(sha256.New, digest[16:], nil, "ConfirmationKeysDMXino v2", 32)
	if err != nil {
		return nil, nil, nil, err
	}
	prove := func(key []byte) []byte {
		mac := hmac.New(sha256.New, key)
		mac.Write(transcript)
		return mac.Sum(nil)
	}
	traffic, err = hkdf.Key(sha256.New, digest[:16], nil, "DMXino v2 traffic keys", 64)
	return prove(confirmation[:16]), prove(confirmation[16:]), traffic, err
}
