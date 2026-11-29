package dmxino

import (
	"context"

	"smartstage/internal/model"
)

func (m *Mixer) CuePresets() (uint64, []model.DMXPreset) {
	settings := m.Settings()
	profile := settings.Layout.activeProfile()
	presets := make([]model.DMXPreset, 0, len(profile.GlobalPresets))
	for _, preset := range profile.GlobalPresets {
		presets = append(presets, model.DMXPreset{
			DMXAction: model.DMXAction{Kind: "global", Profile: profile.Name, Preset: preset.Name},
			Color:     preset.Color,
		})
	}
	for _, fixture := range profile.Fixtures {
		for _, preset := range fixture.Presets {
			presets = append(presets, model.DMXPreset{
				DMXAction: model.DMXAction{Kind: "fixture", Profile: profile.Name, Fixture: fixture.Name, Preset: preset.Name},
			})
		}
	}
	for _, scene := range profile.Scenes {
		presets = append(presets, model.DMXPreset{
			DMXAction: model.DMXAction{Kind: "scene", Profile: profile.Name, Preset: scene.Name},
		})
	}
	positions := make(map[PresetRef]int, len(profile.RemoteOrder))
	for i, ref := range profile.RemoteOrder {
		positions[ref] = i + 1
	}
	hidden := make(map[PresetRef]bool, len(profile.RemoteHidden))
	for _, ref := range profile.RemoteHidden {
		hidden[ref] = true
	}
	for i := range presets {
		preset := &presets[i]
		ref := PresetRef{Kind: preset.Kind, Fixture: preset.Fixture, Name: preset.Preset}
		preset.RemotePosition, preset.RemoteHidden = positions[ref], hidden[ref]
	}
	return settings.Revision, presets
}

func (m *Mixer) ApplyCueDMX(ctx context.Context, action model.DMXAction) error {
	if action.Kind == "black" {
		_, err := m.Black(ctx)
		return err
	}
	settings := m.Settings()
	if settings.Layout.Active != action.Profile {
		return ErrPreset
	}
	session := m.Controller.Snapshot().Session
	if session == 0 {
		return ErrSession
	}
	switch action.Kind {
	case "global":
		_, err := m.RecallGlobalPreset(ctx, session, settings.Revision, action.Preset)
		return err
	case "fixture":
		_, err := m.Recall(ctx, session, settings.Revision, action.Fixture, action.Preset)
		return err
	case "scene":
		return m.runScene(ctx, settings.Layout.activeProfile(), action.Preset, session)
	default:
		return ErrPreset
	}
}
