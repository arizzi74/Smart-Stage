package model

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// DMXAction identifies a saved look without embedding levels or controller
// credentials in the playlist. The zero value leaves the lights as they are.
type DMXAction struct {
	Kind    string `json:"kind,omitempty"`
	Profile string `json:"profile,omitempty"`
	Fixture string `json:"fixture,omitempty"`
	Preset  string `json:"preset,omitempty"`
}

type DMXPreset struct {
	DMXAction
	Color          string `json:"color,omitempty"`
	RemotePosition int    `json:"remotePosition,omitempty"`
	RemoteHidden   bool   `json:"remoteHidden,omitempty"`
}

const DMXNameLimit = 64

func ValidDMXLabel(name string) bool {
	return len(name) <= DMXNameLimit && utf8.ValidString(name) && name == strings.TrimSpace(name) &&
		strings.IndexFunc(name, unicode.IsControl) < 0
}

func (d DMXAction) Valid() bool {
	switch d.Kind {
	case "", "black":
		return d.Profile == "" && d.Fixture == "" && d.Preset == ""
	case "global", "fixture", "scene":
		return d.Profile != "" && ValidDMXLabel(d.Profile) && d.Preset != "" && ValidDMXLabel(d.Preset) &&
			((d.Kind != "fixture" && d.Fixture == "") || (d.Kind == "fixture" && d.Fixture != "" && ValidDMXLabel(d.Fixture)))
	default:
		return false
	}
}
