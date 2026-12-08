package model

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math"
	"smartstage/internal/playback"
	"strings"
	"unicode/utf8"
)

const SchemaVersion = 1
const MaxCues = 500
const MaxSections = 50
const DefaultSectionID = "main"

type Section struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Collapsed bool   `json:"collapsed"`
}

func DefaultSections() []Section { return []Section{{ID: DefaultSectionID, Title: "Main"}} }

func ValidateSections(sections []Section) error {
	if len(sections) == 0 || len(sections) > MaxSections {
		return errors.New("A show must contain between 1 and 50 sections")
	}
	ids, titles := map[string]bool{}, map[string]bool{}
	for _, section := range sections {
		if len(section.ID) == 0 || len(section.ID) > 128 {
			return errors.New("Section IDs must contain 1–128 letters, digits, underscores or hyphens")
		}
		for _, c := range section.ID {
			if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-') {
				return errors.New("Section IDs must contain 1–128 letters, digits, underscores or hyphens")
			}
		}
		if ids[section.ID] {
			return errors.New("Section IDs must be unique")
		}
		title := strings.ToLower(strings.TrimSpace(section.Title))
		if title == "" || len(section.Title) > 128 || !utf8.ValidString(section.Title) || strings.ContainsAny(section.Title, "\x00\r\n") {
			return errors.New("Section titles must contain 1–128 UTF-8 bytes without line breaks")
		}
		if titles[title] {
			return errors.New("Section titles must be unique")
		}
		ids[section.ID], titles[title] = true, true
	}
	return nil
}

type Validation struct {
	Status   string         `json:"status"`
	Reason   string         `json:"reason,omitempty"`
	Media    playback.Media `json:"media"`
	Size     int64          `json:"size"`
	Modified int64          `json:"modified"`
}

type Cue struct {
	ID         string     `json:"id"`
	SectionID  string     `json:"sectionId"`
	Label      string     `json:"label"`
	Path       string     `json:"path"`
	Color      string     `json:"color,omitempty"`
	Hidden     bool       `json:"hidden,omitempty"`
	Background bool       `json:"background,omitempty"`
	KeepVideo  bool       `json:"keepVideo,omitempty"`
	MixAudio   bool       `json:"mixAudio,omitempty"`
	DMX        DMXAction  `json:"dmx,omitzero"`
	Volume     *float64   `json:"volume,omitempty"`
	Cache      Validation `json:"cache"`
}

const DefaultTrackVolume = 0.5
const DefaultMasterVolume = 0.75

func ValidVolume(volume float64) bool {
	return !math.IsNaN(volume) && !math.IsInf(volume, 0) && volume >= 0 && volume <= 1
}

func (c Cue) PlaybackVolume() float64 {
	if c.Volume == nil {
		return DefaultTrackVolume
	}
	return *c.Volume
}

// ValidCueColor accepts the default appearance or a plain RGB color. Keeping
// this value narrower than CSS prevents saved shows from supplying style text.
func ValidCueColor(color string) bool {
	if color == "" {
		return true
	}
	if len(color) != 7 || color[0] != '#' {
		return false
	}
	for _, c := range color[1:] {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F') {
			return false
		}
	}
	return true
}

type Outputs struct {
	AudioID      string `json:"audioId"`
	DisplayID    string `json:"displayId"`
	AllowPrimary bool   `json:"allowPrimary"`
}

type StageSettings struct {
	BackgroundCueID   string    `json:"backgroundCueId"`
	BackgroundAudio   bool      `json:"backgroundAudio"`
	BackgroundDMX     DMXAction `json:"backgroundDmx,omitzero"`
	AudioFadeEnabled  bool      `json:"audioFadeEnabled"`
	AudioFadeSeconds  float64   `json:"audioFadeSeconds"`
	VisualFadeEnabled bool      `json:"visualFadeEnabled"`
	VisualFadeSeconds float64   `json:"visualFadeSeconds"`
	FadeOutSeconds    float64   `json:"fadeOutSeconds,omitempty"`
	FadeOutVideo      bool      `json:"fadeOutVideo,omitempty"`
	ToggleAudio       bool      `json:"toggleAudio"` // Legacy stored preference; foreground buttons always pause/resume.
}

// stageField distinguishes an explicit false/zero from an absent field. Null
// must not turn malformed saved settings into valid migration defaults.
type stageField[T any] struct {
	value   T
	present bool
}

func (f *stageField[T]) UnmarshalJSON(data []byte) error {
	if bytes.Equal(bytes.TrimSpace(data), []byte("null")) {
		return errors.New("stage settings fields cannot be null")
	}
	if err := json.Unmarshal(data, &f.value); err != nil {
		return err
	}
	f.present = true
	return nil
}

func (f stageField[T]) or(fallback T) T {
	if f.present {
		return f.value
	}
	return fallback
}

// UnmarshalJSON accepts the original shared fade fields as a migration input.
// Each explicit canonical field wins independently, including false. Omitted
// fields retain the receiver's defaults: config loading supplies defaults,
// while incomplete API/playlist settings still fail Valid.
func (s *StageSettings) UnmarshalJSON(data []byte) error {
	if data = bytes.TrimSpace(data); len(data) == 0 || data[0] != '{' {
		return errors.New("stage settings must be an object")
	}
	var wire struct {
		BackgroundCueID   stageField[string]    `json:"backgroundCueId"`
		BackgroundAudio   stageField[bool]      `json:"backgroundAudio"`
		BackgroundDMX     stageField[DMXAction] `json:"backgroundDmx"`
		AudioFadeEnabled  stageField[bool]      `json:"audioFadeEnabled"`
		AudioFadeSeconds  stageField[float64]   `json:"audioFadeSeconds"`
		VisualFadeEnabled stageField[bool]      `json:"visualFadeEnabled"`
		VisualFadeSeconds stageField[float64]   `json:"visualFadeSeconds"`
		FadeOutSeconds    stageField[float64]   `json:"fadeOutSeconds"`
		FadeOutVideo      stageField[bool]      `json:"fadeOutVideo"`
		ToggleAudio       stageField[bool]      `json:"toggleAudio"`
		FadeEnabled       stageField[bool]      `json:"fadeEnabled"`
		FadeSeconds       stageField[float64]   `json:"fadeSeconds"`
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&wire); err != nil {
		return err
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		return errors.New("trailing stage settings data")
	}
	if wire.FadeSeconds.present && !validFadeSeconds(wire.FadeSeconds.value) {
		return errors.New("legacy fade duration must be between 0.1 and 30 seconds")
	}
	if wire.FadeOutSeconds.present && !validFadeSeconds(wire.FadeOutSeconds.value) {
		return errors.New("Fade duration must be between 0.1 and 30 seconds")
	}
	*s = StageSettings{
		BackgroundCueID: wire.BackgroundCueID.or(s.BackgroundCueID), BackgroundAudio: wire.BackgroundAudio.or(s.BackgroundAudio),
		BackgroundDMX:     wire.BackgroundDMX.or(s.BackgroundDMX),
		AudioFadeEnabled:  wire.AudioFadeEnabled.or(wire.FadeEnabled.or(s.AudioFadeEnabled)),
		AudioFadeSeconds:  wire.AudioFadeSeconds.or(wire.FadeSeconds.or(s.AudioFadeSeconds)),
		VisualFadeEnabled: wire.VisualFadeEnabled.or(wire.FadeEnabled.or(s.VisualFadeEnabled)),
		VisualFadeSeconds: wire.VisualFadeSeconds.or(wire.FadeSeconds.or(s.VisualFadeSeconds)),
		FadeOutSeconds:    wire.FadeOutSeconds.or(s.FadeOutSeconds),
		FadeOutVideo:      wire.FadeOutVideo.or(s.FadeOutVideo),
		ToggleAudio:       wire.ToggleAudio.or(s.ToggleAudio),
	}
	return nil
}

func validFadeSeconds(seconds float64) bool {
	return !math.IsNaN(seconds) && !math.IsInf(seconds, 0) && seconds >= 0.1 && seconds <= 30
}

func (s StageSettings) Valid() bool {
	return len(s.BackgroundCueID) <= 128 && s.BackgroundDMX.Valid() && validFadeSeconds(s.AudioFadeSeconds) && validFadeSeconds(s.VisualFadeSeconds) &&
		(s.FadeOutSeconds == 0 || validFadeSeconds(s.FadeOutSeconds))
}

func (s StageSettings) FadeButtonSeconds() float64 {
	if s.FadeOutSeconds == 0 {
		return 1
	}
	return s.FadeOutSeconds
}

type Config struct {
	Schema           int           `json:"schema"`
	PlaylistRevision uint64        `json:"playlistRevision"`
	Outputs          Outputs       `json:"outputs"`
	Stage            StageSettings `json:"stage"`
	Cues             []Cue         `json:"cues"`
	Sections         []Section     `json:"sections"`
	ShowDMXSection   bool          `json:"showDMXSection,omitempty"`
}

func DefaultConfig() Config {
	return Config{Schema: SchemaVersion, PlaylistRevision: 1, Outputs: Outputs{AudioID: "default"}, Stage: StageSettings{AudioFadeSeconds: 1, VisualFadeSeconds: 1}, Cues: []Cue{}, Sections: DefaultSections()}
}

func (c Config) Clone() Config {
	if c.Sections != nil {
		c.Sections = append([]Section{}, c.Sections...)
	}
	c.Cues = append([]Cue{}, c.Cues...)
	for i := range c.Cues {
		if c.Cues[i].Volume != nil {
			volume := *c.Cues[i].Volume
			c.Cues[i].Volume = &volume
		}
	}
	return c
}

// NormalizeSections migrates pre-section shows without changing explicit
// section metadata. Empty arrays remain invalid; omitted metadata gains Main.
func (c *Config) NormalizeSections() {
	if c.Sections == nil {
		c.Sections = DefaultSections()
	}
	if len(c.Sections) == 0 {
		return
	}
	for i := range c.Cues {
		if c.Cues[i].SectionID == "" {
			c.Cues[i].SectionID = c.Sections[0].ID
		}
	}
}

func (c Config) ValidateSectionReferences() error {
	if err := ValidateSections(c.Sections); err != nil {
		return err
	}
	ids := make(map[string]bool, len(c.Sections))
	for _, section := range c.Sections {
		ids[section.ID] = true
	}
	for _, cue := range c.Cues {
		if !ids[cue.SectionID] {
			return errors.New("Each cue must refer to a section in the playlist")
		}
	}
	return nil
}
