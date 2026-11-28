//go:build !darwin || !cgo

package platform

func DesktopChooseDMX(uint64, bool) bool { return false }
