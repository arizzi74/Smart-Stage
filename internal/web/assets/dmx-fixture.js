const channelCount = 512;
const faderCount = 8;

export function createDMXFixture({api, t, localizedText, errorText}) {
  const find = id => document.getElementById(id);
  const dialog = find('dmx-fixture');
  const close = find('dmx-close');
  const form = find('dmx-connect-form');
  const address = find('dmx-address');
  const code = find('dmx-code');
  const connect = find('dmx-connect');
  const start = find('dmx-start-channel');
  const disconnect = find('dmx-disconnect');
  const status = find('dmx-status');
  const error = find('dmx-error');
  const pending = new Map();
  let state = {};
  let available = true;
  let loading = false;
  let action = '';
  let sending = false;
  let timer;
  let poll;
  let firstChannel = 1;

  const faders = Array.from({length: faderCount}, (_, i) => {
    const label = document.createElement('label');
    label.className = 'dmx-fader';
    const title = document.createElement('span');
    title.id = `dmx-channel-${i + 1}`;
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
    label.htmlFor = slider.id;
    track.append(slider);
    label.append(title, track, value);
    find('dmx-sliders').append(label);
    slider.addEventListener('input', () => {
      const channel = firstChannel + i;
      if (!available || !dialog.open || !state.session || action || channel > channelCount || !start.validity.valid) return;
      pending.set(channel, slider.valueAsNumber);
      value.value = slider.value;
      scheduleWrite();
    });
    return {label, title, slider, value};
  });

  function showError(cause) {
    error.hidden = !cause;
    localizedText(error, () => cause ? errorText(cause) : '');
  }

  function render() {
    const connected = Boolean(state.session);
    localizedText(status, () => {
      if (!available) return t('Smart Stage Admin is unavailable.');
      if (action === 'connect') return t('Testing DMXino connection…');
      if (action === 'disconnect') return t('Disconnecting DMXino…');
      if (loading && !connected) return t('Checking DMXino connection…');
      if (connected) return t('Connected to DMXino at {0}', {0: state.address});
      return state.lost ? t('DMXino connection lost. Pair again to continue.') : t('DMXino is disconnected.');
    });
    form.hidden = connected || loading;
    find('dmx-mixer').hidden = !connected;
    const disabled = !available || Boolean(action);
    address.disabled = code.disabled = connect.disabled = disabled;
    start.disabled = disabled;
    disconnect.disabled = disabled || loading;
    for (const [i, {label, title, slider, value}] of faders.entries()) {
      const channel = firstChannel + i;
      label.hidden = channel > channelCount;
      slider.disabled = disabled || !connected || !start.validity.valid || label.hidden;
      if (label.hidden || !connected) continue;
      title.textContent = t('Ch. {0}', {0: channel});
      const level = String(pending.get(channel) ?? state.levels[channel - 1]);
      if (slider.value !== level) slider.value = level;
      value.value = level;
    }
  }

  function clearWrites() {
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }

  function useSnapshot(snapshot) {
    if (snapshot.session !== state.session) clearWrites();
    state = snapshot;
    if (state.address) address.value = state.address;
    render();
  }

  async function refresh() {
    if (!dialog.open || !available || loading || action || sending || pending.size) return;
    loading = true;
    try {
      useSnapshot(await api('GET', '/api/dmx'));
    } catch (cause) {
      useSnapshot({lost: true});
      showError(cause);
    } finally {
      loading = false;
      render();
      scheduleWrite();
    }
  }

  function scheduleWrite() {
    if (timer !== undefined || sending || loading || !pending.size || !dialog.open || !available || action) return;
    timer = setTimeout(() => {
      timer = undefined;
      void sendLevel();
    }, 50);
  }

  async function sendLevel() {
    if (!dialog.open || !available || !state.session || !pending.size || action || loading) return;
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
      showError();
    } catch (cause) {
      clearWrites();
      showError(cause);
      failed = true;
    } finally {
      sending = false;
      render();
      if (failed) await refresh();
      else scheduleWrite();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!dialog.open || !available || action || loading || state.session) return;
    action = 'connect';
    showError();
    const credentials = {address: address.value.trim(), code: code.value};
    code.value = '';
    render();
    try {
      const snapshot = await api('POST', '/api/dmx/connect', credentials);
      useSnapshot(snapshot);
    } catch (cause) {
      showError(cause);
    } finally {
      action = '';
      render();
      if (dialog.open) (state.session ? start : code).focus();
    }
  });
  disconnect.addEventListener('click', async () => {
    if (!dialog.open || !available || loading || action || !state.session) return;
    action = 'disconnect';
    clearWrites();
    showError();
    render();
    try {
      await api('POST', '/api/dmx/disconnect', {session: state.session});
      useSnapshot({});
    } catch (cause) {
      showError(cause);
    } finally {
      action = '';
      render();
      await refresh();
      if (dialog.open && !state.session) address.focus();
    }
  });
  start.addEventListener('input', () => {
    if (start.validity.valid) firstChannel = start.valueAsNumber;
    render();
  });
  start.addEventListener('change', () => {
    if (!start.validity.valid) start.value = String(firstChannel);
    render();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clearInterval(poll);
    clearWrites();
    code.value = '';
    showError();
  });
  window.addEventListener('smartstage-languagechange', render);

  return {
    async open() {
      if (dialog.open) return;
      dialog.showModal();
      const refreshDone = refresh();
      render();
      await refreshDone;
      if (!dialog.open) return;
      clearInterval(poll);
      poll = setInterval(() => { if (state.session) void refresh(); }, 2000);
      if (document.activeElement === close) (state.session ? start : address).focus();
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
