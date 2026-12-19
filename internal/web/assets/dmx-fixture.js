import {createSceneEditor} from './dmx-scenes.js';

const channelCount = 512;
const faderCount = 8;
const defaultConfiguration = 'default';

export function createDMXFixture({api, t, localizedText, errorText, nativeFiles}) {
  const find = id => document.getElementById(id);
  const dialog = find('dmx-fixture');
  const close = find('dmx-close');
  const black = find('dmx-black');
  const form = find('dmx-connect-form');
  const controllerSection = find('dmx-connection');
  const address = find('dmx-address');
  const code = find('dmx-code');
  const connect = find('dmx-connect');
  const start = find('dmx-start-channel');
  const disconnect = find('dmx-disconnect');
  const profile = find('dmx-profile');
  const fixtureList = find('dmx-fixture-list');
  const preset = find('dmx-preset');
  const presetName = find('dmx-new-preset');
  const presetFadeIn = find('dmx-preset-fade-in');
  const presetFadeOut = find('dmx-preset-fade-out');
  const recall = find('dmx-recall');
  const saveSelectedPreset = find('dmx-save-selected-preset');
  const presetSaveMessage = find('dmx-preset-save-message');
  const fadeIn = find('dmx-fade-in');
  const fadeOut = find('dmx-fade-out');
  const fadeSeconds = find('dmx-fade-seconds');
  const globalPreset = find('dmx-global-preset');
  const globalName = find('dmx-global-name');
  const globalRecall = find('dmx-global-recall');
  const saveSelectedGlobal = find('dmx-save-selected-global');
  const globalSaveMessage = find('dmx-global-save-message');
  const globalColor = find('dmx-global-color');
  const resetGlobalColor = find('dmx-global-color-reset');
  const globalFadeForm = find('dmx-global-fade-form');
  const globalFadeIn = find('dmx-global-fade-in');
  const globalFadeOut = find('dmx-global-fade-out');
  const globalFadeInSeconds = find('dmx-global-fade-in-seconds');
  const globalFadeOutSeconds = find('dmx-global-fade-out-seconds');
  const fileInput = find('dmx-file-input');
  const fileMessage = find('dmx-file-message');
  const edit = find('dmx-edit');
  const fixtureName = find('dmx-fixture-name');
  const status = find('dmx-status');
  const error = find('dmx-error');
  const deleteProfile = find('dmx-delete-profile');
  const deleteGlobalPreset = find('dmx-delete-global-preset');
  const deleteFixture = find('dmx-delete-fixture');
  const deletePreset = find('dmx-delete-preset');
  const deletionPrompt = find('dmx-delete-confirmation');
  const cancelDeletion = find('dmx-delete-cancel');
  const confirmDeletion = find('dmx-delete-confirm');
  const sceneEditor = createSceneEditor({
    t, localizedText,
    save(scene, previous) {
      return editLayout((_next, current) => {
        const scenes = current.scenes ??= [];
        const index = scenes.findIndex(item => item.name === previous);
        if (index < 0) scenes.push(scene);
        else scenes[index] = scene;
      });
    },
    remove(button, name) {
      requestDeletion(button, {
        name,
        title: 'Delete scene “{0}”?',
        description: 'The saved scene steps will be removed.',
        change(_, current) { current.scenes = current.scenes.filter(item => item.name !== name); },
        nextFixture: selected,
        nextPreset: preset.value,
        after: find('dmx-scene-new')
      });
    },
    play(profile, name) {
      return perform('recall', () => api('POST', '/api/dmx/scene', {operation: 'play', profile, name}));
    },
    stop() {
      return perform('recall', () => api('POST', '/api/dmx/scene', {operation: 'stop'}));
    }
  });
  const pending = new Map();
  let state = {}, layout, revision;
  let selected = '';
  let available = true;
  let opening = false, polling = false, action = '', sending = false;
  let blackPending = false;
  let timer, poll;
  let activeProfile, activeFixture;
  let deletion;

  const faders = Array.from({length: faderCount}, (_, i) => {
    const card = document.createElement('label');
    card.className = 'dmx-fader';
    const title = document.createElement('span');
    title.id = `dmx-channel-${i + 1}`;
    const number = document.createElement('small');
    number.className = 'hint';
    const master = document.createElement('span');
    master.className = 'dmx-master';
    localizedText(master, () => t('Master'));
    const track = document.createElement('span');
    track.className = 'dmx-fader-track';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '255';
    slider.id = `dmx-slider-${i + 1}`;
    slider.setAttribute('aria-orientation', 'vertical');
    slider.setAttribute('aria-labelledby', title.id);
    const value = document.createElement('output');
    value.htmlFor = slider.id;
    card.htmlFor = slider.id;
    track.append(slider);
    card.append(title, number, master, track, value);
    find('dmx-sliders').append(card);
    slider.addEventListener('input', () => {
      if (!activeFixture || !canWrite()) return;
      const channel = activeFixture.start + i;
      if (channel > channelCount) return;
      pending.set(channel, slider.valueAsNumber);
      value.value = slider.value;
      renderAvailability();
      scheduleWrite();
    });
    return {card, title, number, master, slider, value};
  });

  const labelFields = Array.from({length: faderCount}, (_, i) => {
    const label = document.createElement('label');
    const title = document.createElement('span');
    localizedText(title, () => t('Fader {0} label', {0: i + 1}));
    const field = document.createElement('input');
    field.type = 'text';
    field.maxLength = 64;
    field.autocomplete = 'off';
    label.append(title, field);
    const master = document.createElement('input');
    master.type = 'checkbox';
    const masterLabel = document.createElement('label');
    masterLabel.className = 'check dmx-master-check';
    const masterText = document.createElement('span');
    localizedText(masterText, () => t('Master'));
    masterLabel.append(master, masterText);
    const group = document.createElement('div');
    group.append(label, masterLabel);
    find('dmx-labels').append(group);
    return {field, master};
  });

  function showError(cause) {
    error.hidden = !cause;
    localizedText(error, () => cause ? errorText(cause) : '');
  }

  function canWrite() {
    return available && dialog.open && state.session && !action && !blackPending && !deletion;
  }

  function clearWrites() {
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }

  function useSnapshot(snapshot) {
    if (snapshot.session && state.session && snapshot.session < state.session) return;
    if (snapshot.session !== state.session) clearWrites();
    state = snapshot;
  }

  function useSettings(settings, fillConnection) {
    layout = settings.layout;
    revision = settings.revision;
    if (fillConnection && dialog.open) {
      address.value = settings.connection.address;
      code.value = settings.connection.code;
    }
    renderLayout();
  }

  function renderLayout(chosenPreset = '') {
    showPresetSaved(presetSaveMessage);
    showPresetSaved(globalSaveMessage);
    const previousGlobalPreset = globalPreset.value;
    activeProfile = layout?.profiles.find(item => item.name === layout.active);
    sceneEditor.update(activeProfile);
    const fixtures = activeProfile?.fixtures ?? [];
    activeFixture = fixtures.find(item => item.name === selected) ?? fixtures[0];
    selected = activeFixture?.name ?? '';
    profile.replaceChildren(...(layout?.profiles ?? []).map(item => new Option(item.name, item.name)));
    if (layout) profile.value = layout.active;
    globalPreset.replaceChildren(...(activeProfile?.globalPresets ?? []).map(item => new Option(item.name, item.name)));
    if ((activeProfile?.globalPresets ?? []).some(item => item.name === previousGlobalPreset)) {
      globalPreset.value = previousGlobalPreset;
    }
    showGlobalFades();
    fixtureList.replaceChildren(...fixtures.map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiet';
      button.textContent = item.name;
      button.setAttribute('aria-pressed', String(item.name === selected));
      button.addEventListener('click', () => {
        if (action || !available || selected === item.name) return;
        selected = item.name;
        presetName.value = '';
        edit.open = false;
        renderLayout();
        fixtureList.querySelector('[aria-pressed="true"]')?.focus();
      });
      return button;
    }));
    find('dmx-mixer').hidden = !activeFixture;
    if (activeFixture) {
      find('dmx-active-fixture').textContent = activeFixture.name;
      fixtureName.value = activeFixture.name;
      start.value = String(activeFixture.start);
      labelFields.forEach(({field, master}, i) => {
        field.value = activeFixture.labels[i];
        master.checked = activeFixture.masters?.[i] ?? false;
      });
    }
    const presets = activeFixture?.presets ?? [];
    preset.replaceChildren(...presets.map(item => new Option(item.name, item.name)));
    if (presets.some(item => item.name === chosenPreset)) preset.value = chosenPreset;
    showPresetFlags();
    render();
  }

  function showPresetFlags() {
    const saved = activeFixture?.presets.find(item => item.name === preset.value);
    presetFadeIn.checked = Boolean(saved?.fadeIn);
    presetFadeOut.checked = Boolean(saved?.fadeOut);
  }

  function selectedGlobalPreset() {
    return activeProfile?.globalPresets?.find(item => item.name === globalPreset.value);
  }

  function showGlobalFades() {
    const saved = selectedGlobalPreset();
    globalFadeIn.checked = Boolean(saved?.fadeIn);
    globalFadeOut.checked = Boolean(saved?.fadeOut);
    globalFadeInSeconds.value = saved?.fadeInSeconds || 1;
    globalFadeOutSeconds.value = saved?.fadeOutSeconds || 1;
  }

  function renderAvailability() {
    const connected = Boolean(state.session);
    const busy = !available || opening || Boolean(action) || blackPending;
    const disabled = busy || Boolean(deletion);
    black.disabled = !available || !connected || blackPending;
    form.hidden = connected || opening;
    find('dmx-layout').hidden = !layout || opening;
    address.disabled = code.disabled = connect.disabled = disabled;
    profile.disabled = disabled;
    for (const control of find('dmx-layout').querySelectorAll('button, input:not([type=range])')) {
      if (!control.closest('#dmx-scenes')) control.disabled = disabled;
    }
    const deleteBusy = disabled || sending || pending.size > 0;
    deleteProfile.disabled = deleteBusy || !activeProfile ||
      (activeProfile.name === defaultConfiguration && !activeProfile.fixtures.length && !activeProfile.globalPresets?.length && !activeProfile.scenes?.length);
    deleteGlobalPreset.disabled = deleteBusy || !globalPreset.value;
    deleteFixture.disabled = deleteBusy || !activeFixture;
    deletePreset.disabled = deleteBusy || !preset.value;
    cancelDeletion.disabled = false;
    confirmDeletion.disabled = busy || !deletion;
    disconnect.hidden = !connected && state.reconnect !== 'retrying';
    disconnect.disabled = disabled || sending;
    const live = !disabled && connected && !sending && pending.size === 0;
    sceneEditor.setAvailable(!disabled && Boolean(activeProfile), live);
    globalPreset.disabled = disabled || !activeProfile?.globalPresets?.length;
    const selectedGlobal = selectedGlobalPreset();
    find('dmx-global-color-controls').hidden = !selectedGlobal;
    globalColor.value = selectedGlobal?.color || '#293239';
    globalColor.disabled = disabled || !selectedGlobal;
    resetGlobalColor.disabled = disabled || !selectedGlobal?.color;
    globalFadeForm.hidden = !selectedGlobal;
    globalFadeInSeconds.disabled = disabled || !globalFadeIn.checked;
    globalFadeOutSeconds.disabled = disabled || !globalFadeOut.checked;
    globalRecall.disabled = !live || !globalPreset.value;
    saveSelectedGlobal.disabled = globalRecall.disabled;
    globalName.disabled = !live || !activeProfile?.fixtures.length;
    find('dmx-global-save').querySelector('button').disabled = globalName.disabled;
    preset.disabled = disabled || !activeFixture?.presets.length;
    recall.disabled = !live || !preset.value;
    saveSelectedPreset.disabled = recall.disabled;
    const canFade = activeFixture?.masters?.some((master, i) => master && activeFixture.start + i <= channelCount);
    find('dmx-fade-tools').hidden = !canFade;
    fadeIn.disabled = !canFade || !live || !preset.value;
    fadeOut.disabled = !canFade || !live;
    presetName.disabled = !live;
    presetFadeIn.disabled = presetFadeOut.disabled = disabled;
    find('dmx-preset-form').querySelector('button').disabled = !live;
    for (const [i, {slider}] of faders.entries()) {
      slider.disabled = disabled || !connected || !activeFixture || activeFixture.start + i > channelCount;
    }
  }

  function render() {
    let message;
    if (!available) message = t('Smart Stage Admin is unavailable.');
    else if (blackPending) message = t('Applying DMX blackout…');
    else if (action === 'connect') message = t('Testing DMXino connection…');
    else if (action === 'disconnect') message = t('Disconnecting DMXino…');
    else if (action === 'recall') message = t('Recalling DMX preset…');
    else if (action === 'fade') message = t('Fading DMX master channels…');
    else if (opening) message = t('Checking DMXino connection…');
    else if (state.session) message = t('Connected to DMXino at {0}', {0: state.address});
    else if (state.reconnect === 'retrying') message = t('Reconnecting to saved DMXino…');
    else if (state.reconnect === 'timedOut') message = t('Automatic reconnection ended after 60 seconds. Press Connect to retry.');
    else if (state.reconnect === 'rejected') message = errorText({message: state.reconnectError});
    else if (state.lost) message = t('DMXino connection lost. Pair again to continue.');
    else message = t('DMXino is disconnected.');
    if (status.textContent !== message) status.textContent = message;
    renderAvailability();
    if (!activeFixture) return;
    const last = Math.min(channelCount, activeFixture.start + faderCount - 1);
    find('dmx-channel-range').textContent = t('Channels {0}–{1}', {0: activeFixture.start, 1: last});
    for (const [i, {card, title, number, master, slider, value}] of faders.entries()) {
      const channel = activeFixture.start + i;
      card.hidden = channel > channelCount;
      if (card.hidden) continue;
      title.textContent = activeFixture.labels[i] || t('Ch. {0}', {0: channel});
      number.textContent = activeFixture.labels[i] ? t('Ch. {0}', {0: channel}) : '';
      master.classList.toggle('is-master', Boolean(activeFixture.masters?.[i]));
      labelFields[i].master.setAttribute('aria-label', t('Master fader {0}', {0: i + 1}));
      const level = pending.get(channel) ?? state.levels?.[channel - 1];
      if (slider.valueAsNumber !== (level ?? 0)) slider.value = String(level ?? 0);
      value.value = level === undefined ? '—' : String(level);
    }
  }

  async function refresh() {
    if (!dialog.open || !available || opening || polling || action || sending || pending.size || blackPending) return;
    polling = true;
    const previous = state;
    try {
      const snapshot = await api('GET', '/api/dmx');
      if (!action && !sending && !blackPending && state === previous) useSnapshot(snapshot);
    } catch (cause) {
      if (!action && !blackPending) showError(cause);
    } finally {
      polling = false;
      render();
      scheduleWrite();
    }
  }

  function scheduleWrite() {
    if (timer !== undefined || sending || polling || !pending.size || !canWrite()) return;
    timer = setTimeout(() => {
      timer = undefined;
      void sendLevel();
    }, 50);
  }

  async function sendLevel() {
    if (!canWrite() || polling || !pending.size) return;
    const [channel, level] = pending.entries().next().value;
    const session = state.session;
    sending = true;
    let failed = false;
    try {
      const result = await api('PUT', '/api/dmx/channel', {session, channel, level});
      if (!result.acknowledged) throw new Error('DMXino did not acknowledge the level.');
      if (state.session === session) {
        state.levels[channel - 1] = level;
        if (pending.get(channel) === level) pending.delete(channel);
      }
      if (!blackPending) showError();
    } catch (cause) {
      clearWrites();
      if (!blackPending) showError(cause);
      failed = true;
    } finally {
      sending = false;
      render();
      if (failed) await refresh();
      else scheduleWrite();
    }
  }

  async function perform(kind, work) {
    if (!available || !dialog.open || action || opening || blackPending || deletion) return false;
    action = kind;
    showError();
    render();
    try {
      await work();
      return true;
    } catch (cause) {
      if (!blackPending && cause.code !== 'dmx_black_interrupted') showError(cause);
      return false;
    } finally {
      action = '';
      render();
      scheduleWrite();
    }
  }

  async function editLayout(change, nextFixture = selected, nextPreset = preset.value) {
    return perform('save', async () => {
      const next = JSON.parse(JSON.stringify(layout));
      const current = next.profiles.find(item => item.name === next.active);
      change(next, current, current.fixtures.find(item => item.name === selected));
      const saved = await api('PUT', '/api/dmx/settings', {revision, layout: next});
      layout = saved.layout;
      revision = saved.revision;
      selected = nextFixture;
      renderLayout(nextPreset);
    });
  }

  function requestDeletion(button, request) {
    if (button.disabled || deletion) return;
    deletion = {...request, button};
    localizedText(find('dmx-delete-title'), () => t(request.title, {0: request.name}));
    localizedText(find('dmx-delete-description'), () => t(request.description));
    button.closest('[data-dmx-delete-controls]').after(deletionPrompt);
    deletionPrompt.hidden = false;
    renderAvailability();
    cancelDeletion.focus();
  }

  function dismissDeletion() {
    const request = deletion;
    deletion = undefined;
    deletionPrompt.hidden = true;
    return request;
  }

  function cancelDelete() {
    const request = dismissDeletion();
    renderAvailability();
    request?.button.focus();
  }

  deleteProfile.addEventListener('click', () => {
    if (!activeProfile) return;
    const name = activeProfile.name;
    const isDefault = name === defaultConfiguration;
    requestDeletion(deleteProfile, {
      name,
      title: isDefault ? 'Clear the default configuration?' : 'Delete configuration “{0}”?',
      description: isDefault
        ? 'The default configuration will be cleared, including its fixtures, presets and scenes.'
        : 'All fixtures, presets and scenes in this configuration will be removed.',
      change(next, current) {
        if (isDefault) {
          current.fixtures = [];
          current.globalPresets = [];
          current.scenes = [];
          current.remoteOrder = [];
          current.remoteHidden = [];
        } else {
          next.profiles = next.profiles.filter(item => item.name !== name);
          next.active = defaultConfiguration;
        }
      },
      nextFixture: '',
      nextPreset: '',
      after: profile
    });
  });
  deleteFixture.addEventListener('click', () => {
    if (!activeFixture) return;
    const name = activeFixture.name;
    requestDeletion(deleteFixture, {
      name,
      title: 'Delete fixture “{0}”?',
      description: 'The fixture setup and its own presets will be removed.',
      change(_, current) { current.fixtures = current.fixtures.filter(item => item.name !== name); },
      nextFixture: '',
      nextPreset: '',
      after: find('dmx-new-fixture')
    });
  });
  deleteGlobalPreset.addEventListener('click', () => {
    const name = globalPreset.value;
    requestDeletion(deleteGlobalPreset, {
      name,
      title: 'Delete global preset “{0}”?',
      description: 'The saved levels in this preset will be removed.',
      change(_, current) { current.globalPresets = current.globalPresets.filter(item => item.name !== name); },
      nextFixture: selected,
      nextPreset: preset.value,
      after: globalName
    });
  });
  deletePreset.addEventListener('click', () => {
    const name = preset.value;
    requestDeletion(deletePreset, {
      name,
      title: 'Delete fixture preset “{0}”?',
      description: 'The saved levels in this preset will be removed.',
      change(_, __, fixture) { fixture.presets = fixture.presets.filter(item => item.name !== name); },
      nextFixture: selected,
      nextPreset: '',
      after: presetName
    });
  });
  cancelDeletion.addEventListener('click', cancelDelete);
  for (const group of dialog.querySelectorAll('details')) {
    group.addEventListener('toggle', () => {
      if (!group.open && deletion && group.contains(deletionPrompt)) cancelDelete();
    });
  }
  confirmDeletion.addEventListener('click', async () => {
    if (confirmDeletion.disabled || !deletion) return;
    const request = dismissDeletion();
    const saved = await editLayout(request.change, request.nextFixture, request.nextPreset);
    if (!dialog.open) return;
    if (saved) {
      if (request.button === deleteFixture || request.button === deleteProfile) edit.open = false;
      (request.after.disabled ? request.button : request.after).focus();
    } else {
      request.button.focus();
      if (!error.hidden) error.scrollIntoView({block: 'nearest'});
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (state.session) return;
    const credentials = {address: address.value.trim(), code: code.value};
    const connected = await perform('connect', async () => {
      useSnapshot(await api('POST', '/api/dmx/connect', credentials));
    });
    if (dialog.open) {
      if (connected) controllerSection.open = false;
      (connected ? find('dmx-fixtures').querySelector('summary') : code).focus();
    }
    void refresh();
  });
  disconnect.addEventListener('click', async () => {
    if (disconnect.hidden || disconnect.disabled) return;
    const session = state.session || 0;
    clearWrites();
    await perform('disconnect', async () => {
      await api('POST', '/api/dmx/disconnect', {session});
      useSnapshot({});
    });
    await refresh();
    if (dialog.open && !state.session) {
      controllerSection.open = true;
      address.focus();
    }
  });
  profile.addEventListener('change', async () => {
    const name = profile.value;
    if (await editLayout(next => { next.active = name; }, '', '')) {
      edit.open = false;
      presetName.value = '';
    } else if (layout) profile.value = layout.active;
  });
  find('dmx-copy-form').addEventListener('submit', async event => {
    event.preventDefault();
    const field = find('dmx-new-profile');
    const name = field.value.trim();
    if (await editLayout((next, current) => {
      next.profiles.push({...current, name});
      next.active = name;
    })) field.value = '';
  });
  function showPresetSaved(message, name = '') {
    message.hidden = !name;
    localizedText(message, () => name ? t('Saved preset “{0}”.', {0: name}) : '');
  }

  async function saveGlobalPreset(name) {
    if (!canWrite() || sending || pending.size) return false;
    showPresetSaved(globalSaveMessage);
    const body = {session: state.session, revision, preset: name};
    return perform('save', async () => {
      useSettings(await api('POST', '/api/dmx/global-save', body), false);
      const saved = activeProfile.globalPresets.find(item => item.name.toLowerCase() === name.toLowerCase());
      if (saved) {
        globalPreset.value = saved.name;
        showGlobalFades();
        showPresetSaved(globalSaveMessage, saved.name);
      }
    });
  }
  find('dmx-global-save').addEventListener('submit', async event => {
    event.preventDefault();
    if (await saveGlobalPreset(globalName.value.trim())) globalName.value = '';
  });
  saveSelectedGlobal.addEventListener('click', () => {
    if (!saveSelectedGlobal.disabled) void saveGlobalPreset(globalPreset.value);
  });
  globalPreset.addEventListener('change', () => {
    showPresetSaved(globalSaveMessage);
    showGlobalFades();
    renderAvailability();
  });
  function saveGlobalColor(color) {
    const name = globalPreset.value;
    if (globalColor.disabled || !name) return;
    void editLayout((_next, current) => {
      const selectedGlobal = current.globalPresets.find(item => item.name === name);
      if (selectedGlobal) selectedGlobal.color = color;
    });
  }
  globalColor.addEventListener('change', () => saveGlobalColor(globalColor.value));
  resetGlobalColor.addEventListener('click', () => saveGlobalColor(''));
  globalFadeForm.addEventListener('change', renderAvailability);
  globalFadeForm.addEventListener('submit', async event => {
    event.preventDefault();
    const saved = selectedGlobalPreset();
    if (!saved || action || !available || deletion || blackPending) return;
    const fades = {
      fadeIn: globalFadeIn.checked,
      fadeOut: globalFadeOut.checked,
      fadeInSeconds: globalFadeIn.checked ? globalFadeInSeconds.valueAsNumber : saved.fadeInSeconds,
      fadeOutSeconds: globalFadeOut.checked ? globalFadeOutSeconds.valueAsNumber : saved.fadeOutSeconds
    };
    if (await editLayout((_next, current) => {
      Object.assign(current.globalPresets.find(item => item.name === saved.name), fades);
    })) showPresetSaved(globalSaveMessage, saved.name);
  });
  globalRecall.addEventListener('click', async () => {
    if (!canWrite() || sending || pending.size || !globalPreset.value) return;
    const body = {session: state.session, revision, preset: globalPreset.value};
    await perform('recall', async () => {
      useSnapshot(await api('POST', '/api/dmx/global-recall', body));
    });
    void refresh();
  });

  function showFileMessage(key) {
    fileMessage.hidden = !key;
    localizedText(fileMessage, () => key ? t(key) : '');
  }

  async function openNativeFile(operation) {
    let job = await api('POST', '/api/dmx/file', {operation, revision});
    const id = job.id;
    while (job.id === id && ['choosing', 'saving', 'loading'].includes(job.phase)) {
      await new Promise(resolve => setTimeout(resolve, 400));
      if (!dialog.open) return;
      job = await api('GET', '/api/dmx/file');
    }
    if (job.id === id && job.phase === 'cancelled') return;
    if (job.id !== id || job.phase !== 'complete') {
      throw new Error(job.message || 'The DMX file request could not be confirmed.');
    }
    if (operation === 'load') {
      selected = '';
      useSettings(await api('GET', '/api/dmx/settings'), false);
    }
    showFileMessage(operation === 'save' ? 'DMX configuration exported.' : 'DMX configuration imported.');
  }

  find('dmx-export').addEventListener('click', () => {
    void perform('file', async () => {
      showFileMessage('');
      if (nativeFiles()) {
        await openNativeFile('save');
        return;
      }
      const documentFile = await api('GET', '/api/dmx/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(documentFile, null, 2) + '\n'], {type: 'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Configuration.smartstage-dmx.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      showFileMessage('DMX configuration download started.');
    });
  });
  find('dmx-import').addEventListener('click', () => {
    showFileMessage('');
    if (nativeFiles()) {
      void perform('file', () => openNativeFile('load'));
      return;
    }
    fileInput.value = '';
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    void perform('file', async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a DMX configuration file no larger than 2 MiB.');
      const document = JSON.parse(await file.text());
      selected = '';
      useSettings(await api('POST', '/api/dmx/import', {revision, document}), false);
      showFileMessage('DMX configuration imported.');
    });
  });
  find('dmx-add-form').addEventListener('submit', async event => {
    event.preventDefault();
    const field = find('dmx-new-fixture');
    const name = field.value.trim();
    if (await editLayout((_, current) => {
      const nextChannel = Math.max(1, ...current.fixtures.map(item => item.start + faderCount));
      current.fixtures.push({name, start: Math.min(channelCount - faderCount + 1, nextChannel), labels: Array(faderCount).fill(''), presets: []});
    }, name, '')) {
      field.value = '';
      edit.open = true;
    }
  });
  find('dmx-edit-form').addEventListener('submit', async event => {
    event.preventDefault();
    const name = fixtureName.value.trim();
    const labels = labelFields.map(({field}) => field.value.trim());
    const masters = labelFields.map(({master}) => master.checked);
    const channel = start.valueAsNumber;
    if (await editLayout((_, __, fixture) => {
      Object.assign(fixture, {name, start: channel, labels, masters});
    }, name)) edit.open = false;
  });
  async function saveFixturePreset(enteredName) {
    if (!canWrite() || sending || pending.size || !activeFixture) return false;
    showPresetSaved(presetSaveMessage);
    const existing = activeFixture.presets.find(item => item.name.toLowerCase() === enteredName.toLowerCase());
    const name = existing?.name ?? enteredName;
    const levels = Array.from({length: faderCount}, (_, i) => state.levels[activeFixture.start + i - 1] ?? 0);
    const saved = {name, levels, fadeIn: presetFadeIn.checked, fadeOut: presetFadeOut.checked};
    const ok = await editLayout((_, __, fixture) => {
      const preset = fixture.presets.find(item => item.name === name);
      if (preset) Object.assign(preset, saved);
      else fixture.presets.push(saved);
    }, selected, name);
    if (ok) showPresetSaved(presetSaveMessage, name);
    return ok;
  }
  find('dmx-preset-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (await saveFixturePreset(presetName.value.trim())) presetName.value = '';
  });
  saveSelectedPreset.addEventListener('click', () => {
    if (!saveSelectedPreset.disabled) void saveFixturePreset(preset.value);
  });
  preset.addEventListener('change', () => {
    showPresetSaved(presetSaveMessage);
    showPresetFlags();
    renderAvailability();
  });
  recall.addEventListener('click', async () => {
    if (!canWrite() || sending || pending.size || !activeFixture || !preset.value) return;
    const body = {session: state.session, revision, fixture: activeFixture.name, preset: preset.value};
    await perform('recall', async () => {
      useSnapshot(await api('POST', '/api/dmx/recall', body));
    });
    void refresh();
  });
  for (const [button, inToPreset] of [[fadeIn, true], [fadeOut, false]]) {
    button.addEventListener('click', async () => {
      if (button.disabled || !canWrite() || !fadeSeconds.reportValidity()) return;
      const body = {session: state.session, revision, fixture: activeFixture.name,
        preset: inToPreset ? preset.value : '', durationMs: Math.round(fadeSeconds.valueAsNumber * 1000)};
      await perform('fade', async () => {
        useSnapshot(await api('POST', '/api/dmx/fade', body));
      });
      void refresh();
    });
  }
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (!deletion) return;
    event.preventDefault();
    cancelDelete();
  });
  dialog.addEventListener('close', () => {
    dismissDeletion();
    clearInterval(poll);
    clearWrites();
    code.value = '';
    edit.open = false;
    showError();
    showFileMessage('');
  });
  window.addEventListener('smartstage-languagechange', render);

  return {
    beginBlack() {
      blackPending = true;
      dismissDeletion();
      clearWrites();
      showError();
      render();
    },
    endBlack(snapshot, error) {
      blackPending = false;
      if (snapshot) useSnapshot(snapshot);
      if (dialog.open && error) showError(error);
      render();
      if (!snapshot) void refresh();
    },
    async open() {
      if (dialog.open) return;
      opening = true;
      dialog.showModal();
      render();
      try {
        const [settings, snapshot] = await Promise.all([api('GET', '/api/dmx/settings'), api('GET', '/api/dmx')]);
        useSnapshot(snapshot);
        controllerSection.open = !snapshot.session;
        useSettings(settings, true);
      } catch (cause) {
        showError(cause);
      } finally {
        opening = false;
        render();
      }
      if (!dialog.open) return;
      clearInterval(poll);
      poll = setInterval(refresh, 2000);
      if (document.activeElement === close && !state.session) address.focus();
    },
    setAvailable(next) {
      if (available === next) return;
      available = next;
      if (!available) clearWrites();
      render();
      if (available) void refresh();
    }
  };
}
