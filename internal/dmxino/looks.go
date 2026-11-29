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
	return m.Controller.blackout(ctx, m.Settings().Layout.activeProfile().blackoutPreserve())
}

func (p Profile) blackoutPreserve() [Channels]bool {
	var preserve, clearChannel [Channels]bool
	for _, fixture := range p.Fixtures {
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
	return preserve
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

func (p Profile) masterMask() [Channels]bool {
	var mask [Channels]bool
	for _, fixture := range p.Fixtures {
		for offset := range fixture.channelCount() {
			if fixture.isMaster(offset) {
				mask[fixture.Start+offset-1] = true
			}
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
		profile.GlobalPresets = slices.Clone(profile.GlobalPresets)
		index := slices.IndexFunc(profile.GlobalPresets, func(p GlobalPreset) bool { return strings.EqualFold(p.Name, name) })
		preset := GlobalPreset{Name: name}
		if index != -1 {
			preset = profile.GlobalPresets[index]
			preset.Levels = nil
		}
		for index, patched := range profile.channelMask() {
			if patched {
				preset.Levels = append(preset.Levels, ChannelLevel{Channel: index + 1, Level: int(state.Levels[index])})
			}
		}
		if index == -1 {
			profile.GlobalPresets = append(profile.GlobalPresets, preset)
		} else {
			profile.GlobalPresets[index] = preset
		}
		layout.Profiles[i] = profile
		break
	}
	return m.SaveLayout(revision, layout)
}

func (m *Mixer) RecallGlobalPreset(ctx context.Context, session, revision uint64, name string) (Snapshot, error) {
	epoch := m.fadeEpoch.Load()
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
	preset := profile.GlobalPresets[index]
	var masters [Channels]bool
	if preset.FadeIn || preset.FadeOut {
		masters = profile.masterMask()
	}
	var targets []ChannelLevel
	state, err := m.Controller.changeLevels(ctx, session, true, func(universe *[Channels]byte) {
		for _, level := range preset.Levels {
			channel := level.Channel - 1
			if !patched[channel] {
				continue
			}
			if masters[channel] {
				targets = append(targets, level)
			} else {
				universe[channel] = byte(level.Level)
			}
		}
	})
	if err != nil || len(targets) == 0 {
		return state, err
	}
	return m.transitionMasters(ctx, ctx, session, state, targets,
		fadeDuration(preset.FadeIn, preset.FadeInSeconds), fadeDuration(preset.FadeOut, preset.FadeOutSeconds), epoch)
}
