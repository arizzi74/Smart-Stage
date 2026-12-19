//go:build darwin && cgo

package platform

/*
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/pwr_mgt/IOPMLib.h>

static IOReturn ss_prevent_idle_sleep(IOPMAssertionID *assertion) {
    return IOPMAssertionCreateWithName(kIOPMAssertionTypePreventUserIdleSystemSleep,
        kIOPMAssertionLevelOn, CFSTR("Smart Stage is running"), assertion);
}
*/
import "C"

import "fmt"

// PreventIdleSleep holds a system sleep assertion until the returned function
// is called. The stage window owns its separate display sleep assertion.
func PreventIdleSleep() (func(), error) {
	var assertion C.IOPMAssertionID
	if result := C.ss_prevent_idle_sleep(&assertion); result != C.kIOReturnSuccess {
		return nil, fmt.Errorf("IOPMAssertionCreateWithName returned 0x%08x", uint32(result))
	}
	return func() { C.IOPMAssertionRelease(assertion) }, nil
}
