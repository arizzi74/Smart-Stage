'use strict';

const find = id => document.getElementById(id);
const blank = {kind: 'blank'};
const newStep = () => ({preset: blank, holdSeconds: 1});
const refKey = ref => JSON.stringify([ref.kind, ref.fixture || '', ref.name || '']);

function profileTargets(profile) {
  return [
    ...(profile.globalPresets || []).map(preset => ({kind: 'global', name: preset.name})),
    ...profile.fixtures.flatMap(fixture => fixture.presets.map(preset =>
      ({kind: 'fixture', fixture: fixture.name, name: preset.name}))),
    ...(profile.scenes || []).map(scene => ({kind: 'scene', name: scene.name}))
  ];
}

function targetName(ref, t) {
  if (ref.kind === 'blank') return t('Blank');
  const group = ref.kind === 'fixture' ? ref.fixture : t(ref.kind === 'scene' ? 'Scene' : 'Global');
  return `${group} · ${ref.name}`;
}

function addOption(select, ref, t, localizedText, missing = false) {
  const option = document.createElement('option');
  option.value = refKey(ref);
  localizedText(option, () => missing ? t('Unavailable: {0}', {0: targetName(ref, t)}) : targetName(ref, t));
  option.disabled = missing;
  select.append(option);
}

export function createSceneEditor({t, localizedText, save, remove, play, stop}) {
  const picker = find('dmx-scene-list');
  const form = find('dmx-scene-form');
  const name = find('dmx-scene-name');
  const steps = find('dmx-scene-steps');
  const addStep = find('dmx-scene-add-step');
  const newScene = find('dmx-scene-new');
  const playScene = find('dmx-scene-play');
  const stopScene = find('dmx-scene-stop');
  const deleteScene = find('dmx-scene-delete');
  const message = find('dmx-scene-message');
  let profile, scene, original, disabled = true, live = false;

  function showMessage(key = '') {
    message.hidden = !key;
    localizedText(message, () => key ? t(key) : '');
  }

  function availability() {
    picker.disabled = disabled || !profile?.scenes?.length;
    newScene.disabled = disabled || (profile?.scenes?.length || 0) >= 32;
    playScene.disabled = !live || !original;
    stopScene.disabled = disabled;
    deleteScene.disabled = disabled || !original;
    form.inert = disabled;
    addStep.disabled = disabled || (scene?.steps.length || 0) >= 128;
  }

  function button(key, handler, unavailable = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'quiet';
    control.disabled = unavailable;
    localizedText(control, () => t(key));
    control.addEventListener('click', handler);
    return control;
  }

  function field(key, input) {
    const label = document.createElement('label');
    const text = document.createElement('span');
    localizedText(text, () => t(key));
    label.append(text, input);
    return label;
  }

  function renderSteps() {
    const refs = [blank, ...profileTargets(profile).filter(ref => ref.kind !== 'scene')];
    steps.replaceChildren(...scene.steps.map((step, index) => {
      const row = document.createElement('fieldset');
      row.className = 'dmx-scene-step';
      const legend = document.createElement('legend');
      localizedText(legend, () => t('Step {0}', {0: index + 1}));
      const editors = document.createElement('div');
      editors.className = 'dmx-scene-step-fields';
      const select = document.createElement('select');
      refs.forEach(ref => addOption(select, ref, t, localizedText));
      if (!refs.some(ref => refKey(ref) === refKey(step.preset))) addOption(select, step.preset, t, localizedText, true);
      select.value = refKey(step.preset);
      select.addEventListener('change', () => { step.preset = refs.find(ref => refKey(ref) === select.value) || blank; });
      editors.append(field('Preset', select));
      for (const [key, caption, max] of [
        ['holdSeconds', 'Hold (seconds)', 3600],
        ['fadeInSeconds', 'Entrance fade (seconds)', 10],
        ['fadeOutSeconds', 'Exit fade (seconds)', 10]
      ]) {
        const input = document.createElement('input');
        Object.assign(input, {type: 'number', min: '0', max: String(max), step: 'any', required: true, value: step[key] || 0});
        input.addEventListener('input', () => { step[key] = input.valueAsNumber; });
        editors.append(field(caption, input));
      }
      const tools = document.createElement('div');
      tools.className = 'row dmx-preset-buttons';
      const move = delta => {
        const next = index + delta;
        [scene.steps[index], scene.steps[next]] = [scene.steps[next], scene.steps[index]];
        renderSteps();
        steps.children[next].querySelector('select').focus();
      };
      tools.append(button('↑ Up', () => move(-1), index === 0),
        button('↓ Down', () => move(1), index === scene.steps.length - 1),
        button('Remove', () => {
          scene.steps.splice(index, 1);
          renderSteps();
          steps.children[Math.min(index, scene.steps.length - 1)].querySelector('select').focus();
        }, scene.steps.length === 1));
      row.append(legend, editors, tools);
      return row;
    }));
    availability();
  }

  function choose(saved) {
    original = saved;
    scene = saved ? JSON.parse(JSON.stringify(saved)) : null;
    picker.value = saved?.name || '';
    form.hidden = !scene;
    name.value = saved?.name || '';
    name.readOnly = Boolean(saved);
    name.setCustomValidity('');
    showMessage();
    if (scene) renderSteps();
    availability();
  }

  picker.addEventListener('change', () => choose(profile.scenes.find(item => item.name === picker.value)));
  name.addEventListener('input', () => name.setCustomValidity(''));
  newScene.addEventListener('click', () => {
    choose(null);
    scene = {name: '', steps: [newStep()]};
    form.hidden = false;
    renderSteps();
    name.focus();
  });
  addStep.addEventListener('click', () => {
    scene.steps.push(newStep());
    renderSteps();
    steps.lastElementChild.querySelector('select').focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (disabled || !scene) return;
    const title = name.value.trim();
    const duplicate = !original && profile.scenes?.some(item => item.name.toLowerCase() === title.toLowerCase());
    if (!title || duplicate) {
      name.setCustomValidity(t('Choose a unique scene name.'));
      name.reportValidity();
      return;
    }
    const availableRefs = new Set([refKey(blank), ...profileTargets(profile).filter(ref => ref.kind !== 'scene').map(refKey)]);
    if (scene.steps.some(step => !availableRefs.has(refKey(step.preset)))) {
      showMessage('Replace unavailable presets before saving the scene.');
      return;
    }
    const next = {...scene, name: title};
    if (await save(next, original?.name)) {
      choose(profile.scenes.find(item => item.name === title));
      showMessage('Scene saved.');
    }
  });
  playScene.addEventListener('click', async () => {
    if (original && await play(profile.name, original.name)) showMessage('Playing DMX scene.');
  });
  stopScene.addEventListener('click', async () => {
    if (await stop()) showMessage('DMX scene stopped.');
  });
  deleteScene.addEventListener('click', () => { if (original) remove(deleteScene, original.name); });

  return {
    update(next) {
      if (profile === next) return;
      const selected = profile?.name === next?.name ? original?.name : '';
      profile = next;
      const scenes = profile?.scenes || [];
      const empty = new Option('', '');
      localizedText(empty, () => t('Select a scene'));
      picker.replaceChildren(empty, ...scenes.map(item => new Option(item.name, item.name)));
      choose(scenes.find(item => item.name === selected));
    },
    setAvailable(next, liveOutput) {
      disabled = !next;
      live = liveOutput;
      availability();
    }
  };
}

export function createDMXRemoteOrder({api, t, localizedText, localizedAttribute, errorText}) {
  const dialog = find('dmx-order');
  const list = find('dmx-order-list');
  const save = find('dmx-order-save');
  const error = find('dmx-order-error');
  let settings, profile, refs, hidden, busy = false;
  let dragged, dropRow;
  const showError = cause => {
    error.hidden = !cause;
    localizedText(error, () => cause ? errorText(cause) : '');
  };

  function clearDrop() {
    dropRow?.classList.remove('drop-before', 'drop-after');
    dropRow = undefined;
  }

  function finishDrag() {
    clearDrop();
    dragged?.row.classList.remove('is-dragging');
    dragged = undefined;
  }

  function afterRow(row, event) {
    const bounds = row.getBoundingClientRect();
    return event.clientY > bounds.top + bounds.height / 2;
  }

  function render() {
    finishDrag();
    find('dmx-order-empty').hidden = busy || !refs || refs.length > 0;
    list.replaceChildren(...(refs || []).map((ref, index) => {
      const row = document.createElement('li');
      const grip = document.createElement('span');
      grip.className = 'dmx-order-grip';
      grip.textContent = '⠿';
      grip.draggable = !busy;
      grip.setAttribute('aria-hidden', 'true');
      localizedAttribute(grip, 'title', () => t('Drag to reorder'));
      grip.addEventListener('dragstart', event => {
        if (busy || !event.dataTransfer) {
          event.preventDefault();
          return;
        }
        dragged = {row, index};
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', 'dmx-order');
        event.dataTransfer.setDragImage(row, 12, row.offsetHeight / 2);
        row.classList.add('is-dragging');
      });
      grip.addEventListener('dragend', finishDrag);
      row.addEventListener('dragover', event => {
        if (!dragged || busy) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        clearDrop();
        dropRow = row;
        row.classList.add(afterRow(row, event) ? 'drop-after' : 'drop-before');
      });
      row.addEventListener('drop', event => {
        if (!dragged || busy) return;
        event.preventDefault();
        const start = dragged.index;
        let end = index + Number(afterRow(row, event));
        if (start < end) end--;
        finishDrag();
        if (end === start) return;
        const [moved] = refs.splice(start, 1);
        refs.splice(end, 0, moved);
        render();
      });
      const label = document.createElement('span');
      label.className = 'dmx-order-name';
      localizedText(label, () => targetName(ref, t));
      const hideLabel = document.createElement('label');
      hideLabel.className = 'check dmx-order-hide';
      const hide = document.createElement('input');
      hide.type = 'checkbox';
      hide.checked = hidden.has(refKey(ref));
      hide.disabled = busy;
      row.classList.toggle('is-hidden', hide.checked);
      hide.addEventListener('input', () => {
        if (hide.checked) hidden.add(refKey(ref));
        else hidden.delete(refKey(ref));
        row.classList.toggle('is-hidden', hide.checked);
      });
      const hideText = document.createElement('span');
      localizedAttribute(hide, 'aria-label', () => t('Hide {0} on remote', {0: targetName(ref, t)}));
      localizedText(hideText, () => t('Hide'));
      hideLabel.append(hide, hideText);
      row.append(grip, label, hideLabel);
      const movement = document.createElement('div');
      movement.className = 'dmx-order-arrows';
      const arrows = [[-1, '↑ Up', 'Move {0} up'], [1, '↓ Down', 'Move {0} down']];
      for (const [offset, caption, accessibleName] of arrows) {
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'quiet';
        localizedAttribute(control, 'aria-label', () => t(accessibleName, {0: targetName(ref, t)}));
        localizedText(control, () => t(caption));
        const next = index + offset;
        control.disabled = busy || next < 0 || next >= refs.length;
        control.addEventListener('click', () => {
          [refs[index], refs[next]] = [refs[next], refs[index]];
          render();
          const buttons = [...list.children[next].querySelectorAll('button')];
          (buttons[offset === -1 ? 0 : 1].disabled ? buttons.find(button => !button.disabled) : buttons[offset === -1 ? 0 : 1])?.focus();
        });
        movement.append(control);
      }
      row.append(movement);
      return row;
    }));
    save.disabled = busy || !refs?.length;
  }
  find('dmx-order-close').addEventListener('click', () => dialog.close());
  save.addEventListener('click', async () => {
    if (busy || !profile) return;
    busy = true;
    showError();
    render();
    try {
      profile.remoteOrder = refs;
      profile.remoteHidden = refs.filter(ref => hidden.has(refKey(ref)));
      await api('PUT', '/api/dmx/settings', {revision: settings.revision, layout: settings.layout});
      dialog.close();
    } catch (cause) {
      showError(cause);
    } finally {
      busy = false;
      render();
    }
  });
  return async function open() {
    if (dialog.open || busy) return;
    busy = true;
    settings = profile = refs = undefined;
    hidden = new Set();
    showError();
    render();
    dialog.showModal();
    try {
      settings = await api('GET', '/api/dmx/settings');
      profile = settings.layout.profiles.find(item => item.name === settings.layout.active);
      hidden = new Set((profile.remoteHidden || []).map(refKey));
      const targets = profileTargets(profile);
      const ordered = new Map(targets.map(ref => [refKey(ref), ref]));
      refs = [];
      for (const ref of profile.remoteOrder || []) {
        const item = ordered.get(refKey(ref));
        if (item) refs.push(item);
        ordered.delete(refKey(ref));
      }
      refs.push(...ordered.values());
    } catch (cause) {
      showError(cause);
    } finally {
      busy = false;
      render();
    }
  };
}
