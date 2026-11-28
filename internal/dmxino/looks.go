package dmxino

import (
	"context"
	"slices"
	"strings"
)

// Black leaves non-master settings in place for fixtures with a master.
// Clearing a channel wins when overlapping fixture patches disagree.
func (m *Mixer) Black(ctx context.Context) (Snapshot, error) {
	if !m.blackPending.CompareAndSwap(false, true) {
		return Snapshot{}, ErrFadeBusy
	}
	defer m.blackPending.Store(false)
	m.output.Lock()
	defer m.output.Unlock()
	var preserve, clearChannel [Channels]bool
	for _, fixture := range m.Settings().Layout.activeProfile().Fixtures {
		count := fixture.channelCount()
		hasMaster := slices.Contains(fixture.Masters[:min(count, len(fixture.Masters))], true)
		for i := range count {
			channel := fixture.Start + i - 1
			if hasMaster && !fixture.isMaster(i) {
				preserve[channel] = true
			} else {
				clearChannel[channel] = true
			}
		}
	}
	for i := range preserve {
		preserve[i] = preserve[i] && !clearChannel[i]
	}
	return m.Controller.blackout(ctx, preserve)
}

func (f Fixture) channelCount() int {
	return min(Faders, Channels-f.Start+1)
}

func (p Profile) channelMask() [Channels]bool {
	var mask [Channels]bool
	for _, fixture := range p.Fixtures {
		for offset := range fixture.channelCount() {
			mask[fixture.Start+offset-1] = true
		}
	}
	return mask
}

func (m *Mixer) SaveGlobalPreset(ctx context.Context, session, revision uint64, name string) (Settings, error) {
	name = strings.TrimSpace(name)
	if name == "" || !validLabel(name) {
		return Settings{}, ErrSettings
	}
	settings := m.Settings()
	if revision != settings.Revision {
		return Settings{}, ErrConflict
	}
	if !m.beginOutput() {
		return Settings{}, ErrFadeBusy
	}
	defer m.output.Unlock()
	state, err := m.Controller.changeLevels(ctx, session, true, nil)
	if err != nil {
		return Settings{}, err
	}
	layout := settings.Layout
	layout.Profiles = slices.Clone(layout.Profiles)
	for i, profile := range layout.Profiles {
		if profile.Name != layout.Active {
			continue
		}
		preset := GlobalPreset{Name: name}
		for index, patched := range profile.channelMask() {
			if patched {
				preset.Levels = append(preset.Levels, ChannelLevel{Channel: index + 1, Level: int(state.Levels[index])})
			}
		}
		profile.GlobalPresets = slices.Clone(profile.GlobalPresets)
		index := slices.IndexFunc(profile.GlobalPresets, func(p GlobalPreset) bool { return strings.EqualFold(p.Name, name) })
		if index == -1 {
			profile.GlobalPresets = append(profile.GlobalPresets, preset)
		} else {
			preset.Name = profile.GlobalPresets[index].Name
			preset.Color = profile.GlobalPresets[index].Color
			profile.GlobalPresets[index] = preset
		}
		layout.Profiles[i] = profile
		break
	}
	return m.SaveLayout(revision, layout)
}

func (m *Mixer) RecallGlobalPreset(ctx context.Context, session, revision uint64, name string) (Snapshot, error) {
	settings := m.Settings()
	if revision != settings.Revision {
		return Snapshot{}, ErrConflict
	}
	profile := settings.Layout.activeProfile()
	index := slices.IndexFunc(profile.GlobalPresets, func(p GlobalPreset) bool { return p.Name == name })
	if index == -1 {
		return Snapshot{}, ErrPreset
	}
	if !m.beginOutput() {
		return Snapshot{}, ErrFadeBusy
	}
	defer m.output.Unlock()
	patched := profile.channelMask()
	return m.Controller.changeLevels(ctx, session, true, func(universe *[Channels]byte) {
		for _, level := range profile.GlobalPresets[index].Levels {
			if patched[level.Channel-1] {
				universe[level.Channel-1] = byte(level.Level)
			}
		}
	})
}
