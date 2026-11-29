package dmxino

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"smartstage/internal/model"
)

const (
	Faders         = 8
	DefaultProfile = "default"
	SettingsLimit  = 2 << 20
	maxProfiles    = 16
	maxFixtures    = 32
	maxPresets     = 32
)

var (
	ErrSettings         = errors.New("Invalid DMX configuration. Check names, channels and preset levels.")
	ErrSave             = errors.New("Could not save the local DMX configuration.")
	ErrConflict         = errors.New("The DMX configuration changed. Reopen DMX Fixture and try again.")
	ErrPreset           = errors.New("That DMX preset is no longer available.")
	ErrMaster           = errors.New("Mark a fader in this fixture as Master before fading.")
	ErrFadeDuration     = errors.New("Choose a DMX fade duration from 0.1 to 10 seconds.")
	ErrFadeBusy         = errors.New("A DMX level change is already in progress.")
	ErrBlackInterrupted = errors.New("BLACK interrupted the DMX level change.")
)

type Connection struct {
	Address string `json:"address"`
	Code    string `json:"code"`
}

type Layout struct {
	Active   string    `json:"active"`
	Profiles []Profile `json:"profiles"`
}

type Profile struct {
	Name          string         `json:"name"`
	Fixtures      []Fixture      `json:"fixtures"`
	GlobalPresets []GlobalPreset `json:"globalPresets,omitempty"`
	Scenes        []Scene        `json:"scenes,omitempty"`
	RemoteOrder   []PresetRef    `json:"remoteOrder,omitempty"`
	RemoteHidden  []PresetRef    `json:"remoteHidden,omitempty"`
}

type GlobalPreset struct {
	Name           string         `json:"name"`
	Levels         []ChannelLevel `json:"levels"`
	Color          string         `json:"color,omitempty"`
	FadeIn         bool           `json:"fadeIn,omitempty"`
	FadeOut        bool           `json:"fadeOut,omitempty"`
	FadeInSeconds  float64        `json:"fadeInSeconds,omitempty"`
	FadeOutSeconds float64        `json:"fadeOutSeconds,omitempty"`
}

type ChannelLevel struct {
	Channel int `json:"channel"`
	Level   int `json:"level"`
}

func (l Layout) activeProfile() Profile {
	for _, profile := range l.Profiles {
		if profile.Name == l.Active {
			return profile
		}
	}
	return Profile{}
}

type Fixture struct {
	Name    string   `json:"name"`
	Start   int      `json:"start"`
	Labels  []string `json:"labels"`
	Masters []bool   `json:"masters,omitempty"`
	Presets []Preset `json:"presets"`
}

type Preset struct {
	Name    string `json:"name"`
	Levels  []int  `json:"levels"`
	FadeIn  bool   `json:"fadeIn,omitempty"`
	FadeOut bool   `json:"fadeOut,omitempty"`
}

func (f Fixture) isMaster(offset int) bool {
	return offset < len(f.Masters) && f.Masters[offset]
}

type Settings struct {
	Layout     Layout     `json:"layout"`
	Connection Connection `json:"connection"`
	Revision   uint64     `json:"revision"`
}

func defaultSettings() Settings {
	return Settings{Revision: 1, Layout: Layout{
		Active: DefaultProfile,
		Profiles: []Profile{{Name: DefaultProfile, Fixtures: []Fixture{{
			Name: "Fixture 1", Start: 1, Labels: make([]string, Faders), Presets: []Preset{},
		}}}},
	}}
}

func validLabel(s string) bool {
	return model.ValidDMXLabel(s)
}

func uniqueName(name string, seen map[string]bool) bool {
	key := strings.ToLower(name)
	if name == "" || !validLabel(name) || seen[key] {
		return false
	}
	seen[key] = true
	return true
}

func validateLayout(layout Layout) error {
	if len(layout.Profiles) == 0 || len(layout.Profiles) > maxProfiles {
		return ErrSettings
	}
	names := map[string]bool{}
	active, hasDefault := false, false
	for _, profile := range layout.Profiles {
		if !uniqueName(profile.Name, names) || profile.Fixtures == nil || len(profile.Fixtures) > maxFixtures {
			return ErrSettings
		}
		if !validGlobalPresets(profile.GlobalPresets) {
			return ErrSettings
		}
		if !profile.validScenesAndOrder() {
			return ErrSettings
		}
		active = active || profile.Name == layout.Active
		hasDefault = hasDefault || profile.Name == DefaultProfile
		fixtureNames := map[string]bool{}
		for _, fixture := range profile.Fixtures {
			if !uniqueName(fixture.Name, fixtureNames) || fixture.Start < 1 || fixture.Start > Channels ||
				len(fixture.Labels) != Faders || len(fixture.Masters) != 0 && len(fixture.Masters) != Faders ||
				fixture.Presets == nil || len(fixture.Presets) > maxPresets {
				return ErrSettings
			}
			for _, label := range fixture.Labels {
				if !validLabel(label) {
					return ErrSettings
				}
			}
			presetNames := map[string]bool{}
			for _, preset := range fixture.Presets {
				if !uniqueName(preset.Name, presetNames) || len(preset.Levels) != Faders {
					return ErrSettings
				}
				for _, level := range preset.Levels {
					if level < 0 || level > 255 {
						return ErrSettings
					}
				}
			}
		}
	}
	if !active || !hasDefault {
		return ErrSettings
	}
	return nil
}

func validGlobalPresets(presets []GlobalPreset) bool {
	if len(presets) > maxPresets {
		return false
	}
	names := map[string]bool{}
	for _, preset := range presets {
		if !uniqueName(preset.Name, names) || len(preset.Levels) == 0 || len(preset.Levels) > Channels || !model.ValidCueColor(preset.Color) {
			return false
		}
		if !validFadeSeconds(preset.FadeInSeconds) || !validFadeSeconds(preset.FadeOutSeconds) {
			return false
		}
		var seen [Channels]bool
		for _, setting := range preset.Levels {
			if setting.Channel < 1 || setting.Channel > Channels || setting.Level < 0 || setting.Level > 255 || seen[setting.Channel-1] {
				return false
			}
			seen[setting.Channel-1] = true
		}
	}
	return true
}

func validFadeSeconds(seconds float64) bool {
	return seconds == 0 || seconds >= 0.1 && seconds <= 10
}

func loadSettings(path string) (Settings, error) {
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return defaultSettings(), nil
	}
	if err != nil {
		return Settings{}, err
	}
	if !info.Mode().IsRegular() || info.Size() > SettingsLimit {
		return Settings{}, ErrSettings
	}
	f, err := os.Open(path)
	if err != nil {
		return Settings{}, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, SettingsLimit+1))
	if err != nil || len(data) > SettingsLimit {
		return Settings{}, ErrSettings
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var s Settings
	var extra any
	if decoder.Decode(&s) != nil || decoder.Decode(&extra) != io.EOF || s.Revision == 0 || validateLayout(s.Layout) != nil {
		return Settings{}, ErrSettings
	}
	if s.Connection != (Connection{}) {
		if _, err := validateConnection(s.Connection.Address, s.Connection.Code); err != nil {
			return Settings{}, ErrSettings
		}
	}
	return s, nil
}

func saveSettings(path string, settings Settings) error {
	data, err := json.Marshal(settings)
	if err != nil || len(data) > SettingsLimit {
		return ErrSave
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".dmx-*.tmp")
	if err != nil {
		return ErrSave
	}
	defer os.Remove(f.Name())
	_, writeErr := f.Write(append(data, '\n'))
	syncErr, closeErr := f.Sync(), f.Close()
	if writeErr != nil || syncErr != nil || closeErr != nil || os.Rename(f.Name(), path) != nil {
		return ErrSave
	}
	return nil
}
