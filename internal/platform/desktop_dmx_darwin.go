//go:build darwin && cgo

package platform

/*
#include "bridge.h"
*/
import "C"

func DesktopChooseDMX(id uint64, save bool) bool {
	var saving C.int
	if save {
		saving = 1
	}
	return C.ss_desktop_choose_dmx(C.uint64_t(id), saving) != 0
}
