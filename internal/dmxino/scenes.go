package dmxino

import (
	"context"
	"slices"
	"time"

	"smartstage/internal/model"
)

const maxScenes = 32
const maxSceneSteps = 128
const maxStepHoldSeconds = 3600

// PresetRef is scoped to its containing profile so copying or importing a
// configuration keeps its scene steps and remote order intact.
type PresetRef struct {
	Kind    string `json:"kind"`
	Fixture string `json:"fixture,omitempty"`
	Name    string `json:"name,omitempty"`
}

func (r PresetRef) action(profile string) model.DMXAction {
	return model.DMXAction{Kind: r.Kind, Profile: profile, Fixture: r.Fixture, Preset: r.Name}
}

type Scene struct {
	Name  string      `json:"name"`
	Steps []SceneStep `json:"steps"`
}

type SceneStep struct {
	Preset         PresetRef `json:"preset"`
	HoldSeconds    float64   `json:"holdSeconds"`
	FadeInSeconds  float64   `json:"fadeInSeconds,omitempty"`
	FadeOutSeconds float64   `json:"fadeOutSeconds,omitempty"`
}

func (p Profile) validScenesAndOrder() bool {
	if len(p.Scenes) > maxScenes || !p.validRemoteRefs(p.RemoteOrder) || !p.validRemoteRefs(p.RemoteHidden) {
		return false
	}
	names := map[string]bool{}
	for _, scene := range p.Scenes {
		if !uniqueName(scene.Name, names) || len(scene.Steps) == 0 || len(scene.Steps) > maxSceneSteps {
			return false
		}
		for _, step := range scene.Steps {
			ref := step.Preset
			if ref != (PresetRef{Kind: "blank"}) &&
				(!(ref.Kind == "global" || ref.Kind == "fixture") || !ref.action(p.Name).Valid()) {
				return false
			}
			if !(step.HoldSeconds >= 0 && step.HoldSeconds <= maxStepHoldSeconds) ||
				!validFadeSeconds(step.FadeInSeconds) || !validFadeSeconds(step.FadeOutSeconds) {
				return false
			}
		}
	}
	return true
}

func (p Profile) validRemoteRefs(refs []PresetRef) bool {
	if len(refs) > maxScenes+maxPresets*(maxFixtures+1) {
		return false
	}
	seen := map[PresetRef]bool{}
	for _, ref := range refs {
		if !(ref.Kind == "global" || ref.Kind == "fixture" || ref.Kind == "scene") || !ref.action(p.Name).Valid() || seen[ref] {
			return false
		}
		seen[ref] = true
	}
	return true
}

type sceneLook struct {
	step    SceneStep
	levels  []ChannelLevel
	masters [Channels]bool
}

func (p Profile) sceneLook(step SceneStep) (sceneLook, error) {
	look := sceneLook{step: step}
	ref := step.Preset
	switch ref.Kind {
	case "blank":
		look.masters = p.masterMask()
		for channel, preserve := range p.blackoutPreserve() {
			if !preserve {
				look.levels = append(look.levels, ChannelLevel{Channel: channel + 1})
			}
		}
		return look, nil
	case "global":
		index := slices.IndexFunc(p.GlobalPresets, func(preset GlobalPreset) bool { return preset.Name == ref.Name })
		if index >= 0 {
			look.masters = p.masterMask()
			patched := p.channelMask()
			for _, level := range p.GlobalPresets[index].Levels {
				if patched[level.Channel-1] {
					look.levels = append(look.levels, level)
				}
			}
			return look, nil
		}
	case "fixture":
		for _, fixture := range p.Fixtures {
			if fixture.Name != ref.Fixture {
				continue
			}
			for _, preset := range fixture.Presets {
				if preset.Name != ref.Name {
					continue
				}
				for offset := range fixture.channelCount() {
					channel := fixture.Start + offset
					look.levels = append(look.levels, ChannelLevel{Channel: channel, Level: preset.Levels[offset]})
					look.masters[channel-1] = fixture.isMaster(offset)
				}
				return look, nil
			}
		}
	}
	return sceneLook{}, ErrPreset
}

func (m *Mixer) runScene(ctx context.Context, profile Profile, name string, session uint64) error {
	epoch := m.fadeEpoch.Load()
	index := slices.IndexFunc(profile.Scenes, func(scene Scene) bool { return scene.Name == name })
	if index < 0 {
		return ErrPreset
	}
	// Resolve every step before touching the controller. A deleted preset
	// must not let the first part of a stale scene run.
	looks := make([]sceneLook, 0, len(profile.Scenes[index].Steps))
	for _, step := range profile.Scenes[index].Steps {
		look, err := profile.sceneLook(step)
		if err != nil {
			return err
		}
		looks = append(looks, look)
	}
	if !m.beginOutput() {
		return ErrFadeBusy
	}
	defer m.output.Unlock()
	for _, look := range looks {
		if err := m.sceneStep(ctx, session, look, epoch); err != nil {
			return err
		}
	}
	return nil
}

func (m *Mixer) sceneInterrupted(ctx context.Context, epoch uint64) error {
	if m.blackPending.Load() || m.fadeEpoch.Load() != epoch {
		return ErrBlackInterrupted
	}
	return ctx.Err()
}

func (m *Mixer) sceneStep(ctx context.Context, session uint64, look sceneLook, epoch uint64) error {
	if err := m.sceneInterrupted(ctx, epoch); err != nil {
		return err
	}
	entrance := time.Duration(look.step.FadeInSeconds * float64(time.Second))
	exit := time.Duration(look.step.FadeOutSeconds * float64(time.Second))
	var masters []ChannelLevel
	// Finish in-flight protocol frames with the live controller context so
	// replacing a scene cannot tear down the paired session.
	state, err := m.Controller.changeLevels(m.ctx, session, true, func(universe *[Channels]byte) {
		for _, level := range look.levels {
			isMaster := look.masters[level.Channel-1]
			if isMaster {
				masters = append(masters, level)
			}
			if !isMaster || entrance == 0 {
				universe[level.Channel-1] = byte(level.Level)
			}
		}
	})
	if err != nil {
		return err
	}
	if entrance > 0 && len(masters) > 0 {
		state, err = m.transitionMasters(ctx, m.ctx, session, state, masters, entrance, entrance, epoch)
		if err != nil {
			return err
		}
	}
	if err = m.holdScene(ctx, time.Duration(look.step.HoldSeconds*float64(time.Second)), epoch); err != nil {
		return err
	}
	if exit > 0 && len(masters) > 0 {
		for i := range masters {
			masters[i].Level = 0
		}
		_, err = m.transitionMasters(ctx, m.ctx, session, state, masters, exit, exit, epoch)
	}
	return err
}

func (m *Mixer) holdScene(ctx context.Context, duration time.Duration, epoch uint64) error {
	if duration == 0 {
		return m.sceneInterrupted(ctx, epoch)
	}
	timer := time.NewTimer(duration)
	defer timer.Stop()
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-m.ctx.Done():
			return m.ctx.Err()
		case <-timer.C:
			return m.sceneInterrupted(ctx, epoch)
		case <-ticker.C:
			if err := m.sceneInterrupted(ctx, epoch); err != nil {
				return err
			}
		}
	}
}
