package dmxino

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"smartstage/internal/model"
)

const configurationFormat = "smartstage-dmx"

var ErrConfigurationFile = errors.New("Choose a valid Smart Stage DMX configuration file.")

type ConfigurationFile struct {
	Format  string  `json:"format"`
	Version int     `json:"version"`
	Profile Profile `json:"profile"`
}

func (m *Mixer) ExportConfiguration(revision uint64) (ConfigurationFile, error) {
	settings := m.Settings()
	if revision != 0 && revision != settings.Revision {
		return ConfigurationFile{}, ErrConflict
	}
	return ConfigurationFile{Format: configurationFormat, Version: 1, Profile: settings.Layout.activeProfile()}, nil
}

func DecodeConfiguration(r io.Reader) (ConfigurationFile, error) {
	limited := &io.LimitedReader{R: r, N: SettingsLimit + 1}
	dec := json.NewDecoder(limited)
	dec.DisallowUnknownFields()
	var document ConfigurationFile
	var extra any
	if dec.Decode(&document) != nil || dec.Decode(&extra) != io.EOF || limited.N <= 0 {
		return ConfigurationFile{}, ErrConfigurationFile
	}
	return document, nil
}

func (m *Mixer) ImportConfiguration(revision uint64, document ConfigurationFile) (Settings, error) {
	if document.Format != configurationFormat || document.Version != 1 || document.Profile.Name == "" || !validLabel(document.Profile.Name) {
		return Settings{}, ErrConfigurationFile
	}
	settings := m.Settings()
	if revision != settings.Revision {
		return Settings{}, ErrConflict
	}
	profile := document.Profile
	layout := settings.Layout
	layout.Profiles = append([]Profile(nil), layout.Profiles...)
	taken := map[string]bool{}
	for _, existing := range layout.Profiles {
		taken[strings.ToLower(existing.Name)] = true
	}
	for n := 2; taken[strings.ToLower(profile.Name)]; n++ {
		suffix := fmt.Sprintf(" (%d)", n)
		base := document.Profile.Name
		for len(base)+len(suffix) > model.DMXNameLimit {
			_, size := utf8.DecodeLastRuneInString(base)
			base = base[:len(base)-size]
		}
		profile.Name = strings.TrimSpace(base) + suffix
	}
	layout.Profiles = append(layout.Profiles, profile)
	layout.Active = profile.Name
	return m.SaveLayout(revision, layout)
}
