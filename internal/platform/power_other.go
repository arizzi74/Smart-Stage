//go:build !darwin || !cgo

package platform

func PreventIdleSleep() (func(), error) { return func() {}, nil }
