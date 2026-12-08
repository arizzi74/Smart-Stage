// Browser-only checks against two explicitly synthetic HTTP listeners. Native
// playback and real QR decoding are verified by the separate native/Go checks.
const { chromium, webkit } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const assets = process.env.SMARTSTAGE_BROWSER_ASSETS ? path.resolve(process.env.SMARTSTAGE_BROWSER_ASSETS) : path.resolve(__dirname, '../internal/web/assets');
  const output = path.resolve(__dirname, '../dist/browser-checks'); fs.mkdirSync(output, { recursive: true });
  const clients = new Set(), commands = [], errors = [], requests = [], assetRequests = [], sessions = new Map();
  let token = '12345678';
  let language = {mode: 'system', effective: 'en', system: 'en'}, languageSaveFail = false;
  // Image-loading fixture only: this one-pixel PNG is deliberately not a QR code.
  const imageFixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  let stateGets = 0, holdPlay = false, remoteGets = 0, links = [], sessionCounter = 0;
  let updateGets = 0, updateGetDelay = 0, failUpdateCheck = false, restarting = false;
  let nativeChooserImports = [], playlistFailSave = false, stageRevisionRace = false, playlistWriteGate = null, playlistWriteRace = null;
  let playlistReadGate = null, transportGate = null, rejectTransport = false;
  let volumePostGate = null, trackVolumeWriteGate = null, stopPostGate = null, stateReadGate = null, rejectVolume = false, rejectTrackVolume = false;
  let nativePlaylistStatus = { id: 0, phase: 'idle' }, nativePlaylistResult = { phase: 'complete' }, nativePlaylistMismatch = false;
  let adminDocumentLoads = 0, adminCapabilities = { chooseFiles: false };
  let gateway = { mode: 'lan', url: '', hasToken: false, status: 'disabled', message: '', remoteURL: '', cloudflareAvailable: true, cloudflareReason: '', cloudflareVersion: 'test-version' };
  const cloudflareToken = 'd4'.repeat(32);
  const gatewayRemoteToken = 'a1'.repeat(32), gatewayRegistrationToken = 'b2'.repeat(32);
  const publicPrefix = '/smartstage/e/' + '0123456789abcdef'.repeat(2), publicRequests = [];
  let gatewayDelay = 0, gatewayFailSave = false;
  let update = { currentVersion: 'v0.1.0-preview.8', latestVersion: 'v0.1.0-preview.9', phase: 'available', available: true, canInstall: true, message: 'A new version is available.', releaseURL: 'https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.9', checkedAt: new Date().toISOString() };
  const labels = ['Opening music', 'Welcome video with a deliberately long label that must wrap clearly', "Café's interlude", '<img src=x onerror="window.__xss=true">'];
  const sectionDefaults = () => [{ id: 'main', title: 'Main', collapsed: false }];
  let sectionChecks = {}, sorterChecks = {};
  const stageDefaults = { backgroundCueId: '', backgroundAudio: false, audioFadeEnabled: false, audioFadeSeconds: 1, visualFadeEnabled: false, visualFadeSeconds: 1, toggleAudio: false };
  const state = { sections: sectionDefaults(), stage: { ...stageDefaults }, backgroundCueId: '', backgroundOverrideCueId: '', imageCueId: '', instanceId: 'browser-fixture', revision: 1, playlistRevision: 1, state: 'stopped', activeCueId: '', activePosition: 0, elapsed: 0, duration: 0, lastError: '', outputs: { audioId: 'default', displayId: 'screen', allowPrimary: true }, resolvedAudioId: '', stageEnabled: false, outputFault: false, generation: 1, transportRevision: 1, paused: false, seekPending: false, stopEpoch: 1, validationJob: { running: false, completed: 4, total: 4 }, cues: labels.map((label, i) => ({ id: `cue-${i}`, sectionId: 'main', label, position: i + 1, kind: i % 2 ? 'video' : 'audio', duration: 3, validation: 'ready' })) };
  const config = { sections: sectionDefaults(), stage: { ...stageDefaults }, schema: 1, playlistRevision: 1, outputs: state.outputs, cues: state.cues.map(c => ({ id: c.id, sectionId: c.sectionId, label: c.label, path: `/Host/Show/${c.id}.mp4`, cache: { status: 'ready', media: { kind: c.kind, duration: 3 } } })) };
  const broadcast = (snapshot = state) => { for (const c of clients) c.write(`event: state\ndata: ${JSON.stringify(snapshot)}\n\n`); };
  // Delays capture the accepted host state before waiting, so releasing an old
  // HTTP response or SSE snapshot cannot silently substitute a newer state.
  const responseGates = new Set();
  const responseGate = (options = {}) => {
    let entered, release;
    const gate = { ...options, received: new Promise(resolve => { entered = resolve; }), released: new Promise(resolve => { release = resolve; }) };
    gate.entered = entered; gate.release = () => { responseGates.delete(gate); release(); };
    responseGates.add(gate); return gate;
  };
  const fixtureSections = value => value.sections ?? sectionDefaults();
  const sectionProblem = (sections, cues) => {
    if (!Array.isArray(sections) || !sections.length || sections.length > 50) return 'A show must contain between 1 and 50 sections';
    const ids = new Set(), titles = new Set();
    for (const section of sections) {
      if (typeof section.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(section.id)) return 'Section IDs must contain 1–128 letters, digits, underscores or hyphens';
      if (ids.has(section.id)) return 'Section IDs must be unique';
      if (typeof section.title !== 'string' || !section.title.trim() || Buffer.byteLength(section.title, 'utf8') > 128 || /[\0\r\n]/.test(section.title)) return 'Section titles must contain 1–128 UTF-8 bytes without line breaks';
      const title = section.title.trim().toLowerCase();
      if (titles.has(title)) return 'Section titles must be unique';
      if (section.collapsed !== undefined && typeof section.collapsed !== 'boolean') return 'Invalid section collapse value';
      ids.add(section.id); titles.add(title);
    }
    if (cues.some(cue => !ids.has(cue.sectionId || sections[0].id))) return 'Each cue must refer to a section in the playlist';
    return '';
  };
  const fixtureCueView = (cue, index, preserve = true) => ({
    ...(preserve ? state.cues.find(item => item.id === cue.id) : {}), id: cue.id, sectionId: cue.sectionId || fixtureSections(config)[0].id,
    label: cue.label, color: cue.color, hidden: cue.hidden, background: cue.background, keepVideo: cue.keepVideo, mixAudio: cue.mixAudio,
    volume: cue.volume ?? .5, position: index + 1, kind: cue.cache.media.kind, duration: 3, validation: 'ready'
  });
  const exportedPlaylist = () => ({ format: 'smartstage-playlist', version: 1, sections: structuredClone(fixtureSections(config)),
    cues: config.cues.map(({ id, sectionId, label, path, color, hidden, background, keepVideo, mixAudio, volume }) => ({ id, sectionId: sectionId || fixtureSections(config)[0].id, label, path, keepVideo: Boolean(keepVideo), mixAudio: Boolean(mixAudio), color: color || '', hidden: Boolean(hidden), background: Boolean(background), volume: volume ?? .5 })), stage: { ...config.stage } });
  const importPlaylist = document => {
    const oldCues = config.cues, sections = fixtureSections(document);
    assert.equal(sectionProblem(sections, document.cues), '', 'Synthetic playlist import validates section metadata and references');
    const ids = new Map(document.cues.map((cue, index) => [cue.id, `loaded-${config.playlistRevision}-${index}`]));
    const sectionIDs = new Map(sections.map((section, index) => [section.id, `loaded-section-${config.playlistRevision}-${index}`]));
    config.sections = sections.map(section => ({ ...section, id: sectionIDs.get(section.id), collapsed: Boolean(section.collapsed) }));
    state.sections = structuredClone(config.sections);
    config.cues = document.cues.map(cue => ({ ...cue, id: ids.get(cue.id), sectionId: sectionIDs.get(cue.sectionId || sections[0].id), cache: oldCues.find(old => old.path === cue.path)?.cache || { status: 'ready', media: { kind: 'audio', duration: 3 } } }));
    config.stage = { ...document.stage, backgroundCueId: ids.get(document.stage.backgroundCueId) || '' }; state.stage = { ...config.stage }; state.backgroundOverrideCueId = ''; state.backgroundCueId = config.stage.backgroundCueId;
    config.playlistRevision++; state.playlistRevision = config.playlistRevision;
    state.cues = config.cues.map((cue, index) => fixtureCueView(cue, index, false));
    state.revision++; broadcast();
  };
  const createServer = (listenerRole, prefix = '') => http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const reply = (value, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (prefix) {
      publicRequests.push(req.url);
      if (!url.pathname.startsWith(prefix + '/')) { reply({ error: { message: 'Outside public endpoint' } }, 404); return; }
      url.pathname = url.pathname.slice(prefix.length);
    }
    if (!url.pathname.startsWith('/api/')) {
      if (listenerRole === 'admin' && url.pathname === '/admin') adminDocumentLoads++;
      const name = url.pathname.startsWith('/assets/') ? path.basename(url.pathname) : 'index.html';
      const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html';
      if (url.pathname.startsWith('/assets/')) assetRequests.push({ listenerRole, path: url.pathname, type });
      res.writeHead(200, { 'Content-Type': type, 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" }); res.end(name === 'app.js' ? fs.readFileSync(path.join(assets, 'i18n.js'), 'utf8') + '\n' + fs.readFileSync(path.join(assets, name), 'utf8') : fs.readFileSync(path.join(assets, name))); return;
    }
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    requests.push({ listenerRole, path: url.pathname, requestPath: req.url, query: url.search, method: req.method, receivedAt: Date.now(), body, origin: req.headers.origin, csrf: req.headers['x-csrf-token'] });
    if (restarting) { reply({ error: { message: 'Host restarting' } }, 503); return; }
    const cookieName = `smartstage_${listenerRole}_session`;
    const sessionID = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    const role = sessions.get(sessionID);
    const pair = () => {
      const id = `fixture-${++sessionCounter}`; sessions.set(id, listenerRole);
      res.setHeader('Set-Cookie', `${cookieName}=${id}; Path=${prefix || '/'}; HttpOnly; SameSite=Strict`);
      reply({ role: listenerRole, csrfToken: 'test-csrf', ...(listenerRole === 'admin' ? { capabilities: adminCapabilities, language } : {}) });
    };
    if (url.pathname === '/api/local-session' && listenerRole === 'admin') { pair(); return; }
    if (url.pathname === '/api/pair' && listenerRole === 'command') {
      if (body.key !== (prefix ? gatewayRemoteToken : gateway.mode === 'cloudflare' ? cloudflareToken : token)) { reply({ error: { message: 'Invalid connection code' } }, 401); return; }
      pair(); return;
    }
    if (role !== listenerRole) { reply({ error: { message: 'Connect this browser first' } }, 401); return; }
    if (url.pathname === '/api/logout') { sessions.delete(sessionID); res.setHeader('Set-Cookie', `${cookieName}=; Path=${prefix || '/'}; Max-Age=0`); reply({}); return; }
    if (url.pathname === '/api/language') {
      if (role !== 'admin') { reply({error: {message: 'Admin only'}}, 403); return; }
      if (req.method === 'PUT') {
        assert.equal(req.headers['x-csrf-token'], 'test-csrf');
        assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
        assert(['system', 'en', 'it'].includes(body.mode));
        if (languageSaveFail) { reply({error: {code: 'language_save_failed', message: 'Could not save the language preference'}}, 503); return; }
        language = {...language, mode: body.mode, effective: body.mode === 'system' ? language.system : body.mode};
      }
      reply(language); return;
    }
    if (url.pathname === '/api/state') {
      stateGets++;
      const snapshot = structuredClone(state);
      if (stateReadGate && (!stateReadGate.requestPath || stateReadGate.requestPath === req.url)) {
        const gate = stateReadGate; stateReadGate = null;
        gate.snapshot = snapshot; gate.entered(); await gate.released;
      }
      reply({ role, csrfToken: 'test-csrf', liveTransport: role === 'command' && gateway.mode === 'cloudflare' ? 'websocket' : 'sse', state: snapshot, ...(role === 'admin' ? { capabilities: adminCapabilities, language } : {}) }); return;
    }
    if (['/api/admin-presence', '/api/quit', '/api/choose-files'].includes(url.pathname)) {
      if (role !== 'admin') { reply({ error: { message: 'Admin only' } }, 403); return; }
      assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
      assert.deepEqual(body, {});
      if (url.pathname === '/api/admin-presence') { reply({ present: true, capabilities: adminCapabilities, language }); return; }
      if (url.pathname === '/api/choose-files') {
        assert(adminCapabilities.chooseFiles); reply({ choosing: true }, 202);
        const imported = nativeChooserImports; nativeChooserImports = [];
        if (imported.length) setTimeout(() => {
          for (const item of imported) config.cues.push({ id: `chooser-${config.cues.length}`, sectionId: fixtureSections(config)[0].id, label: path.basename(item.path), path: item.path, cache: { status: 'ready', media: { kind: item.kind, duration: 3 } } });
          config.playlistRevision++; state.playlistRevision = config.playlistRevision;
          state.cues = config.cues.map((cue, index) => fixtureCueView(cue, index));
          state.revision++; broadcast();
        }, 50);
        return;
      }
      reply({ quitting: true }, 202);
      setTimeout(() => { restarting = true; for (const client of clients) client.end(); }, 25);
      return;
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' }); clients.add(res);
      // Match the real host heartbeat so read-only assertions and screenshots
      // do not spuriously expire an otherwise healthy connection.
      const heartbeat = setInterval(() => { res.write('event: heartbeat\ndata: {}\n\n'); }, 10000);
      res.on('close', () => { clearInterval(heartbeat); clients.delete(res); }); broadcast(); return;
    }
    if (url.pathname.startsWith('/api/update')) {
      if (role !== 'admin') { reply({ error: { message: 'Admin only' } }, 403); return; }
      if (url.pathname === '/api/update') {
        updateGets++;
        if (updateGetDelay) await new Promise(resolve => setTimeout(resolve, updateGetDelay));
        reply(update); return;
      }
      assert.equal(req.headers['x-csrf-token'], 'test-csrf', 'update mutation requires the active CSRF token');
      if (url.pathname === '/api/update/check') {
        update = { ...update, phase: 'checking', message: 'Checking for updates…' };
        reply(update, 202);
        setTimeout(() => { update = { ...update, phase: failUpdateCheck ? 'error' : 'available', available: !failUpdateCheck, message: failUpdateCheck ? 'GitHub is unavailable. Try again later.' : 'A new version is available.' }; }, 100);
        return;
      }
      if (url.pathname === '/api/update/install') {
        assert.equal(state.state, 'stopped'); assert.equal(state.stageEnabled, false);
        state.updatePending = true; state.revision++; broadcast();
        update = { ...update, phase: 'downloading', message: 'Downloading and verifying the update…' };
        reply(update, 202); return;
      }
    }
    if (['/api/remote-control', '/api/remote-control/qr', '/api/playlist', '/api/playlist/export', '/api/playlist/import', '/api/playlist/file', '/api/stage-settings', '/api/devices', '/api/files', '/api/gateway', '/api/gateway/reconnect'].includes(url.pathname) && role !== 'admin') { reply({ error: { message: 'Admin only' } }, 403); return; }
    if (url.pathname === '/api/playlist/export') { assert.equal(req.method, 'GET'); reply(exportedPlaylist()); return; }
    if (url.pathname === '/api/playlist/import') {
      assert.equal(req.method, 'POST'); assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
      if (body.expectedRevision !== config.playlistRevision) { reply({ error: { message: 'The playlist changed; reload it before loading a playlist file' } }, 409); return; }
      assert(['stopped', 'error'].includes(state.state)); assert.equal(state.stageEnabled, false); assert.equal(Boolean(state.updatePending), false);
      if (body.playlist?.format !== 'smartstage-playlist' || body.playlist.version !== 1 || !Array.isArray(body.playlist.cues) || !body.playlist.stage) {
        reply({ error: { message: 'This is not a supported Smart Stage playlist file' } }, 400); return;
      }
      const sectionsError = sectionProblem(fixtureSections(body.playlist), body.playlist.cues);
      if (sectionsError) { reply({ error: { message: sectionsError } }, 400); return; }
      importPlaylist(body.playlist); reply(config); return;
    }
    if (url.pathname === '/api/playlist/file') {
      assert.equal(adminCapabilities.playlistFiles, true);
      if (req.method === 'GET') { reply(nativePlaylistMismatch ? { ...nativePlaylistStatus, id: nativePlaylistStatus.id + 1 } : nativePlaylistStatus); return; }
      assert.equal(req.method, 'POST'); assert.equal(req.headers['x-csrf-token'], 'test-csrf'); assert.equal(body.expectedRevision, config.playlistRevision);
      assert.deepEqual(Object.keys(body).sort(), ['expectedRevision', 'operation']); assert(['save', 'load'].includes(body.operation));
      if (body.operation === 'load') { assert(['stopped', 'error'].includes(state.state)); assert.equal(state.stageEnabled, false); }
      nativePlaylistStatus = { id: nativePlaylistStatus.id + 1, operation: body.operation, phase: 'choosing' };
      const result = nativePlaylistResult; nativePlaylistResult = { phase: 'complete' };
      reply(nativePlaylistStatus, 202);
      setTimeout(() => {
        if (body.operation === 'load' && result.phase === 'complete') importPlaylist(result.playlist || exportedPlaylist());
        nativePlaylistStatus = { ...nativePlaylistStatus, phase: result.phase, message: result.message || '', filename: 'Show.smartstage.json' };
      }, 100);
      return;
    }
    if (url.pathname === '/api/gateway') {
      if (req.method === 'GET') { const snapshot = { ...gateway }; if (gatewayDelay) await new Promise(resolve => setTimeout(resolve, gatewayDelay)); reply(snapshot); return; }
      assert.equal(req.method, 'PUT'); assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
      if (gatewayFailSave) { reply({ error: { message: 'Gateway settings could not be saved.' } }, 500); return; }
      assert(['cloudflare', 'lan', 'gateway'].includes(body.mode));
      if (body.mode !== 'gateway') assert.deepEqual(Object.keys(body), ['mode'], 'mode-only saves cannot submit hidden gateway credentials');
      if (body.mode === 'gateway' && !gateway.hasToken) assert.equal(body.token, gatewayRegistrationToken);
      if (body.token !== undefined) assert.match(body.token, /^[0-9a-f]{64}$/);
      gateway = { ...gateway, mode: body.mode, url: body.url ?? gateway.url, hasToken: Boolean(body.token || gateway.hasToken), status: body.mode !== 'lan' ? 'connecting' : 'disabled', message: '', remoteURL: '', restart: body.mode === 'lan' && gateway.mode !== 'lan' };
      reply(gateway); return;
    }
    if (url.pathname === '/api/gateway/reconnect') {
      assert.equal(req.method, 'POST'); assert.equal(req.headers['x-csrf-token'], 'test-csrf'); assert.deepEqual(body, {});
      gateway = { ...gateway, status: 'connecting', message: '', remoteURL: '' }; reply(gateway); return;
    }
    if (url.pathname === '/api/remote-control') {
      remoteGets++;
      reply(gateway.mode === 'cloudflare' ? { mode: 'cloudflare', token: gateway.status === 'connected' ? cloudflareToken : '', links: gateway.status === 'connected' ? [{ label: 'Cloudflare', url: gateway.remoteURL, qrURL: '/api/remote-control/qr?index=0' }] : [] } : gateway.mode === 'gateway' ? { mode: 'gateway', token: gateway.status === 'connected' ? gatewayRemoteToken : '', links: gateway.status === 'connected' ? [{ label: 'Public gateway', url: gateway.remoteURL, qrURL: '/api/remote-control/qr?index=0' }] : [] } : { mode: 'lan', links, token }); return;
    }
    if (url.pathname === '/api/remote-control/qr') { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }); res.end(imageFixture); return; }
    if (url.pathname === '/api/playlist/volume') {
      assert.equal(role, 'admin'); assert.equal(req.method, 'PUT'); assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      if (rejectTrackVolume) { reply({error: {message: 'The track level could not be saved'}}, 503); return; }
      if (body.expectedRevision !== config.playlistRevision) { reply({error: {code: 'revision_conflict', message: 'The playlist changed in another tab; reload it before editing'}}, 409); return; }
      assert(Number.isFinite(body.volume) && body.volume >= 0 && body.volume <= 1);
      const cue = config.cues.find(cue => cue.id === body.cueId); assert(cue);
      cue.volume = body.volume;
      config.playlistRevision++; state.playlistRevision = config.playlistRevision;
      const view = state.cues.find(cue => cue.id === body.cueId); if (view) view.volume = body.volume;
      state.revision++;
      const snapshot = structuredClone(config), stateSnapshot = structuredClone(state);
      const gate = trackVolumeWriteGate; trackVolumeWriteGate = null;
      if (!gate || gate.broadcast !== false) broadcast(stateSnapshot);
      if (gate) {
        gate.snapshot = snapshot; gate.stateSnapshot = stateSnapshot;
        gate.entered(); await gate.released;
      }
      reply(snapshot); return;
    }
    if (url.pathname === '/api/playlist') {
      if (req.method === 'GET' && playlistReadGate) {
        const gate = playlistReadGate; playlistReadGate = null;
        const snapshot = structuredClone(config);
        gate.entered(); await gate.released;
        if (gate.fail) { reply({ error: { message: 'The older validation snapshot could not be read' } }, 503); return; }
        reply(snapshot); return;
      }
      if (req.method === 'PUT') {
        if (playlistFailSave) { reply({ error: { message: 'The original path is unavailable on the host.' } }, 400); return; }
        assert.equal(req.headers['x-csrf-token'], 'test-csrf');
        if (playlistWriteRace) { const race = playlistWriteRace; playlistWriteRace = null; race(); }
        if (body.expectedRevision !== config.playlistRevision) { reply({ error: { code: 'revision_conflict', message: 'The playlist changed in another tab; reload it before editing' } }, 409); return; }
        const sections = structuredClone(body.sections ?? fixtureSections(config));
        const cues = body.cues.map((cue, index) => {
          const previous = config.cues.find(item => item.id === cue.id);
          return { ...cue, sectionId: (cue.sectionId ?? previous?.sectionId) || sections[0]?.id, id: cue.id || `added-${config.playlistRevision}-${index}`, label: cue.label || path.basename(cue.path), color: cue.color ?? previous?.color ?? '', hidden: cue.hidden ?? previous?.hidden ?? false, background: cue.background ?? previous?.background ?? false, keepVideo: cue.keepVideo ?? previous?.keepVideo ?? false, mixAudio: cue.mixAudio ?? previous?.mixAudio ?? false, volume: cue.volume ?? previous?.volume ?? .5, cache: previous?.cache || { status: 'ready', media: { kind: 'audio', duration: 3 } } };
        });
        const sectionsError = sectionProblem(sections, cues);
        if (sectionsError) { reply({ error: { message: sectionsError } }, 400); return; }
        config.sections = sections.map(section => ({ ...section, collapsed: Boolean(section.collapsed) }));
        state.sections = structuredClone(config.sections);
        config.cues = cues;
        config.playlistRevision++; state.playlistRevision = config.playlistRevision;
        state.cues = config.cues.map((cue, index) => fixtureCueView(cue, index));
        state.revision++; broadcast();
        if (playlistWriteGate) {
          const gate = playlistWriteGate; playlistWriteGate = null;
          const snapshot = structuredClone(config);
          gate.snapshot = snapshot;
          gate.entered(); await gate.released;
          reply(snapshot); return;
        }
      }
      reply(config); return;
    }
    if (url.pathname === '/api/stage-settings') {
      assert.equal(req.method, 'PUT'); assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      if (stageRevisionRace) {
        stageRevisionRace = false; config.playlistRevision++; state.playlistRevision = config.playlistRevision;
      }
      if (body.expectedRevision !== config.playlistRevision) { reply({ error: { code: 'revision_conflict', message: 'The playlist changed; reload before editing' } }, 409); return; }
      assert.equal(Boolean(state.updatePending), false);
      for (const kind of ['audio', 'visual']) {
        assert.equal(typeof body.settings[`${kind}FadeEnabled`], 'boolean');
        assert(body.settings[`${kind}FadeSeconds`] >= .1 && body.settings[`${kind}FadeSeconds`] <= 30);
      }
      if (config.stage.backgroundCueId !== body.settings.backgroundCueId) state.backgroundOverrideCueId = '';
      config.stage = { ...body.settings }; state.stage = { ...config.stage };
      state.backgroundCueId = state.backgroundOverrideCueId || config.stage.backgroundCueId;
      config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast(); reply(config); return;
    }
    if (url.pathname === '/api/devices') { reply({ audio: [{ id: 'speaker', name: 'USB Audio', default: true }], displays: [{ id: 'screen', name: 'Stage display', width: 1920, height: 1080, primary: true, mirrored: false }] }); return; }
    commands.push({ path: url.pathname, body });
    if (url.pathname === '/api/stage-output') {
      assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
      assert.equal(typeof body.enabled, 'boolean');
      if (body.enabled) assert.equal(Boolean(state.updatePending), false);
      state.stageEnabled = body.enabled; state.revision++; broadcast();
    }
    if (['/api/stop', '/api/emergency-stop'].includes(url.pathname)) {
      assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      state.state = 'stopped'; state.paused = false; state.activeCueId = '';
      for (const cue of state.cues) if (cue.selected) Object.assign(cue, {selected:false, state:'', paused:false, generation:0, transportRevision:0, elapsed:0, seekPending:false});
      state.stopEpoch++; state.revision++;
      if (url.pathname === '/api/emergency-stop') { state.imageCueId = ''; state.stageEnabled = false; }
      const snapshot = structuredClone(state), gate = stopPostGate; stopPostGate = null;
      if (!gate || gate.broadcast !== false) broadcast(snapshot);
      if (gate) { gate.snapshot = snapshot; gate.entered(); await gate.released; }
      reply({accepted:true}, 202); return;
    }
    if (url.pathname === '/api/play' && body.action) {
      assert.equal(req.headers['x-csrf-token'], 'test-csrf');
      assert.equal(req.headers.origin, `http://127.0.0.1:${req.socket.localPort}`);
      if (body.action === 'volume') {
        assert.equal(body.instanceId, state.instanceId); assert.equal(body.stopEpoch, state.stopEpoch);
        assert(Number.isFinite(body.volume) && body.volume >= 0 && body.volume <= 1);
        if (rejectVolume) { reply({error: {message: 'The master level could not be changed'}}, 503); return; }
        state.masterVolume = body.volume; state.revision++;
        const snapshot = structuredClone(state), accepted = {accepted: true, instanceId: state.instanceId, stopEpoch: state.stopEpoch, revision: state.revision};
        const gate = volumePostGate; volumePostGate = null;
        if (!gate || gate.broadcast !== false) broadcast(snapshot);
        if (gate) { gate.snapshot = snapshot; gate.accepted = accepted; gate.entered(); await gate.released; }
        reply(accepted, 202); return;
      }
      if (transportGate) await transportGate;
      if (rejectTransport) { reply({ error: { message: 'Seeking unavailable' } }, 409); return; }
      if (body.instanceId !== state.instanceId || body.stopEpoch !== state.stopEpoch || body.cueId !== state.activeCueId ||
          body.generation !== state.generation || body.transportRevision !== state.transportRevision) {
        reply({ error: { message: 'Playback changed; refresh state before changing playback' } }, 409); return;
      }
      assert(['pause', 'resume', 'seek'].includes(body.action));
      if (body.action === 'seek') {
        assert(Number.isFinite(body.position) && body.position >= 0 && body.position <= state.duration);
        state.elapsed = body.position;
      } else { state.paused = body.action === 'pause'; state.state = state.paused ? 'paused' : 'playing'; }
      state.transportRevision++; state.revision++; broadcast();
    }
    if (url.pathname === '/api/play' && !body.action && state.cues.find(cue => cue.id === body.cueId)?.background) {
      // Model only the public background-selection state contract. Native
      // rendering and soundtrack arbitration remain separate OS checks.
      state.backgroundOverrideCueId = state.backgroundOverrideCueId === body.cueId ? '' : body.cueId;
      state.backgroundCueId = state.backgroundOverrideCueId || config.stage.backgroundCueId;
      state.revision++; broadcast();
    }
    if (url.pathname === '/api/play' && holdPlay) { await new Promise(resolve => setTimeout(resolve, 600)); }
    reply({ accepted: true }, 202);
  });
  const adminServer = createServer('admin'), commandServer = createServer('command'), publicServer = createServer('command', publicPrefix);
  await Promise.all([adminServer, commandServer, publicServer].map(server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve))));
  const adminBase = `http://127.0.0.1:${adminServer.address().port}`, commandBase = `http://127.0.0.1:${commandServer.address().port}`;
  const publicBase = `http://127.0.0.1:${publicServer.address().port}`;
  const fixtureLink = (label, base, index) => ({ label, url: `${base}/command#token=${token}`, qrURL: `/api/remote-control/qr?index=${index}` });
  links = [fixtureLink('Wi-Fi', commandBase, 0), fixtureLink('Ethernet <img src=x onerror="window.__xss=true">', 'http://192.0.2.15:8788', 1)];
  const browserName = process.env.SMARTSTAGE_BROWSER || 'chromium';
  assert(['chromium', 'webkit'].includes(browserName), 'SMARTSTAGE_BROWSER must be chromium or webkit');
  const trackDragOnly = process.env.SMARTSTAGE_TRACK_DRAG_ONLY === '1';
  assert(browserName === 'chromium' || trackDragOnly, 'WebKit uses the focused track-drag checks; the full fixture also exercises Chromium CDP touch controls');
  const browser = await ({chromium, webkit})[browserName].launch({ headless: true });
  const fixtureTrackRequests = () => requests.filter(item => item.listenerRole === 'admin' && item.path === '/api/playlist/volume');
  const trackDragObservations = [];
  const verifyMouseTrackDrag = async (page, range, {outside = false, refreshWhileHeld = false} = {}) => {
    await range.scrollIntoViewIfNeeded(); await range.focus();
    const node = await range.elementHandle(), box = await range.boundingBox();
    const before = {count:fixtureTrackRequests().length, revision:config.playlistRevision};
    await node.evaluate(range => {
      window.__trackPointerIds = [];
      range.addEventListener('pointerdown', event => window.__trackPointerIds.push(event.pointerId));
    });
    const gate = responseGate(); trackVolumeWriteGate = gate;
    const x = raw => box.x + 8 + (box.width - 16) * raw / 100;
    const descending = Number(await range.inputValue()) >= 60;
    await page.mouse.move(x(Number(await range.inputValue())), box.y + box.height / 2); await page.mouse.down();
    for (const raw of descending ? [65, 50, 35, 28] : [35, 50, 65, 72]) {
      await page.mouse.move(x(raw), box.y + box.height / 2, {steps:3}); await page.waitForTimeout(80);
      assert.equal(fixtureTrackRequests().length, before.count, 'A held mouse drag never saves an intermediate track value');
    }
    await page.waitForTimeout(300);
    let raw = Number(await range.inputValue());
    const heldCapture = await node.evaluate(range => window.__trackPointerIds.some(id => range.hasPointerCapture(id)));
    const observation = {releaseOutside:outside, heldPreviewRaw:raw, heldWrites:fixtureTrackRequests().length - before.count, heldRevisionDelta:config.playlistRevision - before.revision, heldCapture};
    trackDragObservations.push(observation);
    assert(descending ? raw >= 22 && raw <= 34 : raw >= 66 && raw <= 78, `Real mouse dragging previews the selected native range value (actual ${raw}, expected near ${descending ? 28 : 72}; saves while held ${fixtureTrackRequests().length - before.count}; capture ${heldCapture})`);
    assert.equal(await range.getAttribute('tabindex'), '0', 'Track ranges explicitly support mouse focus on Mac');
    assert.equal(fixtureTrackRequests().length, before.count, 'A stationary held mouse never saves after the old 200ms deadline');
    assert.equal(config.playlistRevision, before.revision, 'A held drag does not advance the saved playlist revision');
    if (refreshWhileHeld) {
      state.revision++; broadcast();
      await page.evaluate(async () => { await refreshState(); await loadPlaylist(); });
      assert(await node.evaluate(range => range.isConnected && document.activeElement === range), 'State and playlist refresh preserve the active slider DOM and focus');
      assert.equal(Number(await range.inputValue()), raw, 'State and playlist refresh preserve the held preview');
      assert.equal(fixtureTrackRequests().length, before.count, 'Refreshing Admin cannot save a held drag');
    }
    if (outside) await page.mouse.move(x(descending ? 28 : 72), box.y + box.height + 35, {steps:3});
    raw = Number(await range.inputValue());
    const releasedAt = Date.now(); await page.mouse.up();
    await Promise.race([gate.received, page.waitForTimeout(1500).then(() => { throw new Error('Mouse release did not save the final track value'); })]);
    assert.equal(fixtureTrackRequests().length, before.count + 1, 'Mouse release sends exactly one track save');
    assert.equal(config.playlistRevision, before.revision + 1, 'Mouse release advances the playlist revision once');
    const write = fixtureTrackRequests().at(-1);
    assert.equal(write.body.volume, raw / 100, 'Mouse release saves the final preview');
    assert.equal(write.body.expectedRevision, before.revision, 'Mouse release uses the last confirmed playlist revision');
    assert(write.receivedAt - releasedAt < 180, 'Mouse release saves immediately');
    assert(await node.evaluate(range => window.__trackPointerIds.every(id => !range.hasPointerCapture(id))), 'Mouse release leaves no pointer capture on the slider');
    assert.equal(await range.evaluate(range => getComputedStyle(range).cursor), 'default', 'Track sliders use the standard cursor');
    const response = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.volume === raw / 100);
    gate.release(); assert.equal((await response).status(), 200);
    await page.waitForTimeout(40);
    const releasedValue = await range.inputValue(), releasedLabel = await range.getAttribute('aria-valuetext');
    for (const target of [10, 90, 25, 80]) await page.mouse.move(x(target), box.y + box.height / 2, {steps:3});
    await page.waitForTimeout(280);
    assert.equal(await range.inputValue(), releasedValue, 'Hover after release cannot continue the track drag');
    assert.equal(await range.getAttribute('aria-valuetext'), releasedLabel, 'Hover after release cannot change the track readout');
    assert.equal(fixtureTrackRequests().length, before.count + 1, 'Hover after release cannot send a second track save');
    assert(await node.evaluate(range => window.__trackPointerIds.every(id => !range.hasPointerCapture(id))), 'Hover after release cannot revive pointer capture');
    Object.assign(observation, {releasedRaw:raw, releasedWrites:fixtureTrackRequests().length - before.count, releasedRevisionDelta:config.playlistRevision - before.revision, expectedRevision:write.body.expectedRevision, releasedCapture:false, hoverChangedValue:false});
    await node.dispose(); return raw;
  };
  async function verifyCloudflareBrowser() {
    // Cloudflare browser checks use real page assets and HTTP fixture sessions.
    // The WebSocket wire is explicitly scripted, without a public tunnel or
    // native cloudflared process; Go integration tests cover the real server.
    const beforeCloudflareGateway = {...gateway}, beforeCloudflareLanguage = {...language};
    language = {mode:'system', effective:'en', system:'en'};
    gateway = {...gateway, mode:'cloudflare', status:'downloading', message:'Downloading the Cloudflare helper…', cloudflareAvailable:true, cloudflareReason:'', url:'https://saved-gateway.example/smartstage', hasToken:true, remoteURL:''};
    const cloudflareContext = await browser.newContext();
    const cloudflareAdmin = await cloudflareContext.newPage();
    cloudflareAdmin.on('pageerror', error => errors.push(error.message));
    await cloudflareAdmin.goto(adminBase + '/admin'); await cloudflareAdmin.locator('#connection.live').waitFor();
    await cloudflareAdmin.waitForFunction(() => document.getElementById('gateway-mode').value === 'cloudflare');
    assert.match(await cloudflareAdmin.locator('#gateway-status').textContent(), /Downloading/);
    assert.equal(await cloudflareAdmin.locator('#remote-connection-settings').evaluate(node => node.open), false);
    await cloudflareAdmin.locator('#remote-connection-settings > summary').click();
    assert.equal(await cloudflareAdmin.locator('#cloudflare-option').isDisabled(), false);
    assert.match(await cloudflareAdmin.locator('#connection-mode-hint').textContent(), /without an account/);
    await cloudflareAdmin.locator('#gateway-mode').selectOption('gateway');
    await cloudflareAdmin.locator('#gateway-url').fill('https://draft-gateway.example/smartstage');
    await cloudflareAdmin.locator('#gateway-token').fill(gatewayRegistrationToken);
    await cloudflareAdmin.locator('#gateway-mode').selectOption('cloudflare');
    await cloudflareAdmin.locator('#save-gateway').click();
    await cloudflareAdmin.waitForFunction(() => document.getElementById('gateway-message').textContent.startsWith('Saved.'));
    assert.deepEqual(requests.filter(item => item.path === '/api/gateway' && item.method === 'PUT').at(-1).body, {mode:'cloudflare'});
    assert.equal(gateway.url, 'https://saved-gateway.example/smartstage'); assert.equal(gateway.hasToken, true);
    await cloudflareAdmin.evaluate(() => loadGateway());
    await cloudflareAdmin.locator('#gateway-mode').selectOption('gateway');
    assert.equal(await cloudflareAdmin.locator('#gateway-url').inputValue(), 'https://draft-gateway.example/smartstage');
    assert.equal(await cloudflareAdmin.locator('#gateway-token').inputValue(), gatewayRegistrationToken, 'mode-only saves preserve an unsubmitted gateway secret in its draft');
    await cloudflareAdmin.locator('#gateway-mode').selectOption('lan');
    await cloudflareAdmin.locator('#save-gateway').click();
    await cloudflareAdmin.waitForFunction(() => document.getElementById('gateway-message').textContent.includes('restarting to enable local network'));
    assert.deepEqual(requests.filter(item => item.path === '/api/gateway' && item.method === 'PUT').at(-1).body, {mode:'lan'});
    await cloudflareAdmin.locator('#gateway-mode').selectOption('gateway');
    assert.equal(await cloudflareAdmin.locator('#gateway-url').inputValue(), 'https://draft-gateway.example/smartstage');
    assert.equal(await cloudflareAdmin.locator('#gateway-token').inputValue(), gatewayRegistrationToken);
    await cloudflareAdmin.locator('#gateway-mode').selectOption('cloudflare');
    await cloudflareAdmin.locator('#save-gateway').click();
    await cloudflareAdmin.waitForFunction(() => document.getElementById('gateway-message').textContent.includes('once Cloudflare connects'));
    for (const [status, message] of [['downloading','Downloading'], ['connecting','Creating a temporary HTTPS'], ['connected','Cloudflare connected.*New links may take a minute'], ['retrying','Retrying automatically']]) {
      gateway = {...gateway, status, message:'', remoteURL:status === 'connected' ? 'https://first-connection.trycloudflare.com/command#token=' + cloudflareToken : ''};
      await cloudflareAdmin.evaluate(() => loadGateway());
      assert.match(await cloudflareAdmin.locator('#gateway-status').textContent(), new RegExp(message));
      assert.equal(await cloudflareAdmin.locator('#remote-ready').isVisible(), status === 'connected');
      if (status === 'connected') {
        assert.equal(await cloudflareAdmin.locator('#remote-url').textContent(), gateway.remoteURL);
        assert.equal(await cloudflareAdmin.locator('#remote-code-row').isVisible(), false);
        assert.match(await cloudflareAdmin.locator('#remote-guidance').textContent(), /No Cloudflare account/);
        assert.equal(await cloudflareAdmin.locator('#remote-qr').getAttribute('src'), '/api/remote-control/qr?index=0');
      } else assert.equal(await cloudflareAdmin.locator('#remote-url').getAttribute('href'), null);
    }
    const timeoutNotice = 'The last Cloudflare connection attempt timed out. Smart Stage is retrying automatically. If this continues, try another network or choose Public gateway or Local network.';
    const italianTimeoutNotice = 'L’ultimo tentativo di connessione a Cloudflare è scaduto. Smart Stage riprova automaticamente. Se il problema persiste, prova un’altra rete oppure scegli Gateway pubblico o Rete locale.';
    const commandsBeforeTimeout = commands.length;
    const settingsWritesBeforeTimeout = requests.filter(item => item.path === '/api/gateway' && item.method === 'PUT').length;
    await cloudflareAdmin.locator('#remote-connection-settings > summary').click();
    for (const status of ['error', 'connecting', 'downloading']) {
      gateway = {...gateway, status, message:timeoutNotice, remoteURL:''};
      await cloudflareAdmin.evaluate(() => loadGateway());
      await cloudflareAdmin.waitForFunction(({status, notice}) => gateway?.status === status && document.getElementById('gateway-status').textContent.includes(notice), {status, notice:timeoutNotice});
      assert.equal(await cloudflareAdmin.locator('#remote-connection-settings').evaluate(node => node.open), false, 'retry status polling keeps connection settings collapsed');
      assert.equal(await cloudflareAdmin.locator('#gateway-status').isVisible(), true, 'the previous timeout remains visible outside connection settings during retries');
      assert.equal(await cloudflareAdmin.locator('#remote-url').getAttribute('href'), null, 'a failed attempt cannot advertise an obsolete remote link');
      assert.equal(await cloudflareAdmin.locator('#remote-qr').getAttribute('src'), null);
      assert.equal(await cloudflareAdmin.locator('#connection.live').count(), 1, 'Cloudflare failure does not disconnect local Admin SSE');
      assert.equal(await cloudflareAdmin.locator('#stop').isDisabled(), false, 'local STOP remains usable while the remote helper retries');
    }
    await cloudflareAdmin.locator('#language-mode').selectOption('it');
    await cloudflareAdmin.waitForFunction(() => document.documentElement.lang === 'it');
    assert((await cloudflareAdmin.locator('#gateway-status').textContent()).includes(italianTimeoutNotice));
    gateway = {...gateway, status:'connecting'};
    await cloudflareAdmin.evaluate(() => loadGateway());
    await cloudflareAdmin.waitForFunction(notice => gateway?.status === 'connecting' && document.getElementById('gateway-status').textContent.includes(notice), italianTimeoutNotice);
    assert.equal(await cloudflareAdmin.locator('#gateway-url').inputValue(), 'https://draft-gateway.example/smartstage');
    assert.equal(await cloudflareAdmin.locator('#gateway-token').inputValue(), gatewayRegistrationToken, 'timeout notices and language changes preserve an unsubmitted gateway draft');
    await cloudflareAdmin.locator('#language-mode').selectOption('en');
    await cloudflareAdmin.waitForFunction(() => document.documentElement.lang === 'en');
    gateway = {...gateway, status:'connected', message:'Cloudflare connected. Local network remote access is disabled.', remoteURL:'https://recovered-connection.trycloudflare.com/command#token=' + cloudflareToken};
    await cloudflareAdmin.evaluate(() => loadGateway());
    await cloudflareAdmin.waitForFunction(() => gateway?.status === 'connected' && !document.getElementById('remote-ready').hidden);
    assert.equal((await cloudflareAdmin.locator('#gateway-status').textContent()).includes(timeoutNotice), false, 'successful connection clears the previous timeout');
    assert.equal(await cloudflareAdmin.locator('#remote-url').textContent(), gateway.remoteURL);
    gateway = {...gateway, status:'error', message:timeoutNotice, remoteURL:''};
    await cloudflareAdmin.evaluate(() => loadGateway());
    await cloudflareAdmin.waitForFunction(notice => document.getElementById('gateway-status').textContent.includes(notice), timeoutNotice);
    await cloudflareAdmin.locator('#remote-connection-settings > summary').click();
    const manualReconnect = cloudflareAdmin.waitForResponse(response => response.url().endsWith('/api/gateway/reconnect'));
    await cloudflareAdmin.locator('#reconnect-gateway').click(); assert.equal((await manualReconnect).status(), 200);
    await cloudflareAdmin.waitForFunction(() => gateway?.status === 'connecting' && !document.getElementById('reconnect-gateway').disabled);
    assert.equal((await cloudflareAdmin.locator('#gateway-status').textContent()).includes(timeoutNotice), false, 'explicit reconnect starts with a fresh connection notice');
    assert.equal(commands.length, commandsBeforeTimeout, 'helper failure, retry and localization never send playback commands');
    assert.equal(requests.filter(item => item.path === '/api/gateway' && item.method === 'PUT').length, settingsWritesBeforeTimeout, 'helper failures never switch connection modes automatically');
    assert.equal(await cloudflareAdmin.locator('#gateway-mode').inputValue(), 'cloudflare');
    const armReason = 'Cloudflare is unavailable on Windows ARM64 because Cloudflare does not publish a native cloudflared helper for this platform. Choose Public gateway or Local network.';
    gateway = {...gateway, status:'unavailable', cloudflareAvailable:false, cloudflareReason:armReason};
    await cloudflareAdmin.evaluate(() => loadGateway());
    await cloudflareAdmin.waitForFunction(() => document.getElementById('cloudflare-option').disabled);
    assert.deepEqual(await cloudflareAdmin.evaluate(() => ({disabled:document.getElementById('cloudflare-option').disabled, available:gateway?.cloudflareAvailable})), {disabled:true, available:false});
    assert.equal(await cloudflareAdmin.locator('#save-gateway').isDisabled(), true);
    assert.equal(await cloudflareAdmin.locator('#cloudflare-unavailable').textContent(), armReason);
    await cloudflareAdmin.locator('#language-mode').selectOption('it');
    await cloudflareAdmin.waitForFunction(() => document.documentElement.lang === 'it');
    assert.match(await cloudflareAdmin.locator('#cloudflare-unavailable').textContent(), /Windows ARM64.*non pubblica.*nativo/);
    assert.equal(await cloudflareAdmin.locator('#cloudflare-option').textContent(), 'Cloudflare (link HTTPS temporaneo)');
    await cloudflareAdmin.screenshot({path:path.join(output, 'cloudflare-unavailable-it.png')});
    await cloudflareAdmin.locator('#gateway-mode').selectOption('gateway');
    assert.equal(await cloudflareAdmin.locator('#gateway-token').inputValue(), gatewayRegistrationToken, 'language and capability updates preserve gateway drafts');
    assert.equal(await cloudflareAdmin.locator('#save-gateway').isDisabled(), false);
    gateway = {...gateway, mode:'cloudflare', status:'connected', message:'', cloudflareAvailable:true, cloudflareReason:'', remoteURL:'https://new-connection.trycloudflare.com/command#token=' + cloudflareToken};
    const socketPage = await cloudflareContext.newPage(); socketPage.on('pageerror', error => errors.push(error.message));
    const socketAttempts = [], socketFrames = [], socketURLs = [];
    let currentSocket, socketFailures = 0;
    await socketPage.addInitScript(() => {
      window.__unexpectedEventSource = 0;
      window.EventSource = class {constructor() {window.__unexpectedEventSource++; throw new Error('Cloudflare must use WebSocket live status');}};
    });
    await socketPage.routeWebSocket('**/api/ws', socket => {
      currentSocket = socket; socketURLs.push(socket.url());
      socket.onMessage(message => {
        socketFrames.push(JSON.parse(String(message))); socketAttempts.push(Date.now());
        if (socketFailures > 0) { socketFailures--; void socket.close({code:1013, reason:'temporary fixture disconnect'}); }
        else socket.send(JSON.stringify({type:'state', state}));
      });
    });
    const beforeSocketRequests = requests.length;
    await socketPage.goto(commandBase + '/command#token=' + cloudflareToken); await socketPage.locator('#connection.live').waitFor();
    assert.equal(await socketPage.locator('#pair-key').getAttribute('maxlength'), '64');
    assert.equal(await socketPage.locator('#pair-key').getAttribute('pattern'), '[0-9a-fA-F]{64}');
    assert.deepEqual(socketFrames[0], {type:'authenticate', csrfToken:'test-csrf'});
    assert.equal(await socketPage.evaluate(() => window.__unexpectedEventSource), 0);
    assert.equal(await socketPage.evaluate(() => location.hash), '');
    assert.equal(await socketPage.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert(socketURLs.every(url => url === commandBase.replace(/^http/, 'ws') + '/api/ws'), 'WebSocket URLs contain no access key or CSRF token');
    assert.equal(requests.slice(beforeSocketRequests).some(item => item.path === '/api/events'), false);
    const beforeSocketPlay = commands.filter(item => item.path === '/api/play').length;
    const socketPlayResponse = socketPage.waitForResponse(response => response.url().endsWith('/api/play'));
    await socketPage.locator('.cue:not(:disabled)').first().click(); assert.equal((await socketPlayResponse).status(), 202);
    currentSocket.send(JSON.stringify({type:'state', state}));
    assert.equal(commands.filter(item => item.path === '/api/play').length, beforeSocketPlay + 1, 'commands remain independent HTTP requests');
    const beforeRetryStateGets = stateGets;
    socketFailures = 2; await currentSocket.close({code:1013, reason:'temporary fixture disconnect'});
    await socketPage.locator('#connection.stale').waitFor();
    assert.equal(await socketPage.locator('.cue').first().isDisabled(), true);
    const stopWhileDisconnected = socketPage.waitForResponse(response => response.url().endsWith('/api/stop'));
    await socketPage.locator('#stop').click(); assert.equal((await stopWhileDisconnected).status(), 202, 'STOP can use HTTP while live status reconnects');
    await socketPage.locator('#connection.live').waitFor({timeout:12000});
    assert.equal(socketAttempts.length, 4);
    assert(socketAttempts[2] - socketAttempts[1] >= 900, 'second retry backs off to one second');
    assert(socketAttempts[3] - socketAttempts[2] >= 1900, 'third retry backs off to two seconds');
    assert(stateGets >= beforeRetryStateGets + 3, 'each retry validates its HTTP session');
    assert.equal(commands.filter(item => item.path === '/api/play').length, beforeSocketPlay + 1, 'live reconnect never replays a command');
    await socketPage.evaluate(() => {lastSeen=Date.now()-19000; connection(false);});
    currentSocket.send(JSON.stringify({type:'heartbeat'})); await socketPage.locator('#connection.live').waitFor();
    await currentSocket.close({code:4403, reason:'fixture invalid CSRF'});
    await socketPage.locator('#pairing').waitFor({state:'visible'});
    const attemptsAfterAuthFailure = socketAttempts.length; await socketPage.waitForTimeout(650);
    assert.equal(socketAttempts.length, attemptsAfterAuthFailure, 'authorization close requires pairing instead of reconnecting');
    await socketPage.locator('#pair-key').fill(cloudflareToken); await socketPage.locator('#pair-form button[type=submit]').click();
    await socketPage.locator('#connection.live').waitFor();
    const commandCookie = (await cloudflareContext.cookies()).find(cookie => cookie.name === 'smartstage_command_session');
    sessions.delete(commandCookie.value);
    await currentSocket.close({code:1013, reason:'fixture expired session before upgrade'});
    await socketPage.locator('#pairing').waitFor({state:'visible'});
    const attemptsAfterMissingSession = socketAttempts.length; await socketPage.waitForTimeout(650);
    assert.equal(socketAttempts.length, attemptsAfterMissingSession, 'an HTTP 401 on retry stops the WebSocket loop');
    assert.equal(await socketPage.evaluate(() => window.__unexpectedEventSource), 0);
    assert(socketFrames.every(frame => frame.type === 'authenticate'), 'live status socket never carries playback commands');
    await cloudflareContext.close(); gateway = beforeCloudflareGateway; language = beforeCloudflareLanguage;
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'cloudflare-browser.json'), JSON.stringify({passed:true, modeOnlySavesPreserveDraftsAndCredentials:true, englishItalianUnavailableCapability:true, timeoutNoticeEnglishItalianAcrossRetryAndRecovery:true, localAdminRemainsAvailableDuringHelperFailure:true, temporaryLinkAndQR:true, websocketStatusAndHTTPCommands:true, websocketBackoffHeartbeatAndSessionRecovery:true, websocketWireScripted:true, publicTunnelVerified:false}, null, 2));
  }
  try {
    if (process.env.SMARTSTAGE_CLOUDFLARE_ONLY === '1') { await verifyCloudflareBrowser(); console.log('Cloudflare browser checks passed.'); return; }
    if (trackDragOnly) {
      const context = await browser.newContext({viewport:{width:1280, height:900}});
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      await page.goto(adminBase + '/admin?desktop=macos'); await page.locator('#connection.live').waitFor();
      const range = page.locator('#track-volume-cue-0'); await range.waitFor();
      await verifyMouseTrackDrag(page, range, {refreshWhileHeld:true});
      await verifyMouseTrackDrag(page, range, {outside:true, refreshWhileHeld:true});
      // An older accepted save cannot release a newer pointer gesture or drain
      // its draft. The queued value uses the acknowledged revision on release.
      const firstSave = responseGate({broadcast:false}); trackVolumeWriteGate = firstSave;
      const before = {count:fixtureTrackRequests().length, revision:config.playlistRevision};
      await range.fill('40'); await firstSave.received;
      assert.equal(await range.isDisabled(), false, 'A track remains adjustable while its previous save is pending');
      const box = await range.boundingBox(), x = raw => box.x + 8 + (box.width - 16) * raw / 100;
      await page.mouse.move(x(40), box.y + box.height / 2); await page.mouse.down();
      await page.mouse.move(x(85), box.y + box.height / 2, {steps:5}); await page.waitForTimeout(300);
      const finalRaw = Number(await range.inputValue());
      const firstResponse = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.volume === .4);
      firstSave.release(); await firstResponse; await page.waitForTimeout(280);
      assert.equal(fixtureTrackRequests().length, before.count + 1, 'Acknowledging an earlier save does not flush a stationary held drag');
      assert.equal(Number(await range.inputValue()), finalRaw, 'An older acknowledgement does not replace the held preview');
      const finalSave = responseGate(); trackVolumeWriteGate = finalSave;
      await page.mouse.up(); await finalSave.received;
      assert.equal(fixtureTrackRequests().at(-1).body.volume, finalRaw / 100);
      assert.equal(fixtureTrackRequests().at(-1).body.expectedRevision, before.revision + 1);
      const finalResponse = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.volume === finalRaw / 100);
      finalSave.release(); await finalResponse;
      await range.dispatchEvent('change'); await page.locator('#language-mode').focus(); await page.waitForTimeout(280);
      assert.equal(fixtureTrackRequests().length, before.count + 2, 'Release, native change and blur save the latest pending value once');
      assert.equal(config.playlistRevision, before.revision + 2, 'Two meaningful accepted targets advance exactly two revisions');
      await range.focus(); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(300);
      assert.equal(fixtureTrackRequests().length, before.count + 2, 'A held keyboard adjustment does not save after 200ms');
      const keyboardRaw = Number(await range.inputValue());
      const keyboardResponse = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.volume === keyboardRaw / 100);
      await page.keyboard.up('ArrowLeft'); assert.equal((await keyboardResponse).status(), 200);
      await page.waitForTimeout(240);
      assert.equal(fixtureTrackRequests().length, before.count + 3, 'Keyboard release remains accessible and saves once');
      const savedRaw = await range.inputValue(), abortBefore = fixtureTrackRequests().length;
      await range.scrollIntoViewIfNeeded();
      const abortBox = await range.boundingBox(), abortX = raw => abortBox.x + 8 + (abortBox.width - 16) * raw / 100;
      await page.mouse.move(abortX(Number(savedRaw)), abortBox.y + abortBox.height / 2); await page.mouse.down();
      await page.mouse.move(abortX(20), abortBox.y + abortBox.height / 2, {steps:4});
      assert.notEqual(await range.inputValue(), savedRaw, 'The cancelled gesture begins with a real native thumb drag');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.mouse.move(5, 5);
      assert.equal(await range.inputValue(), savedRaw, 'An aborted native drag cannot keep moving while the physical mouse button is still held');
      assert.equal(fixtureTrackRequests().length, abortBefore, 'Moving after cancellation cannot save the held gesture');
      await page.mouse.up();
      for (const target of [90, 10, 60]) await page.mouse.move(abortX(target), abortBox.y + abortBox.height / 2, {steps:4});
      await page.waitForTimeout(300);
      assert.equal(await range.inputValue(), savedRaw, 'Window blur cancels native range tracking and restores the saved level through release and hover');
      assert.equal(fixtureTrackRequests().length, abortBefore, 'A cancelled native drag cannot create a delayed fallback save');
      // A cancelled second gesture must keep an earlier released target that
      // is waiting for another cue's acknowledged playlist revision.
      const otherRange = page.locator('#track-volume-cue-1');
      assert.notEqual(await otherRange.inputValue(), '60', 'The queued-cue fixture starts at a distinct saved level');
      const queueBefore = {count:fixtureTrackRequests().length, revision:config.playlistRevision};
      const queueFirst = responseGate({broadcast:false}); trackVolumeWriteGate = queueFirst;
      await range.fill('40'); await queueFirst.received;
      await otherRange.fill('60');
      await otherRange.scrollIntoViewIfNeeded();
      const otherBox = await otherRange.boundingBox(), otherX = raw => otherBox.x + 8 + (otherBox.width - 16) * raw / 100;
      await page.mouse.move(otherX(60), otherBox.y + otherBox.height / 2); await page.mouse.down();
      await page.mouse.move(otherX(80), otherBox.y + otherBox.height / 2, {steps:4});
      assert(Number(await otherRange.inputValue()) >= 74, 'A second real gesture changes the earlier released preview');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.mouse.move(5, 5); await page.mouse.up();
      assert.equal(await otherRange.inputValue(), '60', 'Cancelling a newer gesture restores the earlier released target');
      const queueSecond = responseGate(); trackVolumeWriteGate = queueSecond;
      const queueFirstResponse = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.cueId === 'cue-0' && response.request().postDataJSON()?.volume === .4);
      queueFirst.release(); await queueFirstResponse;
      await Promise.race([queueSecond.received, page.waitForTimeout(1500).then(() => { throw new Error('The previously released cue target was lost during cancellation'); })]);
      assert.equal(fixtureTrackRequests().at(-1).body.cueId, 'cue-1');
      assert.equal(fixtureTrackRequests().at(-1).body.volume, .6, 'The earlier released level survives cancellation of a later drag');
      assert.equal(fixtureTrackRequests().at(-1).body.expectedRevision, queueBefore.revision + 1);
      const queueSecondResponse = page.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.cueId === 'cue-1' && response.request().postDataJSON()?.volume === .6);
      queueSecond.release(); await queueSecondResponse; await page.waitForTimeout(280);
      assert.equal(fixtureTrackRequests().length, queueBefore.count + 2, 'The first cue and earlier released second cue each save once');
      assert.equal(config.playlistRevision, queueBefore.revision + 2);
      assert.equal(await otherRange.inputValue(), '60');
      await page.mouse.move(otherX(60), otherBox.y + otherBox.height / 2); await page.mouse.down({button:'right'});
      await page.mouse.move(otherX(15), otherBox.y + otherBox.height / 2, {steps:4}); await page.waitForTimeout(260);
      await page.mouse.up({button:'right'});
      assert.equal(await otherRange.inputValue(), '60', 'A secondary mouse button cannot adjust the track slider');
      assert.equal(fixtureTrackRequests().length, queueBefore.count + 2, 'A secondary mouse button cannot save track volume');
      assert.deepEqual(errors, []);
      fs.writeFileSync(path.join(output, `track-drag-${browserName}.json`), JSON.stringify({passed:true, browser:browserName, browserVersion:await browser.version(), mouseDrags:trackDragObservations, heldDragAndStationaryHoldDoNotSave:true, insideAndOutsideReleaseSaveOnce:true, hoverAfterReleaseDoesNotChangeValue:true, releasedPointerCapture:false, stateAndPlaylistRefreshPreserveDOMFocusAndDraft:true, earlierAcknowledgementPreservesHeldDraft:true, latestReleasedTargetUsesAcknowledgedRevision:true, unchangedReleaseChangeBlurDoNotWriteAgain:true, heldKeyboardAdjustmentSavesOnRelease:true, cancelledNativeDragRestoresSavedValueWithoutDelayedWrite:true, cancelledNewGesturePreservesEarlierReleasedCueTarget:true, secondaryMouseButtonDoesNotAdjustOrSave:true, nativeMacWebViewVerified:false}, null, 2));
      console.log(`${browserName} track mouse drag checks passed: held drag, stationary hold, release inside/outside, hover, capture, DOM and focus.`);
      await context.close(); return;
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const nativeFetch = window.fetch;
      window.fetch = (...args) => { if (args[0] === '/api/pair') window.__pairingHash = location.hash; return nativeFetch(...args); };
    });
    await page.goto(commandBase + '/command#token=' + token);
    await page.locator('#connection.live').waitFor();
    assert.equal(await page.evaluate(() => location.hash), '', 'shared token must be removed from the address bar');
    assert.equal(await page.evaluate(() => window.__pairingHash), '', 'token fragment must be consumed before the pairing request');
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0, 'token must not be retained in browser storage');
    assert.equal(await page.locator('#pairing').isVisible(), false, 'valid shared link connects without manual pairing');
    assert.equal(await page.locator('a[href="/admin"]').count(), 0, 'remote UI must not offer Admin');
    assert.equal(await page.locator('.cue').count(), 4);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('#cue-grid img').count(), 0);
    assert.equal(await page.locator('#page-title').isVisible(), false, 'remote control omits the Admin title and eyebrow block');
    assert.equal(await page.locator('#quit-app').isVisible(), false, 'Quit is only offered in local Admin');
    assert.equal(await page.locator('.transport #logout').count(), 1, 'Disconnect belongs in the fixed transport');
    assert((await page.locator('#logout').boundingBox()).height <= 32, 'Disconnect remains a small secondary control');
    await page.locator('#remote-stage').click();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'true');
    assert.deepEqual(requests.filter(r => r.path === '/api/stage-output').at(-1).body, { enabled: true });
    assert.equal(requests.filter(r => r.path === '/api/stage-output').at(-1).listenerRole, 'command', 'remote Stage uses the authenticated command listener');
    state.state = 'playing'; state.activeCueId = 'cue-0'; state.revision++; broadcast();
    await page.locator('.cue.active').waitFor();
    assert.equal(await page.locator('#remote-stage').isDisabled(), false, 'an enabled stage can be closed during playback');
    await page.locator('#remote-stage').click();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'false');
    assert.deepEqual(requests.filter(r => r.path === '/api/stage-output').at(-1).body, { enabled: false });
    assert.equal(state.state, 'playing', 'closing the stage does not stop foreground music');
    assert.equal(state.activeCueId, 'cue-0');
    await page.locator('#remote-stage').click();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'true');
    assert.equal(state.activeCueId, 'cue-0', 'stage can reopen while music continues');
    state.state = 'stopped'; state.activeCueId = ''; state.revision++; broadcast();
    state.stageEnabled = true; state.state = 'playing'; state.revision++; broadcast();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'true');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'false');
    assert.equal(state.state, 'stopped', 'Escape in remote control stops playback and closes the stage');
    const beforeReloadPairs = requests.filter(r => r.path === '/api/pair').length;
    await page.reload(); await page.locator('#connection.live').waitFor();
    assert.equal(requests.filter(r => r.path === '/api/pair').length, beforeReloadPairs, 'valid cookie resumes without the numeric token');
    holdPlay = true;
    await page.locator('.cue').nth(0).tap();
    await page.locator('#stop').tap();
    await page.waitForTimeout(750);
    assert.equal(commands.filter(c => c.path === '/api/play').length, 1, 'one tap must send one PLAY');
    assert.equal(commands.filter(c => c.path === '/api/stop').length, 1, 'STOP must remain active during a pending PLAY');
    assert.equal(await page.locator('.cue.active').count(), 0, 'HTTP acceptance must not impersonate native playing');
    state.state = 'playing'; state.activeCueId = 'cue-1'; state.revision++; broadcast();
    await page.locator('.cue.active').waitFor();
    assert.equal(await page.locator('.cue.active .cue-title').textContent(), labels[1]);
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size); await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const bounds = await page.locator('#stop').boundingBox();
      assert(bounds && bounds.y >= 0 && bounds.y + bounds.height <= size.height, 'STOP must remain in the viewport');
      for (const selector of ['#remote-stage', '#logout']) {
        const control = await page.locator(selector).boundingBox();
        assert(control && control.y >= 0 && control.y + control.height <= size.height, `${selector} must remain in the fixed top bar`);
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `horizontal overflow at ${size.width}`);
      await page.evaluate(() => scrollTo(0, 0));
      const gap = await page.evaluate(() => document.getElementById('cue-grid').getBoundingClientRect().top - document.querySelector('.transport').getBoundingClientRect().bottom);
      assert(gap >= 12 && gap <= 20, `remote cues must sit directly below the header at ${size.width}px (gap ${gap})`);
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: path.join(output, 'command-phone.png'), fullPage: true });
    const beforeGap = stateGets; state.revision += 5; broadcast(); await page.waitForTimeout(150);
    assert(stateGets > beforeGap, 'revision gap must fetch authoritative state');
    await context.setOffline(true); await page.waitForTimeout(200);
    await page.locator('#stop').tap();
    await page.waitForFunction(() => document.getElementById('notice').textContent.includes('unconfirmed'));
    assert.equal(await page.locator('#notice.error').isVisible(), true, 'critical remote errors remain visible');
    assert.equal(await page.locator('#notice').getAttribute('aria-live'), 'polite');
    assert(await page.locator('.cue').first().isDisabled(), 'disconnected cue activation must be disabled');
    const playCount = commands.filter(c => c.path === '/api/play').length;
    await context.setOffline(false); await page.waitForTimeout(1000);
    assert.equal(commands.filter(c => c.path === '/api/play').length, playCount, 'reconnect must not replay PLAY');
    await page.locator('#logout').click(); await page.locator('#pairing').waitFor();
    assert.equal(requests.filter(r => r.path === '/api/pair').length, beforeReloadPairs, 'logout cannot silently reuse a URL token');
    await page.locator('#pair-key').fill(token); await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.locator('#connection.live').waitFor();
    assert.equal(await page.locator('#pair-key').inputValue(), '', 'manual code is cleared after submission');

    gateway = { mode: 'gateway', url: '', hasToken: false, status: 'unconfigured', message: '', remoteURL: '', cloudflareAvailable:false, cloudflareReason:'Cloudflare remote control is unavailable on this host.', cloudflareVersion:'test-version' };
    const freshAdmin = await browser.newPage(); freshAdmin.on('pageerror', e => errors.push(e.message));
    await freshAdmin.goto(adminBase + '/admin');
    await freshAdmin.waitForFunction(() => document.getElementById('gateway-status').textContent.includes('Configure your gateway URL'));
    assert.equal(await freshAdmin.locator('#gateway-mode').inputValue(), 'gateway', 'unsupported hosts without saved settings select the public gateway fallback');
    assert.equal(await freshAdmin.locator('#remote-ready').isVisible(), false, 'unconfigured gateway mode does not advertise a LAN fallback');
    assert.equal(await freshAdmin.locator('#remote-connection-settings').evaluate(node => node.open), false, 'connection settings start collapsed');
    assert.equal(await freshAdmin.locator('#gateway-fields').isVisible(), false);
    assert.equal(await freshAdmin.locator('#gateway-status').isVisible(), true, 'connection status remains visible outside settings');
    assert.equal(await freshAdmin.locator('#lan-firewall-guidance').isVisible(), false);
    assert.equal(requests.some(r => r.path === '/api/gateway' && r.body.mode), false, 'loading Admin never opts into LAN automatically');
    await freshAdmin.locator('#remote-connection-settings > summary').click();
    await freshAdmin.locator('#gateway-mode').selectOption('lan');
    assert.equal(await freshAdmin.locator('#lan-firewall-guidance').isVisible(), false, 'an unsaved LAN draft does not advertise an active LAN firewall flow');
    await freshAdmin.locator('#save-gateway').click();
    await freshAdmin.waitForFunction(() => document.getElementById('gateway-message').textContent.includes('restarting to enable local network'));
    assert.deepEqual(requests.filter(r => r.path === '/api/gateway' && r.body.mode).at(-1).body, { mode: 'lan' });
    await freshAdmin.close(); gateway.restart = false;

    // The final validation event can arrive while an earlier playlist-cache
    // read is still in flight. No later state event is guaranteed on an idle
    // host, so Admin must drain that pending refresh without losing drafts.
    for (const failOlderSnapshot of [false, true]) {
      const readyVideoCache = structuredClone(config.cues[1].cache);
      config.cues[1].cache = { status: 'unchecked', media: { kind: '', duration: 0 } };
      state.cues[1].kind = ''; state.cues[1].validation = 'unchecked';
      state.revision++; broadcast();
      const validationAdmin = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      validationAdmin.on('pageerror', error => errors.push(error.message));
      await validationAdmin.goto(adminBase + '/admin');
      await validationAdmin.waitForFunction(() => playlist && !validationRefresh && !playlistRefresh);
      await validationAdmin.locator('#audio-fade-enabled').check();
      await validationAdmin.locator('#audio-fade-seconds').fill('2.7');
      await validationAdmin.locator('#visual-fade-enabled').check();
      await validationAdmin.locator('#visual-fade-seconds').fill('4.1');
      const validationDraft = validationAdmin.getByRole('textbox', { name: 'Label for cue 2', exact: true });
      await validationDraft.fill('Unsaved label survives validation');
      const validationInput = await validationDraft.elementHandle();
      const writesBeforeValidation = requests.filter(request => ['/api/playlist', '/api/stage-settings'].includes(request.path) && request.body.expectedRevision).length;
      let releaseValidationRead, validationReadEntered;
      const validationReadStarted = new Promise(resolve => { validationReadEntered = resolve; });
      playlistReadGate = { fail: failOlderSnapshot, entered: validationReadEntered, released: new Promise(resolve => { releaseValidationRead = resolve; }) };
      config.cues[1].cache.status = 'checking'; state.cues[1].validation = 'checking';
      state.validationJob = { running: true, completed: 0, total: state.cues.length };
      state.revision++; broadcast();
      await validationReadStarted;
      config.cues[1].cache = readyVideoCache;
      state.cues[1].kind = 'video'; state.cues[1].validation = 'ready';
      state.validationJob = { running: false, completed: state.cues.length, total: state.cues.length };
      state.revision++; broadcast();
      await validationAdmin.waitForFunction(() => state.cues[1].kind === 'video' && validationRefresh);
      releaseValidationRead();
      await validationAdmin.waitForFunction(() => !validationRefresh && playlist.cues[1].cache.media.kind === 'video' &&
        playlist.cues[1].cache.status === 'ready' && !playlistRows.get('cue-1').background.disabled, null, { timeout: 5000 });
      assert.equal(await validationAdmin.getByRole('checkbox', { name: 'Use cue 2 as a background button', exact: true }).isVisible(), true,
        'validation completion refreshes the background checkbox without waiting for another event');
      assert.equal(await validationDraft.inputValue(), 'Unsaved label survives validation');
      assert(await validationInput.evaluate(input => input === document.activeElement && input.isConnected), 'validation refresh preserves the focused label node');
      assert.equal(await validationAdmin.locator('#audio-fade-enabled').isChecked(), true);
      assert.equal(await validationAdmin.locator('#audio-fade-seconds').inputValue(), '2.7');
      assert.equal(await validationAdmin.locator('#visual-fade-enabled').isChecked(), true);
      assert.equal(await validationAdmin.locator('#visual-fade-seconds').inputValue(), '4.1');
      assert.equal(await validationAdmin.evaluate(() => stageSettingsDirty), true, 'validation refresh preserves unsaved Stage settings');
      assert.equal(requests.filter(request => ['/api/playlist', '/api/stage-settings'].includes(request.path) && request.body.expectedRevision).length,
        writesBeforeValidation, 'validation refresh never saves a draft');

      if (!failOlderSnapshot) {
        // An explicit reload may also return a captured pre-validation snapshot
        // after the last ready state event. It must refresh its derived cache.
        // Reload intentionally replaces forms, unlike the validation path above.
        config.cues[1].cache = { status: 'checking', media: { kind: '', duration: 0 } };
        let releasePlaylistLoad, playlistLoadEntered;
        const playlistLoadStarted = new Promise(resolve => { playlistLoadEntered = resolve; });
        playlistReadGate = { entered: playlistLoadEntered, released: new Promise(resolve => { releasePlaylistLoad = resolve; }) };
        const heldLoad = validationAdmin.evaluate(() => loadPlaylist(false));
        await playlistLoadStarted;
        config.cues[1].cache = readyVideoCache;
        state.revision++; broadcast();
        await validationAdmin.waitForFunction(revision => state.revision === revision && !validationRefresh, state.revision);
        releasePlaylistLoad(); await heldLoad;
        await validationAdmin.waitForFunction(() => !validationRefresh && !playlistRefresh &&
          playlist.cues[1].cache.media.kind === 'video' && playlist.cues[1].cache.status === 'ready' &&
          !playlistRows.get('cue-1').background.disabled, null, { timeout: 5000 });
      }
      await validationAdmin.close();
    }

    const admin = await browser.newPage({ viewport: { width: 1280, height: 900 }, hasTouch: false }); admin.on('pageerror', e => errors.push(e.message));
    await admin.setViewportSize({ width: 1280, height: 900 }); await admin.goto(adminBase + '/admin');
    await admin.locator('.playlist-row').first().waitFor(); await admin.locator('#remote-ready').waitFor();
    assert.equal(await admin.locator('#files-section, a[href="#files-section"]').count(), 0, 'Host files section and navigation are absent');
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false);
    const closedGatewayReads = requests.filter(r => r.path === '/api/gateway').length;
    await admin.evaluate(() => loadGateway());
    assert(requests.filter(r => r.path === '/api/gateway').length > closedGatewayReads, 'status still refreshes with settings collapsed');
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false, 'status refresh cannot open connection settings');
    assert.equal(await admin.locator('#remote-url').isVisible(), true, 'LAN link remains accessible while settings are collapsed');
    assert.equal(await admin.locator('#remote-qr').isVisible(), true);
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), true, 'saved LAN firewall instructions survive reload outside collapsed settings');
    assert.match(await admin.locator('#lan-firewall-guidance').textContent(), /Firewall.*Allow incoming connections/);
    assert.equal(await admin.locator('#pairing').isVisible(), false, 'local Admin opens automatically');
    assert.equal(await admin.locator('#logout').isVisible(), false, 'local Admin has no remote pairing logout');
    assert.equal(requests.find(r => r.path === '/api/local-session').origin, adminBase, 'Admin session request includes same-origin Origin');
    assert.equal(await admin.locator('.playlist-row').count(), 4);
    assert.equal(await admin.locator('#playlist img').count(), 0);
    assert.equal(await admin.locator('#audio-output option').count(), 2);
    await admin.waitForFunction(() => document.getElementById('gateway-status').textContent.includes('Local network'));
    assert.equal(await admin.locator('#gateway-mode').inputValue(), 'lan');
    assert.equal(await admin.locator('#gateway-fields').isVisible(), false);
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.locator('#gateway-mode').selectOption('gateway');
    await admin.locator('#gateway-url').fill('https://stage.example.com/smartstage');
    assert.equal(await admin.locator('#gateway-token').getAttribute('required'), '', 'first gateway setup still requires a token');
    await admin.locator('#gateway-token').fill(gatewayRegistrationToken);
    await admin.evaluate(() => loadGateway());
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), true, 'status refresh preserves an expanded settings form');
    assert.equal(await admin.locator('#gateway-mode').inputValue(), 'gateway', 'status polling preserves the unsaved connection mode');
    assert.equal(await admin.locator('#gateway-url').inputValue(), 'https://stage.example.com/smartstage');
    assert.equal(await admin.locator('#gateway-token').inputValue(), gatewayRegistrationToken, 'polling cannot overwrite a newly entered secret');
    gatewayFailSave = true;
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => document.getElementById('gateway-message').textContent.includes('Could not save'));
    assert.equal(await admin.locator('#gateway-token').inputValue(), '', 'a failed save clears the submitted gateway secret');
    assert.equal(await admin.evaluate(() => localStorage.length + sessionStorage.length), 0);
    gatewayFailSave = false;
    await admin.locator('#gateway-token').fill(gatewayRegistrationToken);
    gatewayDelay = 600;
    const staleGateway = admin.evaluate(() => loadGateway());
    await admin.waitForTimeout(50);
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => document.getElementById('gateway-message').textContent.startsWith('Saved.'));
    await staleGateway; gatewayDelay = 0;
    assert.equal(await admin.locator('#gateway-mode').inputValue(), 'gateway', 'an older LAN status response cannot revert a just-saved gateway');
    assert.equal(await admin.locator('#gateway-token').inputValue(), '');
    assert.match(await admin.locator('#gateway-token-hint').textContent(), /use the saved token with this URL/);
    assert.equal(await admin.locator('#remote-ready').isVisible(), false, 'connecting does not retain a stale LAN link or QR code');
    assert.match(await admin.locator('#remote-unavailable').textContent(), /gateway is not connected/);
    gateway = { ...gateway, status: 'connected', remoteURL: `https://stage.example.com${publicPrefix}/command#token=${gatewayRemoteToken}` };
    await admin.waitForFunction(expected => document.getElementById('remote-url').textContent === expected, gateway.remoteURL, { timeout: 7000 });
    assert.equal(await admin.locator('#remote-code-row').isVisible(), false, 'public links do not present a long key as an eight-digit LAN code');
    assert.equal(await admin.locator('#remote-qr').getAttribute('src'), '/api/remote-control/qr?index=0', 'QR generation remains local to Admin');
    assert.match(await admin.locator('#gateway-status').textContent(), /Local network remote access is disabled/);
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), false);
    assert.match(await admin.locator('#network-note-text').textContent(), /Keep awake/);
    assert.equal(await admin.locator('#gateway-token').inputValue(), '', 'status API never repopulates the registration secret');
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.evaluate(async () => { await loadGateway(); await loadRemoteControl(); });
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false);
    assert.equal(await admin.locator('#remote-url').isVisible(), true, 'public URL stays visible outside collapsed settings');
    assert.equal(await admin.locator('#remote-qr').isVisible(), true, 'public QR stays visible outside collapsed settings');
    assert.equal(await admin.locator('#gateway-status').isVisible(), true);
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => !document.getElementById('save-gateway').disabled);
    assert.equal(requests.filter(r => r.path === '/api/gateway' && r.body.mode).at(-1).body.token, undefined, 'blank token keeps the stored token without echoing it');
    gateway = { ...gateway, status: 'error', message: 'Connection interrupted.', remoteURL: '' };
    await admin.evaluate(() => loadGateway());
    assert.equal(await admin.locator('#remote-ready').isVisible(), false);
    assert.equal(await admin.locator('#remote-url').getAttribute('href'), null, 'a disconnected gateway removes its obsolete public link');
    assert.equal(await admin.locator('#remote-qr').getAttribute('src'), null);
    await admin.locator('#reconnect-gateway').click();
    await admin.waitForFunction(() => document.getElementById('gateway-message').textContent.startsWith('Reconnecting.'));
    assert.equal(requests.filter(r => r.path === '/api/gateway/reconnect').length, 1);
    gateway = { ...gateway, status: 'connected', remoteURL: `https://stage.example.com/smartstage/e/${'23'.repeat(16)}/command#token=${gatewayRemoteToken}`, message: '' };
    await admin.evaluate(() => loadGateway());
    assert.equal(await admin.locator('#remote-url').textContent(), gateway.remoteURL, 'reconnection replaces the endpoint URL');
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.locator('#remote-section').scrollIntoViewIfNeeded();
    await admin.screenshot({ path: path.join(output, 'admin-public-gateway.png') });
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.locator('#gateway-url').fill('https://another.example.com/smartstage');
    assert.equal(await admin.locator('#gateway-token').getAttribute('required'), null, 'a stored token remains optional when the URL changes');
    assert.equal(await admin.locator('#gateway-token').inputValue(), '');
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => !document.getElementById('save-gateway').disabled);
    const urlOnlySave = requests.filter(r => r.path === '/api/gateway' && r.body.mode).at(-1).body;
    assert.equal(urlOnlySave.url, 'https://another.example.com/smartstage');
    assert.equal(urlOnlySave.token, undefined, 'URL-only save never reads or resends the stored secret through the browser');
    assert.equal(gateway.hasToken, true);
    await admin.reload();
    await admin.locator('#connection.live').waitFor();
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.waitForFunction(() => document.getElementById('gateway-url').value === 'https://another.example.com/smartstage');
    assert.equal(await admin.locator('#gateway-token').inputValue(), '', 'reload does not expose the preserved token');
    assert.equal(await admin.locator('#gateway-token').getAttribute('required'), null);
    const replacementToken = 'c3'.repeat(32);
    await admin.locator('#gateway-token').fill(replacementToken);
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => !document.getElementById('save-gateway').disabled);
    assert.equal(requests.filter(r => r.path === '/api/gateway' && r.body.mode).at(-1).body.token, replacementToken);
    assert.equal(await admin.locator('#gateway-token').inputValue(), '', 'replacement token is cleared after save');
    await admin.locator('#gateway-mode').selectOption('lan');
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), false, 'firewall instructions follow saved mode, not an unsaved selection');
    await admin.locator('#save-gateway').click();
    await admin.waitForFunction(() => document.getElementById('gateway-status').textContent.includes('Local network remote control is enabled'));
    await admin.locator('#remote-ready').waitFor();
    assert.equal(await admin.locator('#remote-url').textContent(), links[0].url);
    await admin.locator('#remote-connection-settings > summary').click();
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), true);
    await untilPresence();
    async function untilPresence() { await admin.waitForFunction(() => !document.getElementById('quit-app').disabled); assert(requests.some(r => r.path === '/api/admin-presence' && r.listenerRole === 'admin'), 'Admin establishes authenticated presence'); }
    assert.equal(await admin.locator('#choose-files').isVisible(), false, 'the native picker stays hidden until the desktop host is ready');
    const documentsBeforeChooserReady = adminDocumentLoads;
    adminCapabilities = { chooseFiles: true };
    await admin.evaluate(() => sendAdminPresence(true));
    await admin.locator('#choose-files').waitFor({ state: 'visible' });
    assert.equal(adminDocumentLoads, documentsBeforeChooserReady, 'a presence response refreshes native picker readiness without reloading Admin');
    assert.equal(await admin.locator('#choose-files').textContent(), 'Choose Media…');
    const beforeChooserImport = config.cues.length;
    nativeChooserImports = [{ path: "/Host/Show/Café's opening.mp4", kind: 'video' }];
    await admin.locator('#choose-files').click();
    await admin.waitForFunction(() => document.getElementById('file-drop-message').textContent.includes('Mac dialog'));
    assert.equal(requests.filter(r => r.path === '/api/choose-files').length, 1);
    await admin.waitForFunction(expected => document.querySelectorAll('.playlist-row').length === expected, beforeChooserImport + 1);
    assert.equal(config.cues.at(-1).path, "/Host/Show/Café's opening.mp4", 'native chooser import keeps the original host path in the authoritative playlist');
    adminCapabilities = { chooseFiles: false }; await admin.evaluate(() => refreshState());
    assert.equal(await admin.locator('#choose-files').isVisible(), false, 'unsupported hosts never show a nonworking native-picker button');
    assert.equal(await admin.locator('#media-path-settings').isVisible(), true, 'standalone browsers retain original-path import');
    assert.equal(await admin.locator('#media-path-settings').evaluate(node => node.open), false, 'path import is compact by default');
    await admin.locator('#media-path-settings > summary').click();
    const beforePathWrites = requests.filter(r => r.path === '/api/playlist' && r.body.cues).length;
    await admin.locator('#media-paths').fill('relative.wav');
    await admin.locator('#add-media-paths').click();
    assert.match(await admin.locator('#file-drop-message').textContent(), /absolute file paths/);
    assert.equal(requests.filter(r => r.path === '/api/playlist' && r.body.cues).length, beforePathWrites, 'relative paths are not invented or submitted');
    const pathDraft = '"/Host/Show/path-added.wav"\n"C:\\Show\\quoted media.wav"\n"/Host/Show/path-added.wav"';
    await admin.locator('#media-paths').fill(pathDraft);
    playlistFailSave = true;
    await admin.locator('#add-media-paths').click();
    await admin.waitForFunction(() => document.getElementById('file-drop-message').textContent.startsWith('The files were not added.'));
    assert.equal(await admin.locator('#media-paths').inputValue(), pathDraft, 'failed host-path import retains the draft for correction');
    playlistFailSave = false;
    const beforePathImport = config.cues.length;
    await admin.locator('#add-media-paths').click();
    await admin.waitForFunction(expected => document.querySelectorAll('.playlist-row').length === expected, beforePathImport + 2);
    assert.deepEqual(config.cues.slice(-2).map(cue => cue.path), ['/Host/Show/path-added.wav', 'C:\\Show\\quoted media.wav'], 'quoted original paths are preserved and duplicate lines add only one cue');
    await admin.waitForFunction(() => document.getElementById('media-paths').value === '');
    assert.equal(await admin.locator('#media-paths').inputValue(), '');
    assert.match(await admin.locator('#file-drop-message').textContent(), /Added 2 files.*Originals stay in place/);
    adminCapabilities = { chooseFiles: true }; await admin.evaluate(() => refreshState());
    assert.equal(await admin.locator('#media-path-settings').isVisible(), false, 'native chooser availability hides the fallback');
    assert.equal(requests.some(r => ['/api/files', '/api/inspect'].includes(r.path)), false, 'Admin does not browse host folders in the background');
    const playlistWritesBefore = requests.filter(r => r.path === '/api/playlist' && r.body.cues).length;
    await admin.evaluate(() => {
      const files = new DataTransfer(); files.items.add(new File(['example'], 'Finder opening.wav', { type: 'audio/wav' }));
      const drop = new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true });
      document.getElementById('playlist-drop').dispatchEvent(drop); window.__finderDropPrevented = drop.defaultPrevented;
    });
    assert.equal(await admin.evaluate(() => window.__finderDropPrevented), true, 'external file drops cannot navigate Admin away');
    assert.match(await admin.locator('#file-drop-message').textContent(), /Dock icon/);
    assert.equal(requests.filter(r => r.path === '/api/playlist' && r.body.cues).length, playlistWritesBefore, 'Finder drops are not uploaded or converted to invented local paths');
    await admin.evaluate(() => {
      const payload = new DataTransfer(); payload.setData('application/x-smartstage-host-files', '/untrusted/injected.mp4');
      document.getElementById('playlist-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: payload, bubbles: true, cancelable: true }));
    });
    assert.equal(requests.filter(r => r.path === '/api/playlist' && r.body.cues).length, playlistWritesBefore, 'a custom drag payload from another page cannot inject a path');
    assert.equal(requests.some(r => r.path === '/api/playlist/import'), false, 'native media selection never uploads file bytes');
    const firstColor = admin.getByRole('textbox', { name: 'Label for cue 1', exact: true });
    await admin.locator('.cue-color-controls input[type=color]').first().evaluate(input => { input.value = '#ffff00'; input.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.cue')).backgroundColor === 'rgb(255, 255, 0)');
    assert.equal(config.cues[0].color, '#ffff00', 'Admin color changes are saved in the playlist');
    assert.equal(await page.locator('.cue').first().evaluate(node => getComputedStyle(node).color), 'rgb(0, 0, 0)', 'bright cue backgrounds use dark text under the real content security policy');
    const expectedLabelRevision = config.playlistRevision + 1;
    await firstColor.fill('Opening music in yellow'); await firstColor.press('Tab');
    await admin.waitForFunction(revision => document.getElementById('playlist-revision').textContent.endsWith(`saved revision ${revision}`), expectedLabelRevision);
    assert.equal(config.cues[0].color, '#ffff00', 'unrelated label saves preserve cue colors');
    state.cues[0].color = '#111111'; state.revision++; broadcast();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.cue')).backgroundColor === 'rgb(17, 17, 17)');
    assert.equal(await page.locator('.cue').first().evaluate(node => getComputedStyle(node).color), 'rgb(255, 255, 255)', 'dark cue backgrounds use light text after a state event');
    state.cues[1].color = '#ffff00'; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('.cue.active')?.classList.contains('custom-color'));
    assert.equal(await page.locator('.cue.active').evaluate(node => getComputedStyle(node).outlineStyle), 'solid', 'active colored cues retain a visible outline');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: path.join(output, 'command-colors-phone.png'), fullPage: true });
    await admin.getByRole('button', { name: 'Use default color for cue 1', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.cue').classList.contains('custom-color'));
    assert.equal(config.cues[0].color, '', 'Default explicitly resets the saved color');
    await admin.waitForFunction(() => document.querySelector('button[aria-label="Use default color for cue 1"]').disabled);
    // UI checks use explicit authoritative fixture events; they do not emulate
    // native decoders, soundtrack arbitration, image rendering, or fades.
    assert.equal(await admin.locator('#audio-fade-enabled').isChecked(), false);
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '1');
    assert.equal(await admin.locator('#audio-fade-seconds').isDisabled(), true);
    assert.equal(await admin.locator('#visual-fade-enabled').isChecked(), false);
    assert.equal(await admin.locator('#visual-fade-seconds').inputValue(), '1');
    assert.equal(await admin.locator('#visual-fade-seconds').isDisabled(), true);
    assert.equal(await admin.getByRole('checkbox', { name: 'Fade audio', exact: true }).count(), 1);
    assert.equal(await admin.getByRole('checkbox', { name: 'Fade video and images', exact: true }).count(), 1);
    await admin.getByRole('checkbox', { name: 'Hide remote button for cue 1', exact: true }).check();
    await page.locator('[data-cue-id="cue-0"]').waitFor({ state: 'detached' });
    assert.equal(config.cues[0].hidden, true);
    assert.equal(await admin.locator('.playlist-row').count(), config.cues.length, 'hidden buttons remain editable in Admin');
    await admin.getByRole('textbox', { name: 'Label for cue 1', exact: true }).fill('Hidden opening music');
    await admin.getByRole('textbox', { name: 'Label for cue 1', exact: true }).press('Tab');
    await admin.waitForFunction(() => document.getElementById('notice').textContent === 'Playlist saved.');
    assert.equal(config.cues[0].hidden, true, 'unrelated cue edits preserve hidden state');
    await admin.getByRole('checkbox', { name: 'Hide remote button for cue 1', exact: true }).uncheck();
    await page.locator('[data-cue-id="cue-0"]').waitFor();
    await require('./browser-audio-layers.cjs')({ admin, page, state, config, broadcast });
    sectionChecks = await require('./browser-sections.cjs')({ admin, page, state, config, broadcast, commands, requests, responseGate, setPlaylistWriteGate: gate => { playlistWriteGate = gate; }, exportedPlaylist });
    sorterChecks = await require('./browser-playlist-sorter.cjs')({ admin, page, state, config, broadcast, commands, requests, assetRequests, responseGate, setPlaylistWriteGate: gate => { playlistWriteGate = gate; }, setPlaylistWriteRace: race => { playlistWriteRace = race; } });
    await admin.getByRole('checkbox', { name: 'Use cue 2 as a background button', exact: true }).check();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"] .cue-meta').textContent.includes('background video'));
    await admin.locator('#background-cue').selectOption('cue-1');
    await admin.locator('#background-audio').check();
    await admin.locator('#audio-fade-enabled').check();
    await admin.locator('#audio-fade-seconds').fill('1.6');
    assert.equal(await admin.locator('#visual-fade-seconds').isDisabled(), true, 'audio fading does not enable visual fading');
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.equal(config.stage.audioFadeEnabled, true);
    assert.equal(config.stage.visualFadeEnabled, false);
    await admin.locator('#audio-fade-enabled').uncheck();
    await admin.locator('#visual-fade-enabled').check();
    await admin.locator('#visual-fade-seconds').fill('2.45');
    assert.equal(await admin.locator('#audio-fade-seconds').isDisabled(), true, 'visual fading does not enable audio fading');
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.equal(config.stage.audioFadeEnabled, false);
    assert.equal(config.stage.audioFadeSeconds, 1.6, 'disabling a fade retains its own duration');
    assert.equal(config.stage.visualFadeEnabled, true);
    assert.equal(config.stage.visualFadeSeconds, 2.45);
    await admin.locator('#audio-fade-enabled').check();
    assert.equal(await admin.locator('#fade-out-seconds').inputValue(), '1', 'legacy settings use a one-second Fade button');
    await admin.locator('#fade-out-seconds').fill('1.75');
    await admin.locator('#fade-out-video').check();
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.deepEqual(config.stage, { backgroundCueId: 'cue-1', backgroundAudio: true, audioFadeEnabled: true, audioFadeSeconds: 1.6, visualFadeEnabled: true, visualFadeSeconds: 2.45, fadeOutSeconds: 1.75, fadeOutVideo: true, toggleAudio: false });
    assert.equal(config.cues[1].background, true, 'stage settings preserve background button flags');
    await admin.reload(); await admin.locator('.playlist-row').first().waitFor();
    assert.equal(await admin.locator('#background-cue').inputValue(), 'cue-1');
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '1.6', 'saved settings survive an Admin reload');
    assert.equal(await admin.locator('#visual-fade-seconds').inputValue(), '2.45', 'visual duration persists independently');
    assert.equal(await admin.locator('#visual-fade-enabled').isChecked(), true);
    assert.equal(await admin.locator('#fade-out-seconds').inputValue(), '1.75');
    assert.equal(await admin.locator('#fade-out-video').isChecked(), true);
    assert.equal(await admin.locator('#stage-settings-form').evaluate(form => form.checkValidity()), true, 'valid fractional saved durations never block unrelated form saves');
    assert.equal(await admin.locator('#background-audio').isChecked(), true);
    assert.equal(await admin.locator('#toggle-audio').count(), 0, 'audio/video repeat always pauses; no obsolete stop toggle');
    config.cues.push({ id: 'image-fixture', label: 'Sponsor image', path: '/Host/Show/sponsor.png', hidden: false, background: false, cache: { status: 'ready', media: { kind: 'image', duration: 0 } } });
    config.playlistRevision++; state.playlistRevision = config.playlistRevision;
    state.cues.push({ id: 'image-fixture', label: 'Sponsor image', position: config.cues.length, kind: 'image', duration: 0, validation: 'ready' });
    state.activeCueId = 'cue-0'; state.state = 'playing'; state.stageEnabled = true; state.revision++; broadcast();
    await admin.waitForFunction(() => document.querySelector('#background-cue option[value="image-fixture"]'));
    const documentsBeforeStageDraft = adminDocumentLoads;
    await admin.locator('#background-cue').selectOption('image-fixture');
    await admin.locator('#audio-fade-seconds').fill('2.7');
    await admin.locator('#visual-fade-seconds').fill('4.1');
    await admin.waitForFunction(() => !playlistRefresh && !validationRefresh);
    // An older playlist GET must not undo our successful hide edit or move
    // the stage draft back to the revision from before that edit.
    let enterDraftRead, releaseDraftRead;
    const draftReadEntered = new Promise(resolve => { enterDraftRead = resolve; });
    playlistReadGate = { entered: enterDraftRead, released: new Promise(resolve => { releaseDraftRead = resolve; }) };
    const oldDraftRead = admin.evaluate(() => loadPlaylist());
    await draftReadEntered;
    const imagePosition = config.cues.findIndex(cue => cue.id === 'image-fixture') + 1;
    const expectedHiddenRevision = config.playlistRevision + 1;
    await admin.getByRole('checkbox', { name: `Hide remote button for cue ${imagePosition}`, exact: true }).check();
    await page.locator('[data-cue-id="image-fixture"]').waitFor({ state: 'detached' });
    await admin.waitForFunction(revision => playlist?.playlistRevision === revision && !playlistBusy, expectedHiddenRevision);
    releaseDraftRead(); await oldDraftRead;
    assert.equal(await admin.evaluate(() => playlist.playlistRevision), expectedHiddenRevision, 'late older GET cannot replace a saved playlist edit');
    assert.equal(await admin.getByRole('checkbox', { name: `Hide remote button for cue ${imagePosition}`, exact: true }).isChecked(), true);
    assert.equal(await admin.locator('#background-cue').inputValue(), 'image-fixture', 'hiding its remote button retains the draft default background');
    state.elapsed = 1.25; state.revision++; broadcast();
    await admin.locator('#language-mode').selectOption('it');
    await admin.waitForFunction(() => document.documentElement.lang === 'it' && !document.getElementById('language-mode').disabled);
    assert.equal(await admin.locator('#background-cue').inputValue(), 'image-fixture');
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.7');
    assert.equal(await admin.locator('#visual-fade-seconds').inputValue(), '4.1');
    await admin.locator('#language-mode').selectOption('en');
    await admin.waitForFunction(() => document.documentElement.lang === 'en' && !document.getElementById('language-mode').disabled);
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.equal(requests.filter(r => r.path === '/api/stage-settings').at(-1).body.expectedRevision, expectedHiddenRevision);
    assert.equal(config.stage.backgroundCueId, 'image-fixture');
    assert.equal(config.stage.audioFadeSeconds, 2.7);
    assert.equal(config.stage.visualFadeSeconds, 4.1);
    assert.equal(config.cues.find(cue => cue.id === 'image-fixture').hidden, true, 'saving a default background preserves the hidden button');
    assert.equal(state.activeCueId, 'cue-0', 'saving the hidden image background leaves music selected');
    assert.equal(adminDocumentLoads, documentsBeforeStageDraft, 'draft save after hiding a button never restarts or reloads Admin');
    await admin.locator('#background-cue').selectOption('cue-1');
    await admin.locator('#audio-fade-seconds').fill('1.6');
    await admin.locator('#visual-fade-seconds').fill('2.45');
    // A newer SSE revision can arrive while an older successful PUT response
    // is still in flight. Clearing busy must drain that revision without a
    // further event and preserve the settings draft.
    let enterDraftWrite, releaseDraftWrite;
    const draftWriteEntered = new Promise(resolve => { enterDraftWrite = resolve; });
    playlistWriteGate = { entered: enterDraftWrite, released: new Promise(resolve => { releaseDraftWrite = resolve; }) };
    await admin.getByRole('checkbox', { name: `Hide remote button for cue ${imagePosition}`, exact: true }).uncheck();
    await draftWriteEntered;
    config.cues[2].label = 'Concurrent interlude label'; state.cues[2].label = config.cues[2].label;
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    const latestAfterDraftWrite = config.playlistRevision;
    await admin.waitForFunction(revision => playlistBusy && state.playlistRevision === revision, latestAfterDraftWrite);
    await admin.locator('#audio-fade-seconds').focus();
    const playlistReadsBeforeDrain = requests.filter(r => r.path === '/api/playlist' && !r.body.cues).length;
    releaseDraftWrite();
    await admin.waitForFunction(revision => !playlistBusy && !playlistRefresh && playlist.playlistRevision === revision, latestAfterDraftWrite);
    assert.equal(await admin.getByRole('textbox', { name: 'Label for cue 3', exact: true }).inputValue(), 'Concurrent interlude label');
    assert.equal(await admin.locator('#background-cue').inputValue(), 'cue-1');
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '1.6');
    assert.equal(await admin.locator('#visual-fade-seconds').inputValue(), '2.45');
    const playlistReadsAfterDrain = requests.filter(r => r.path === '/api/playlist' && !r.body.cues).length;
    assert(playlistReadsAfterDrain > playlistReadsBeforeDrain && playlistReadsAfterDrain <= playlistReadsBeforeDrain + 3, 'one outstanding revision drains a bounded number of playlist reads');
    await page.locator('[data-cue-id="image-fixture"]').waitFor();
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    await page.locator('[data-cue-id="image-fixture"]').click();
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.cueId, 'image-fixture');
    state.imageCueId = 'image-fixture'; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="image-fixture"]').getAttribute('aria-pressed') === 'true');
    assert.equal(await page.locator('[data-cue-id="cue-0"]').getAttribute('aria-pressed'), 'true', 'the authoritative image selection keeps the music button selected');
    assert.match(await page.locator('[data-cue-id="image-fixture"] .cue-meta').textContent(), /Press again to stop/);
    await admin.waitForFunction(() => [...document.querySelectorAll('.playlist-row button')].some(button => button.textContent === 'Hide image'));
    await page.locator('[data-cue-id="image-fixture"]').click();
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.cueId, 'image-fixture', 'an active image sends the same cue for the host to toggle');
    state.imageCueId = ''; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="image-fixture"]').getAttribute('aria-pressed') === 'false');
    assert.equal(await page.locator('[data-cue-id="cue-0"]').getAttribute('aria-pressed'), 'true', 'toggling an image off keeps independent music selected');
    state.imageCueId = 'image-fixture'; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="image-fixture"]').getAttribute('aria-pressed') === 'true');
    assert.match(await page.locator('[data-cue-id="cue-0"] .cue-meta').textContent(), /Press again to pause/);
    await page.locator('[data-cue-id="cue-0"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-0"] .cue-meta').textContent.includes('Press again to resume'));
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.action, 'pause');
    assert.equal(state.paused, true);
    assert.equal(await page.locator('[data-cue-id="image-fixture"]').getAttribute('aria-pressed'), 'true', 'pausing music preserves the independent image');
    assert.equal(await page.locator('[data-cue-id="cue-0"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-cue-id="cue-0"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-0"] .cue-meta').textContent.includes('Press again to pause'));
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.action, 'resume');
    // Native frame retention is checked separately; this fixture checks selected
    // controls and explicit pause/resume requests, regardless of legacy settings.
    state.stage.toggleAudio = false; state.activeCueId = 'cue-3'; state.imageCueId = ''; state.state = 'playing'; state.paused = false; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-3"] .cue-meta').textContent.includes('Press again to pause'));
    await admin.waitForFunction(() => [...document.querySelectorAll('.playlist-row button')].some(button => button.textContent === 'Pause'));
    await page.locator('[data-cue-id="cue-3"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-3"] .cue-meta').textContent.includes('Press again to resume'));
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.action, 'pause');
    await admin.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-3"] .cue-meta').textContent.includes('Press again to pause'));
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.action, 'resume');
    await page.locator('#stop').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-3"]').getAttribute('aria-pressed') === 'false');
    state.activeCueId = 'cue-0'; state.state = 'playing'; state.paused = false; state.imageCueId = 'image-fixture';
    state.backgroundOverrideCueId = ''; state.backgroundCueId = config.stage.backgroundCueId; state.stageEnabled = true; state.revision++; broadcast();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"]').getAttribute('aria-pressed') === 'false');
    const musicDuringBackground = () => ({ cue: state.activeCueId, phase: state.state, paused: state.paused,
      image: state.imageCueId, stage: state.stageEnabled, generation: state.generation,
      transport: state.transportRevision, elapsed: state.elapsed, stopEpoch: state.stopEpoch });
    const retainedMusicForBackground = musicDuringBackground();
    assert.equal(state.backgroundCueId, 'cue-1', 'saved default may be effective without selecting its override button');
    await page.locator('[data-cue-id="cue-1"]').click();
    assert.equal(requests.filter(r => r.path === '/api/play').at(-1).body.cueId, 'cue-1');
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"]').getAttribute('aria-pressed') === 'true');
    assert.equal(state.backgroundOverrideCueId, 'cue-1');
    assert.deepEqual(musicDuringBackground(), retainedMusicForBackground, 'selecting a background preserves music, image, stage and transport');
    const firstBackgroundRequest = requests.filter(r => r.path === '/api/play').at(-1).body.requestId;
    await page.locator('[data-cue-id="cue-1"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"]').getAttribute('aria-pressed') === 'false');
    assert.equal(state.backgroundOverrideCueId, '');
    assert.equal(state.backgroundCueId, 'cue-1', 'pressing selected background again restores the saved default');
    assert.notEqual(requests.filter(r => r.path === '/api/play').at(-1).body.requestId, firstBackgroundRequest);
    assert.deepEqual(musicDuringBackground(), retainedMusicForBackground);
    await admin.locator('#background-cue').selectOption('');
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    await page.locator('[data-cue-id="cue-1"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"]').getAttribute('aria-pressed') === 'true');
    await page.locator('[data-cue-id="cue-1"]').click();
    await page.waitForFunction(() => document.querySelector('[data-cue-id="cue-1"]').getAttribute('aria-pressed') === 'false');
    assert.equal(state.backgroundOverrideCueId, '');
    assert.equal(state.backgroundCueId, '', 'clearing an override with no saved default returns to black');
    assert.deepEqual(musicDuringBackground(), retainedMusicForBackground, 'background toggle-off never becomes foreground STOP');
    await admin.locator('#background-cue').selectOption('image-fixture');
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.equal(config.stage.backgroundCueId, 'image-fixture', 'images can also be configured as the default background');
    await admin.locator('#audio-fade-seconds').fill('2.5');
    const staleRevision = config.playlistRevision;
    // A revision can change before the state event reaches this browser. A
    // safe conflict refresh may rebase the draft, but must not retry the PUT.
    stageRevisionRace = true;
    const stageWritesBeforeRace = requests.filter(r => r.path === '/api/stage-settings').length;
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(revision => !playlistBusy && stageSettingsRevision === revision, staleRevision + 1);
    assert.equal(requests.filter(r => r.path === '/api/stage-settings').length, stageWritesBeforeRace + 1, 'revision recovery never silently retries a write');
    assert.equal(requests.filter(r => r.path === '/api/stage-settings').at(-1).body.expectedRevision, staleRevision);
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.5');
    assert.equal(config.stage.audioFadeSeconds, 1.6, 'rejected first save leaves persisted settings untouched');
    await admin.locator('#save-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent === 'Stage and sound settings saved.');
    assert.equal(config.stage.audioFadeSeconds, 2.5);
    await admin.locator('#audio-fade-seconds').fill('1.6');
    const externalStageWrites = requests.filter(r => r.path === '/api/stage-settings').length;
    config.stage.visualFadeSeconds = 7.7; state.stage = { ...config.stage };
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    await admin.waitForFunction(() => document.getElementById('stage-settings-message').textContent.includes('changed in another session') && !document.getElementById('reload-stage-settings').hidden);
    await admin.locator('#save-stage-settings').click();
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '1.6', 'genuine external settings changes preserve the local draft for inspection');
    assert.equal(await admin.locator('#visual-fade-seconds').inputValue(), '2.45');
    assert.equal(config.stage.audioFadeSeconds, 2.5);
    assert.equal(config.stage.visualFadeSeconds, 7.7);
    assert.equal(requests.filter(r => r.path === '/api/stage-settings').length, externalStageWrites, 'external stage changes never trigger a silent overwrite');
    assert.match(await admin.locator('#stage-settings-message').textContent(), /changed|conflict/i);
    await admin.locator('#stage-section').screenshot({ path: path.join(output, 'admin-stage-conflict.png') });
    await admin.waitForFunction(() => online && !playlistBusy && !playlistRefresh && !validationRefresh && !document.getElementById('reload-stage-settings').disabled);
    let enterFailedReload, releaseFailedReload;
    const failedReloadEntered = new Promise(resolve => { enterFailedReload = resolve; });
    playlistReadGate = { entered: enterFailedReload, released: new Promise(resolve => { releaseFailedReload = resolve; }), fail: true };
    await admin.locator('#reload-stage-settings').click(); await failedReloadEntered; releaseFailedReload();
    await admin.waitForFunction(() => !document.getElementById('reload-stage-settings').disabled && document.getElementById('stage-settings-message').classList.contains('error'));
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '1.6', 'failed conflict recovery preserves the unsaved draft');
    const documentsBeforeRecovery = adminDocumentLoads;
    await admin.locator('#reload-stage-settings').click();
    await admin.waitForFunction(() => document.getElementById('audio-fade-seconds').value === '2.5' && document.getElementById('visual-fade-seconds').value === '7.7');
    assert.equal(await admin.locator('#save-stage-settings').isDisabled(), false);
    assert.equal(adminDocumentLoads, documentsBeforeRecovery, 'in-section recovery does not restart or reload Admin');
    state.activeCueId = 'cue-0'; state.state = 'playing'; state.revision++; broadcast();
    await admin.waitForFunction(() => !document.getElementById('enable-stage').disabled);
    await admin.locator('#disable-stage').click();
    await admin.waitForFunction(() => document.getElementById('stage-state').textContent.startsWith('Stage output disabled'));
    assert.equal(state.activeCueId, 'cue-0', 'Admin Stage off leaves foreground music selected');
    await admin.locator('#enable-stage').click();
    await admin.waitForFunction(() => document.getElementById('stage-state').textContent.startsWith('Stage output enabled'));
    assert.equal(state.activeCueId, 'cue-0', 'Admin Stage on works during foreground music');
    await admin.locator('#stage-section').screenshot({ path: path.join(output, 'admin-stage-sound.png') });
    for (const width of [390, 768, 1280]) {
      await admin.setViewportSize({ width, height: 900 });
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `stage controls overflow at ${width}`);
    }
    await admin.setViewportSize({ width: 1280, height: 900 });
    const stageCommandsBeforeEscape = requests.filter(r => r.path === '/api/emergency-stop').length;
    await admin.keyboard.press('Escape');
    await admin.waitForFunction(() => document.getElementById('play-state').textContent === 'stopped');
    assert.equal(requests.filter(r => r.path === '/api/emergency-stop').length, stageCommandsBeforeEscape + 1, 'Escape sends one atomic emergency stop from Admin');
    assert.equal(typeof requests.filter(r => r.path === '/api/emergency-stop').at(-1).body.requestId, 'string');
    state.state = 'playing'; state.activeCueId = 'cue-0'; state.revision++; broadcast();
    await page.locator('.cue.active').waitFor();
    assert.equal(await admin.locator('#remote-url').textContent(), links[0].url);
    assert.equal(await admin.locator('#open-remote-url').getAttribute('href'), links[0].url);
    assert.equal(await admin.locator('#remote-code').textContent(), token);
    await admin.waitForFunction(() => document.getElementById('remote-qr').naturalWidth > 0);
    await admin.locator('#remote-network').selectOption(links[1].url);
    const selectedLink = links[1].url;
    links = [fixtureLink('Ethernet', 'http://192.0.2.15:8788', 0), fixtureLink('Wi-Fi', commandBase, 1)];
    const beforeRefresh = remoteGets;
    await admin.waitForFunction(expected => document.getElementById('remote-qr').getAttribute('src') === expected, links[0].qrURL, { timeout: 15000 });
    assert(remoteGets > beforeRefresh, 'Admin periodically refreshes LAN links');
    assert.equal(await admin.locator('#remote-network').inputValue(), selectedLink, 'network choice survives address reordering');
    await admin.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      document.execCommand = action => { window.__copiedLink = document.querySelector('.clipboard-copy')?.value; return action === 'copy'; };
    });
    await admin.locator('#copy-remote-url').click();
    assert.equal(await admin.evaluate(() => window.__copiedLink), selectedLink, 'HTTP clipboard fallback copies the complete token link');
    assert.equal(await admin.locator('.clipboard-copy').count(), 0, 'temporary clipboard field is removed');
    links = []; await admin.evaluate(() => loadRemoteControl());
    assert.equal(await admin.locator('#remote-ready').isVisible(), false, 'removed LAN addresses hide stale links and QR');
    assert.match(await admin.locator('#remote-unavailable').textContent(), /No network address/);
    links = [fixtureLink('Wi-Fi', commandBase, 0)]; await admin.evaluate(() => loadRemoteControl());
    assert.equal(await admin.locator('#remote-ready').isVisible(), true, 'remote panel recovers when a network returns');
    assert.equal(await admin.locator('#remote-network-choice').isVisible(), false, 'one available address needs no selector');
    await admin.evaluate(() => scrollTo(0, 0));
    await admin.screenshot({ path: path.join(output, 'admin-desktop.png'), fullPage: true });
    for (const width of [320, 390, 768, 1280]) {
      await admin.setViewportSize({ width, height: 900 });
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `admin layout overflows at ${width}`);
    }
    assert.equal(await page.locator('#connection.live').isVisible(), true, 'opening Admin does not replace the remote session');
    assert.equal(requests.some(r => r.listenerRole === 'command' && r.path.startsWith('/api/remote-control')), false, 'remote UI never requests the private link or QR');

    // Synthetic transitions wait for an older poll to finish before fetching
    // the next phase; production deliberately coalesces concurrent refreshes.
    const refreshUpdateFixture = async () => {
      await admin.waitForFunction(() => !updateBusy);
      await admin.evaluate(() => loadUpdateStatus());
    };
    await admin.locator('#update-current').filter({ hasText: 'v0.1.0-preview.8' }).waitFor();
    assert.equal(await page.locator('#updates-section').isVisible(), false, 'updates are local Admin only');
    assert.equal(await page.locator('#update-banner').isVisible(), false, 'remote controls do not claim to install the host update');
    assert.equal(await admin.locator('#update-banner').isVisible(), false, 'an available release waiting for the next launch is not shown as an active update');
    assert.equal(requests.some(r => r.listenerRole === 'command' && r.path.startsWith('/api/update')), false, 'remote UI never requests update status');
    assert.equal(await admin.locator('#install-update').isDisabled(), true, 'update installation is unavailable during playback');
    assert.match(await admin.locator('#update-requirements').textContent(), /Stop playback and disable stage/);
    assert.equal(requests.some(r => r.path === '/api/update/install'), false, 'the browser must not trigger automatic installation during a session');
    assert.match(await admin.locator('#updates-section').textContent(), /Updates install automatically when Smart Stage starts/);
    state.state = 'stopped'; state.activeCueId = ''; state.updatePending = true; state.revision++; broadcast();
    update = { ...update, phase: 'checking', message: 'Checking for updates before starting…' };
    await refreshUpdateFixture();
    await admin.waitForFunction(() => document.getElementById('update-requirements').textContent.includes('before starting'));
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Checking for automatic updates');
    assert.equal(await admin.locator('#update-banner').getAttribute('role'), 'status');
    assert.equal(await admin.locator('#update-banner').getAttribute('aria-live'), 'polite');
    for (const locale of ['en', 'it']) {
      await admin.locator('#language-mode').selectOption(locale);
      await admin.waitForFunction(expected => document.getElementById('update-banner-title').textContent === expected,
        locale === 'en' ? 'Checking for automatic updates' : 'Ricerca di aggiornamenti automatici');
      for (const [width, height] of [[320, 844], [844, 390], [1280, 900]]) {
        await admin.setViewportSize({ width, height });
        await admin.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const geometry = await admin.evaluate(() => {
          const banner = document.getElementById('update-banner').getBoundingClientRect();
          const stop = document.getElementById('stop'), rect = stop.getBoundingClientRect();
          return { scrolled: scrollY > 0, overflow: document.documentElement.scrollWidth > innerWidth,
            bannerVisible: banner.top >= 0 && banner.bottom <= innerHeight,
            stopVisible: rect.top >= 0 && rect.bottom <= innerHeight,
            stopAccessible: stop.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) };
        });
        assert.equal(geometry.scrolled, true, 'the banner remains visible away from the Updates section');
        assert.equal(geometry.overflow, false, `${locale} update notice fits ${width}x${height}`);
        assert.equal(geometry.bannerVisible, true, `${locale} update notice stays visible while scrolled at ${width}x${height}`);
        assert.equal(geometry.stopVisible && geometry.stopAccessible, true, `${locale} STOP remains visible and unobscured during automatic update at ${width}x${height}`);
      }
      await admin.screenshot({ path: path.join(output, `admin-update-checking-${locale}.png`) });
    }
    await admin.locator('#language-mode').selectOption('en');
    await admin.waitForFunction(() => document.getElementById('update-banner-title').textContent === 'Checking for automatic updates');
    assert.equal(await admin.locator('.playlist-row input').first().isDisabled(), true, 'automatic startup check reserves show editing');
    assert.equal(await admin.locator('.cue-color-controls input[type=color]').first().isDisabled(), true, 'automatic updates reserve color edits too');
    assert.equal(await admin.locator('#save-stage-settings').isDisabled(), true, 'automatic updates reserve stage settings');
    assert.equal(await admin.getByRole('checkbox', { name: 'Hide remote button for cue 1', exact: true }).isDisabled(), true, 'automatic updates reserve visibility edits');
    assert.equal(await page.locator('.cue').first().isDisabled(), true, 'automatic startup check reserves remote playback');
    assert.equal(await admin.locator('#stop').isDisabled(), false, 'STOP remains available during automatic startup checking');
    state.stageEnabled = true; state.revision++; broadcast();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'true');
    assert.equal(await page.locator('#remote-stage').isDisabled(), false, 'Stage off remains available while an update reserves playback');
    await page.locator('#remote-stage').click();
    await page.waitForFunction(() => document.getElementById('remote-stage').getAttribute('aria-pressed') === 'false');
    assert.equal(await page.locator('#remote-stage').isDisabled(), true, 'Stage on remains blocked during update preparation');
    update = { ...update, phase: 'available', message: 'A new version is available.' };
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Smart Stage is updating to v0.1.0-preview.9');
    assert.match(await admin.locator('#update-banner-detail').textContent(), /Preparing the automatic update/);
    update = { ...update, phase: 'error', message: 'Could not prepare the automatic update.' };
    state.updatePending = false; state.revision++; broadcast();
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Automatic update needs attention');
    assert.equal(await admin.locator('#update-banner.update-failed').isVisible(), true);
    assert.doesNotMatch(await admin.locator('#update-banner').textContent(), /Smart Stage is updating|Preparing the automatic update/);
    assert.equal(await admin.locator('#stop').isDisabled(), false, 'failed update preparation leaves STOP available');
    update = { ...update, phase: 'idle', available: false, message: 'Smart Stage is up to date.' };
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-banner').isVisible(), false, 'a completed check with no update clears the active notice');
    state.updatePending = false;
    update = { ...update, phase: 'available', available: true, message: 'A new version is available.' };
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-banner').isVisible(), false, 'availability without an update reservation does not claim installation');
    state.state = 'stopped'; state.activeCueId = ''; state.stageEnabled = true; state.revision++; broadcast();
    await admin.waitForFunction(() => document.getElementById('stage-state').textContent.startsWith('Stage output enabled'));
    assert.equal(await admin.locator('#install-update').isDisabled(), true, 'a stopped but enabled black stage still blocks installation');
    state.stageEnabled = false; state.revision++; broadcast();
    await admin.waitForFunction(() => !document.getElementById('install-update').disabled);
    updateGetDelay = 150;
    const beforeUpdateGets = updateGets;
    await admin.evaluate(() => Promise.all([loadUpdateStatus(), loadUpdateStatus(), loadUpdateStatus()]));
    assert.equal(updateGets, beforeUpdateGets + 1, 'concurrent refresh attempts share one in-flight request');
    updateGetDelay = 0;
    update.releaseURL = 'https://github.com.evil.invalid/arizzi74/Smart-Stage/releases/tag/v1';
    update.latestVersion = '<img src=x onerror="window.__xss=true">';
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-release').isVisible(), false, 'untrusted release URLs are not linked');
    assert.equal(await admin.locator('#update-latest img').count(), 0, 'version labels are rendered as text');
    assert.equal(await admin.evaluate(() => window.__xss), undefined);
    update.lastUpdate = { version: 'v0.1.0-preview.8', status: 'updated', message: 'Firewall approval was cancelled. Allow Smart Stage in Firewall Options. <img src=x>' };
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-outcome').isVisible(), true, 'last update warnings remain visible alongside the current check status');
    assert.match(await admin.locator('#update-outcome').textContent(), /Firewall approval was cancelled/);
    assert.equal(await admin.locator('#update-outcome img').count(), 0, 'update outcome is rendered as text');
    update.releaseURL = 'https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.9';
    update.latestVersion = 'v0.1.0-preview.9';
    failUpdateCheck = true;
    await admin.locator('#check-update').click();
    await admin.waitForFunction(() => document.getElementById('check-update').textContent === 'Checking…');
    assert.equal(await admin.locator('#check-update').isDisabled(), true);
    await admin.waitForFunction(() => document.getElementById('update-message').textContent.includes('GitHub is unavailable'), { timeout: 10000 });
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Automatic update needs attention');
    assert.match(await admin.locator('#update-banner-detail').textContent(), /GitHub is unavailable/);
    assert.doesNotMatch(await admin.locator('#update-banner').textContent(), /Smart Stage is updating/);
    assert.equal(await admin.locator('#check-update').isDisabled(), false, 'failed checks can be retried');
    assert.equal(await admin.locator('#install-update').isDisabled(), true);
    failUpdateCheck = false;
    await admin.locator('#check-update').click();
    await admin.waitForFunction(() => !document.getElementById('install-update').disabled, { timeout: 10000 });
    assert.equal(await admin.locator('#update-release').getAttribute('href'), update.releaseURL);
    assert.equal(await admin.locator('#update-banner').isVisible(), false, 'successful retry clears a stale update error');
    await admin.locator('#install-update').click();
    await admin.waitForFunction(() => document.getElementById('install-update').textContent === 'Downloading…');
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Smart Stage is updating to v0.1.0-preview.9');
    assert.match(await admin.locator('#update-banner-detail').textContent(), /Downloading and verifying/);
    await admin.locator('#language-mode').selectOption('it');
    await admin.waitForFunction(() => document.getElementById('update-banner-title').textContent === 'Smart Stage si sta aggiornando a v0.1.0-preview.9');
    assert.match(await admin.locator('#update-banner-detail').textContent(), /Download e verifica/);
    await admin.locator('#language-mode').selectOption('en');
    await admin.waitForFunction(() => document.getElementById('update-banner-title').textContent === 'Smart Stage is updating to v0.1.0-preview.9');
    await admin.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await admin.screenshot({ path: path.join(output, 'admin-update-banner.png') });
    assert.equal(requests.filter(r => r.path === '/api/update/install').length, 1, 'one click starts exactly one install');
    assert.equal(await admin.locator('.playlist-row input').first().isDisabled(), true, 'playlist editing is disabled during preparation');
    assert.equal(await admin.locator('.cue-tools button').first().isDisabled(), true, 'Admin PLAY is disabled during preparation');
    assert.equal(await page.locator('.cue').first().isDisabled(), true, 'remote PLAY is disabled by authoritative updatePending state');
    assert.equal(await admin.locator('#save-outputs').isDisabled(), true);
    assert.equal(await admin.locator('#choose-files').isDisabled(), true, 'native media import is disabled during update preparation');
    assert.equal(await admin.locator('#stop').isDisabled(), false, 'STOP remains available during update preparation');
    update = { ...update, phase: 'restarting', message: 'Restarting Smart Stage. Admin will reconnect automatically.' };
    await refreshUpdateFixture();
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Restarting Smart Stage');
    const beforeRestartSessions = requests.filter(r => r.path === '/api/local-session').length;
    const documentsBeforeUpdateRestart = adminDocumentLoads;
    const oldRemoteURL = await admin.locator('#remote-url').textContent();
    restarting = true;
    for (const client of clients) client.end();
    await admin.waitForFunction(() => document.getElementById('connection').textContent.includes('Restarting'));
    assert.equal(await admin.locator('#notice.error').count(), 0, 'expected restart is not presented as a connection failure');
    assert.equal(await admin.locator('#update-banner').isVisible(), true, 'expected host disconnect preserves the active update notice');
    assert.equal(await admin.locator('#update-banner-title').textContent(), 'Restarting Smart Stage');
    assert.match(await admin.locator('#update-banner-detail').textContent(), /reconnect automatically/);
    sessions.clear(); token = '87654321';
    state.instanceId = 'browser-fixture-after-update'; state.revision = 1; state.updatePending = false;
    update = { ...update, currentVersion: 'v0.1.0-preview.9', phase: 'idle', available: false, message: 'Smart Stage is up to date.' };
    links = [fixtureLink('Wi-Fi', commandBase, 0)]; restarting = false;
    await admin.waitForFunction(() => document.getElementById('remote-code').textContent === '87654321', { timeout: 15000 });
    await admin.locator('#connection.live').waitFor();
    assert(requests.filter(r => r.path === '/api/local-session').length > beforeRestartSessions, 'Admin renews its session after restart');
    assert.notEqual(await admin.locator('#remote-url').textContent(), oldRemoteURL, 'Admin replaces the obsolete phone link');
    assert.equal(await admin.locator('#remote-url').textContent(), links[0].url);
    await admin.waitForFunction(() => document.getElementById('update-current').textContent === 'v0.1.0-preview.9');
    assert.equal(await admin.locator('#update-banner').isVisible(), false, 'the new host clears the finished update notice');
    assert.equal(await admin.locator('.playlist-row input').first().isDisabled(), false, 'edits become available after the new host starts');
    assert.equal(await admin.locator('#install-update').isDisabled(), true, 'installed version is no longer offered');
    assert.equal(requests.filter(r => r.path === '/api/update/install').length, 1, 'reconnection does not repeat installation');
    assert.equal(adminDocumentLoads, documentsBeforeUpdateRestart + 1, 'a new host instance reloads Admin assets exactly once');

    // User-agent fixtures exercise presentation only. Native file pickers and
    // Finder/Explorer drop handling are verified separately on each OS.
    for (const platform of [
      { name: 'mac', marker: 'SmartStageDesktop', manager: 'Finder', picker: 'Mac', original: '/Host/Show/native-added-mac.wav', screenshot: 'admin-desktop-drop.png' },
      { name: 'windows', marker: 'SmartStageDesktop SmartStageWindowsDesktop', manager: 'File Explorer', picker: 'Windows', original: "C:\\Show\\Café's native-added-windows.wav", screenshot: 'admin-windows-desktop-drop.png' }
    ]) {
      const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 }, userAgent: `BrowserFixture ${platform.marker}` });
      desktop.on('pageerror', e => errors.push(e.message));
      const sessionsBeforeDesktopRemote = requests.filter(r => r.path === '/api/local-session').length;
      await desktop.goto(commandBase + '/command'); await desktop.locator('#pairing').waitFor();
      assert.equal(await desktop.locator('#admin-view').isVisible(), false, 'desktop markers never expose Admin on the remote page');
      assert.equal(requests.filter(r => r.path === '/api/local-session').length, sessionsBeforeDesktopRemote, 'desktop markers never bypass remote pairing');
      adminCapabilities = { chooseFiles: false };
      await desktop.goto(adminBase + '/admin'); await desktop.locator('.playlist-row').first().waitFor();
      assert.equal(await desktop.locator('#playlist-drop-title').textContent(), `Drop ${platform.manager} files here`);
      assert.match(await desktop.locator('#playlist-drop-hint').textContent(), /Originals stay in place.*nothing is uploaded or copied/);
      assert.equal(await desktop.locator('#choose-files').isVisible(), false, 'a native user-agent cannot grant picker capability');
      assert.equal(await desktop.locator('#media-path-settings').isVisible(), false, 'native windows never show the path-entry fallback while initializing');
      assert.equal(await desktop.locator('#remote-connection-settings').evaluate(node => node.open), false);
      assert.equal(await desktop.locator('#remote-qr').isVisible(), true);
      assert.equal(await desktop.locator('#lan-firewall-guidance').isVisible(), true);
      await desktop.evaluate(async () => { await loadGateway(); await loadRemoteControl(); });
      assert.equal(await desktop.locator('#remote-connection-settings').evaluate(node => node.open), false, 'native polling preserves collapsed settings');
      assert.equal(await desktop.locator('#files-section').count(), 0);
      const writesBeforeDesktopDrop = requests.filter(r => r.path === '/api/playlist' && r.body.cues).length;
      const importsBeforeDesktopDrop = requests.filter(r => r.path === '/api/playlist/import').length;
      await desktop.evaluate(() => {
        const files = new DataTransfer(); files.items.add(new File(['example'], 'spoofed native file.wav', { type: 'audio/wav' }));
        const drop = new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true });
        document.getElementById('playlist-drop').dispatchEvent(drop); window.__desktopDropPrevented = drop.defaultPrevented;
        const paths = new DataTransfer(); paths.setData('application/x-smartstage-host-files', '/untrusted/native-spoof.wav');
        document.getElementById('playlist-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: paths, bubbles: true, cancelable: true }));
      });
      assert.equal(await desktop.evaluate(() => window.__desktopDropPrevented), true);
      assert.match(await desktop.locator('#file-drop-message').textContent(), new RegExp(platform.manager));
      assert.equal(requests.filter(r => r.path === '/api/playlist' && r.body.cues).length, writesBeforeDesktopDrop, 'a spoofed desktop marker cannot turn File objects or forged drag paths into imports');
      assert.equal(requests.filter(r => r.path === '/api/playlist/import').length, importsBeforeDesktopDrop, 'a spoofed desktop drop cannot import a playlist');
      adminCapabilities = { chooseFiles: true };
      await desktop.evaluate(() => sendAdminPresence(true));
      await desktop.locator('#choose-files').waitFor({ state: 'visible' });
      assert.equal(await desktop.locator('#choose-files').textContent(), 'Choose Media…');
      assert.equal(await desktop.locator('#media-path-settings').isVisible(), false);
      const beforeDesktopAddition = config.cues.length;
      const pickerRequestsBefore = requests.filter(r => r.path === '/api/choose-files').length;
      nativeChooserImports = [{ path: platform.original, kind: 'audio' }];
      await desktop.locator('#choose-files').click();
      await desktop.waitForFunction(picker => document.getElementById('file-drop-message').textContent.includes(`${picker} dialog`), platform.picker);
      assert.equal(requests.filter(r => r.path === '/api/choose-files').length, pickerRequestsBefore + 1);
      await desktop.waitForFunction(expected => document.querySelectorAll('.playlist-row').length === expected, beforeDesktopAddition + 1);
      assert.equal(config.cues.at(-1).path, platform.original, 'native import feedback uses the authoritative original host path');
      assert.equal(await desktop.locator('#file-drop-message').textContent(), 'Added 1 file to the playlist. Originals stay in place.');
      await desktop.locator('#playlist-drop').scrollIntoViewIfNeeded();
      await desktop.screenshot({ path: path.join(output, platform.screenshot) });
      await desktop.close();
    }

    const windowsBrowser = await browser.newPage({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) BrowserFixture' });
    windowsBrowser.on('pageerror', e => errors.push(e.message));
    await windowsBrowser.goto(adminBase + '/admin'); await windowsBrowser.locator('#choose-files').waitFor({ state: 'visible' });
    assert.equal(await windowsBrowser.locator('#playlist-drop-title').textContent(), 'Add media from this PC');
    assert.match(await windowsBrowser.locator('#playlist-drop-hint').textContent(), /File Explorer.*Smart Stage app window/);
    assert.doesNotMatch(await windowsBrowser.locator('#playlist-drop-hint').textContent(), /Finder|Dock|Mac/);
    assert.equal(await windowsBrowser.locator('#media-path-settings').isVisible(), false);
    adminCapabilities = { chooseFiles: false }; await windowsBrowser.evaluate(() => refreshState());
    assert.equal(await windowsBrowser.locator('#choose-files').isVisible(), false);
    assert.equal(await windowsBrowser.locator('#media-path-settings').isVisible(), true, 'external Windows browsers retain path fallback without native chooser capability');
    await windowsBrowser.close();
    adminCapabilities = { chooseFiles: true };

    const invalid = await browser.newPage(); invalid.on('pageerror', e => errors.push(e.message));
    await invalid.goto(commandBase + '/command#token=00000000'); await invalid.locator('#pairing').waitFor();
    await invalid.waitForFunction(() => document.getElementById('pair-error').textContent.includes('current link'));
    assert.equal(await invalid.evaluate(() => location.hash), '', 'invalid token is also removed');
    await invalid.goto(commandBase + '/command#token=abc'); await invalid.locator('#pairing').waitFor();
    await invalid.waitForFunction(() => document.getElementById('pair-error').textContent.includes('This link has an invalid connection code'));
    await invalid.goto(commandBase + '/command#token=' + token); await invalid.locator('#connection.live').waitFor();
    assert.equal(await invalid.locator('#pairing').isVisible(), false, 'a current shared link reconnects the same tab after an invalid link');
    assert.equal(await invalid.evaluate(() => location.hash), '', 'same-document token navigation is also consumed');
    await invalid.context().clearCookies();
    await invalid.goto(commandBase + '/command'); await invalid.locator('#pairing').waitFor();
    assert.match(await invalid.locator('#pair-form').textContent(), /Scan the QR code/);
    assert.equal(requests.some(r => r.listenerRole === 'command' && ['/api/admin-presence', '/api/quit', '/api/choose-files'].includes(r.path)), false, 'remote pages never call local lifecycle endpoints');
    const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const publicPage = await publicContext.newPage(); publicPage.on('pageerror', e => errors.push(e.message));
    await publicPage.addInitScript(() => {
      const nativeFetch = window.fetch;
      window.fetch = (...args) => { if (String(args[0]).endsWith('/api/pair')) window.__pairingHash = location.hash; return nativeFetch(...args); };
    });
    await publicPage.goto(`${publicBase}${publicPrefix}/command#token=${gatewayRemoteToken}`);
    await publicPage.locator('#connection.live').waitFor();
    assert.equal(await publicPage.evaluate(() => location.hash), '');
    assert.equal(await publicPage.evaluate(() => window.__pairingHash), '', 'public fragment is consumed before sending its key');
    assert.equal(await publicPage.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.equal(await publicPage.locator('#admin-view').isVisible(), false);
    assert.equal(await publicPage.locator('#pair-key').getAttribute('maxlength'), '64');
    assert(publicRequests.includes(publicPrefix + '/assets/app.js'));
    assert(publicRequests.includes(publicPrefix + '/assets/wake-lock.js'));
    assert(publicRequests.includes(publicPrefix + '/assets/style.css'));
    assert(publicRequests.includes(publicPrefix + '/api/events'), 'public EventSource stays inside its endpoint prefix');
    assert.equal(await publicPage.locator('.cue').count(), state.cues.filter(c => !c.hidden).length);
    const publicCommandsBefore = requests.length;
    await publicPage.locator('.cue').first().tap();
    await publicPage.locator('#remote-stage').tap();
    await publicPage.locator('#stop').tap();
    await publicPage.keyboard.press('Escape');
    await publicPage.waitForTimeout(250);
    for (const command of ['/api/play', '/api/stage-output', '/api/stop', '/api/emergency-stop']) {
      const request = requests.slice(publicCommandsBefore).find(r => r.requestPath === publicPrefix + command);
      assert(request, `public ${command} stays inside the endpoint`);
      assert.equal(request.origin, publicBase);
      assert.equal(request.csrf, 'test-csrf');
    }
    const publicPairs = requests.filter(r => r.requestPath === publicPrefix + '/api/pair').length;
    await publicPage.reload(); await publicPage.locator('#connection.live').waitFor();
    assert.equal(requests.filter(r => r.requestPath === publicPrefix + '/api/pair').length, publicPairs, 'scoped public cookie resumes on reload');
    const publicCookie = (await publicContext.cookies()).find(cookie => cookie.name === 'smartstage_command_session');
    assert.equal(publicCookie.path, publicPrefix); assert.equal(publicCookie.httpOnly, true);
    await publicPage.locator('#logout').click(); await publicPage.locator('#pairing').waitFor();
    assert.match(await publicPage.locator('#pair-guidance').textContent(), /current QR code/);
    assert.match(await publicPage.locator('#pair-network-hint').textContent(), /public gateway/);
    assert(requests.some(r => r.requestPath === publicPrefix + '/api/logout'));
    await publicPage.locator('#pair-key').fill(gatewayRemoteToken); await publicPage.getByRole('button', { name: 'Connect', exact: true }).click();
    await publicPage.locator('#connection.live').waitFor();
    assert.equal(await publicPage.locator('#pair-key').inputValue(), '');
    await publicPage.screenshot({ path: path.join(output, 'command-public-gateway.png'), fullPage: true });
    assert(publicRequests.every(url => url.startsWith(publicPrefix + '/')), 'no public asset, API, or event request escapes its endpoint');
    assert.equal(publicRequests.some(url => /local-session|admin-presence|gateway|playlist|files|quit/.test(url)), false, 'public remote does not request any local Admin API');
    await publicContext.close();

    // Playlist files describe the show; media bytes, outputs and gateway
    // credentials never belong in a browser download or import request.
    adminCapabilities = { chooseFiles: true, playlistFiles: false };
    await admin.evaluate(async () => { await refreshState(); await loadPlaylist(); });
    const savedShow = exportedPlaylist(), outputsBeforeFile = JSON.stringify(config.outputs), gatewayBeforeFile = JSON.stringify(gateway);
    const downloadEvent = admin.waitForEvent('download'); await admin.locator('#save-playlist-file').click();
    const playlistDownload = await downloadEvent;
    assert.equal(playlistDownload.suggestedFilename(), 'Playlist.smartstage.json');
    const savedDocument = JSON.parse(fs.readFileSync(await playlistDownload.path(), 'utf8'));
    assert.deepEqual(savedDocument, savedShow);
    assert.deepEqual(Object.keys(savedDocument).sort(), ['cues', 'format', 'sections', 'stage', 'version']);
    assert(savedDocument.cues.every(cue => !('cache' in cue)), 'validation cache is absent from the downloaded playlist');
    const importsBeforeFile = () => requests.filter(r => r.path === '/api/playlist/import').length;
    const beginBrowserPlaylistLoad = async () => {
      await admin.locator('#load-playlist-file').click(); await admin.locator('#playlist-load-confirm').waitFor();
      const chooserEvent = admin.waitForEvent('filechooser'); await admin.locator('#playlist-load-continue').click(); return chooserEvent;
    };
    const filePayload = document => ({name: 'Show.smartstage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document))});
    const beforeCancelImports = importsBeforeFile(), beforeCancelCommands = commands.length;
    await admin.locator('#load-playlist-file').click(); await admin.locator('#playlist-load-cancel').click();
    assert.equal(await admin.locator('#playlist-load-confirm').isVisible(), false);
    await admin.locator('#load-playlist-file').click(); await admin.keyboard.press('Escape');
    assert.equal(await admin.locator('#playlist-load-confirm').isVisible(), false);
    assert.equal(importsBeforeFile(), beforeCancelImports, 'confirmation cancellation cannot start a replacement');
    assert.equal(commands.length, beforeCancelCommands, 'Escape closes the file confirmation without a playback command');

    await admin.locator('#audio-fade-enabled').check(); await admin.locator('#audio-fade-seconds').fill('2.7');
    assert.equal(await admin.locator('#save-playlist-file').isDisabled(), true, 'unsaved stage drafts cannot silently be excluded from Save');
    assert.match(await admin.locator('#playlist-file-guidance').textContent(), /Save or reload/);
    let chooser = await beginBrowserPlaylistLoad();
    await chooser.setFiles({name: 'Broken.smartstage.json', mimeType: 'application/json', buffer: Buffer.from('{ broken')});
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('not valid playlist JSON'));
    assert.equal(importsBeforeFile(), beforeCancelImports, 'invalid JSON is rejected without an import request');
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.7', 'a failed file load preserves the unsaved stage draft');
    assert.equal(await admin.locator('#save-playlist-file').isDisabled(), true);
    chooser = await beginBrowserPlaylistLoad(); await chooser.setFiles(filePayload({schema: 1, cues: []}));
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('not a supported'));
    assert.deepEqual(exportedPlaylist(), savedShow, 'a rejected file leaves the saved show unchanged');
    const beforeOversize = importsBeforeFile();
    chooser = await beginBrowserPlaylistLoad();
    await chooser.setFiles({name: 'Large.smartstage.json', mimeType: 'application/json', buffer: Buffer.alloc(4 * 1024 * 1024 + 1, 32)});
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('no larger than 4 MiB'));
    assert.equal(importsBeforeFile(), beforeOversize, 'oversized files never enter the JSON import request');
    chooser = await beginBrowserPlaylistLoad();
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    await chooser.setFiles(filePayload(savedDocument));
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('The playlist changed'));
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.7', 'a revision conflict preserves the stage draft');
    assert.deepEqual(exportedPlaylist(), savedShow);
    await admin.locator('#reload-playlist').click();
    await admin.waitForFunction(() => !document.getElementById('save-playlist-file').disabled);
    config.cues[0].label = 'Changed after saving'; config.stage.audioFadeSeconds = 3.5; config.stage.visualFadeSeconds = 5.2;
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    await admin.evaluate(() => loadPlaylist());
    chooser = await beginBrowserPlaylistLoad(); await chooser.setFiles(filePayload(savedDocument));
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.startsWith('Playlist loaded.'));
    const savedSectionIDs = new Map(config.sections.map((section, index) => {
      assert.notEqual(section.id, savedDocument.sections[index].id, 'loaded sections get fresh identities');
      return [section.id, savedDocument.sections[index].id];
    }));
    assert.deepEqual(config.sections.map(section => ({ ...section, id: savedSectionIDs.get(section.id) })), savedDocument.sections, 'file roundtrip preserves section order, names and collapse metadata');
    assert.deepEqual(config.cues.map(({id, cache, ...cue}) => ({ ...cue, sectionId: savedSectionIDs.get(cue.sectionId) })), savedDocument.cues.map(({id, ...cue}) => cue), 'file roundtrip restores labels, original paths, order, sections, colors, hidden flags and background buttons');
    const savedBackgroundIndex = savedDocument.cues.findIndex(cue => cue.id === savedDocument.stage.backgroundCueId);
    assert.deepEqual(config.stage, {...savedDocument.stage, backgroundCueId: savedBackgroundIndex >= 0 ? config.cues[savedBackgroundIndex].id : ''}, 'file roundtrip restores stage settings with fresh cue identities');
    assert.equal(await admin.locator('#save-playlist-file').isDisabled(), false, 'a successful replacement clears discarded stage drafts');
    assert.equal(JSON.stringify(config.outputs), outputsBeforeFile); assert.equal(JSON.stringify(gateway), gatewayBeforeFile);
    for (const guardedState of [{state: 'playing', stageEnabled: false}, {state: 'stopped', stageEnabled: true}]) {
      Object.assign(state, guardedState); state.revision++; broadcast(); await admin.evaluate(() => refreshState());
      assert.equal(await admin.locator('#load-playlist-file').isDisabled(), true);
      assert.equal(await admin.locator('#save-playlist-file').isDisabled(), false, 'a saved show can be exported without interrupting playback');
    }
    state.state = 'stopped'; state.stageEnabled = false; state.updatePending = true; state.revision++; broadcast(); await admin.evaluate(() => refreshState());
    assert.equal(await admin.locator('#save-playlist-file').isDisabled(), true); assert.equal(await admin.locator('#load-playlist-file').isDisabled(), true);
    state.updatePending = false; state.revision++; broadcast(); await admin.evaluate(() => refreshState());

    state.state = 'error'; state.revision++; broadcast(); await admin.evaluate(() => refreshState());
    assert.equal(await admin.locator('#load-playlist-file').isDisabled(), false, 'an idle playback error can recover by loading another show');
    state.state = 'stopped'; state.revision++; broadcast(); await admin.evaluate(() => refreshState());

    adminCapabilities = { chooseFiles: true, playlistFiles: true }; await admin.evaluate(() => refreshState());
    const nativeExportsBefore = requests.filter(r => r.path === '/api/playlist/export').length;
    await admin.locator('#save-playlist-file').click();
    assert.equal(await admin.locator('#load-playlist-file').isDisabled(), true, 'native dialog completion keeps playlist editing reserved');
    assert.equal(await admin.locator('#choose-files').isDisabled(), true);
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent === 'Playlist file saved.');
    assert.equal(requests.filter(r => r.path === '/api/playlist/export').length, nativeExportsBefore, 'native file saving does not start a WebView download');
    assert.equal(requests.filter(r => r.path === '/api/playlist/file' && r.body.operation === 'save').length, 1);
    await admin.locator('#audio-fade-enabled').check(); await admin.locator('#audio-fade-seconds').fill('2.2');
    const beforeNativeCancel = JSON.stringify(config);
    nativePlaylistResult = { phase: 'cancelled' };
    await admin.locator('#load-playlist-file').click(); await admin.locator('#playlist-load-continue').click();
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.startsWith('Cancelled.'));
    assert.equal(JSON.stringify(config), beforeNativeCancel); assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.2');
    nativePlaylistResult = { phase: 'error', message: 'The selected playlist file changed; choose it again' };
    await admin.locator('#load-playlist-file').click(); await admin.locator('#playlist-load-continue').click();
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('selected playlist file changed'));
    assert.equal(JSON.stringify(config), beforeNativeCancel); assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), '2.2');
    nativePlaylistResult = { phase: 'complete', playlist: exportedPlaylist() };
    await admin.locator('#load-playlist-file').click(); await admin.locator('#playlist-load-continue').click();
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.startsWith('Playlist loaded.'));
    assert.equal(await admin.locator('#save-playlist-file').isDisabled(), false);
    assert.equal(await admin.locator('#audio-fade-seconds').inputValue(), String(config.stage.audioFadeSeconds));
    nativePlaylistMismatch = true;
    await admin.locator('#save-playlist-file').click();
    await admin.waitForFunction(() => document.getElementById('playlist-file-message').textContent.includes('request could not be confirmed'));
    nativePlaylistMismatch = false;
    assert.equal(JSON.stringify(config.outputs), outputsBeforeFile); assert.equal(JSON.stringify(gateway), gatewayBeforeFile);

    const beforeQuitDocuments = adminDocumentLoads;
    await admin.locator('#quit-app').click();
    await admin.locator('#app-closed').waitFor();
    assert.equal(requests.filter(r => r.path === '/api/quit').length, 1, 'one Admin click sends one authenticated quit request');
    assert.equal(await admin.locator('#stop').isDisabled(), true);
    assert.equal(await admin.locator('#admin-view').isVisible(), false);
    await admin.waitForTimeout(2500);
    assert.equal(await admin.locator('#notice.error').count(), 0, 'intentional shutdown stays quiet while the closed page probes for a relaunch');
    assert.equal(await admin.locator('#connection').textContent(), 'Smart Stage is closed');
    await admin.screenshot({ path: path.join(output, 'admin-closed.png'), fullPage: true });
    sessions.clear(); token = '11223344';
    state.instanceId = 'browser-fixture-after-quit'; state.revision = 1;
    links = [fixtureLink('Wi-Fi', commandBase, 0)]; restarting = false;
    await admin.waitForFunction(() => document.getElementById('remote-code').textContent === '11223344', { timeout: 10000 });
    await admin.locator('#connection.live').waitFor();
    assert.equal(await admin.locator('#app-closed').isVisible(), false);
    assert.equal(await admin.locator('#quit-app').isDisabled(), false);
    assert.equal(await admin.locator('#stop').isDisabled(), false);
    assert.equal(adminDocumentLoads, beforeQuitDocuments + 1, 'relaunch refreshes the existing Admin tab once rather than opening a new page');
    assert.equal(requests.filter(r => r.path === '/api/quit').length, 1, 'reconnection never repeats Quit');
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false);
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), true, 'saved LAN guidance remains visible after restart');
    assert.equal(requests.some(r => ['/api/files', '/api/inspect'].includes(r.path)), false, 'no Admin page or reconnect starts folder browsing');
    assert.deepEqual(errors, []);
    // Locale is a display preference. The native host owns Admin persistence;
    // remote devices use their own browser preference and never call Admin APIs.
    language = {mode: 'system', effective: 'it', system: 'it'};
    const localeContext = await browser.newContext({locale: 'en-US', viewport: {width: 1280, height: 900}});
    const localeAdmin = await localeContext.newPage(); localeAdmin.on('pageerror', e => errors.push(e.message));
    await localeAdmin.goto(adminBase + '/admin');
    await localeAdmin.locator('.playlist-row').first().waitFor();
    await localeAdmin.waitForFunction(() => document.documentElement.lang === 'it');
    assert.equal(await localeAdmin.locator('#quit-app').textContent(), 'Esci da Smart Stage');
    assert.equal(await localeAdmin.locator('#save-playlist-file').textContent(), 'Salva playlist…');
    assert.equal(await localeAdmin.locator('#load-playlist-file').textContent(), 'Carica playlist…');
    assert.equal(await localeAdmin.getByRole('checkbox', { name: 'Dissolvenza audio', exact: true }).count(), 1);
    assert.equal(await localeAdmin.getByRole('checkbox', { name: 'Dissolvenza per video e immagini', exact: true }).count(), 1);
    await localeAdmin.locator('#load-playlist-file').click();
    assert.equal(await localeAdmin.locator('#playlist-load-heading').textContent(), 'Caricare una playlist?');
    assert.match(await localeAdmin.locator('#playlist-load-description').textContent(), /File multimediali, uscite e impostazioni di connessione/);
    await localeAdmin.locator('#playlist-load-cancel').click();
    assert.equal(await localeAdmin.locator('#language-mode').inputValue(), 'system');
    assert.match(await localeAdmin.locator('#gateway-token-hint').textContent(), /token salvato con questo URL/, 'stored-token guidance is translated into Italian');
    assert.equal(await localeAdmin.evaluate(() => navigator.language), 'en-US', 'Admin follows host system language rather than browser language');
    const rawLabel = await localeAdmin.locator('.playlist-row input').first().inputValue();
    const rawPath = await localeAdmin.locator('.source-path').first().textContent();
    assert((await localeAdmin.locator('#display-output option[value=screen]').textContent()).startsWith('Stage display ·'), 'a device name matching a UI translation key stays unchanged');
    await localeAdmin.setViewportSize({width: 640, height: 900});
    assert(await localeAdmin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Italian Admin fits the native 640px minimum width');
    await localeAdmin.setViewportSize({width: 1280, height: 900});
    const beforeLocaleMutations = requests.filter(r => ['/api/play', '/api/stop', '/api/emergency-stop', '/api/playlist', '/api/stage-settings', '/api/outputs', '/api/gateway'].includes(r.path) && Object.keys(r.body).length).length;
    await localeAdmin.evaluate(() => {
      const input = document.querySelector('.playlist-row input');
      input.value = 'Color <originale> 🟢'; input.focus(); input.setSelectionRange(3, 7); window.__localeDraft = input;
      const details = document.getElementById('remote-connection-settings'); details.open = true;
      const mode = document.getElementById('gateway-mode'); mode.value = 'gateway'; mode.dispatchEvent(new Event('input', {bubbles: true}));
      for (const [id, value] of [['gateway-url', 'https://draft.example/smartstage'], ['gateway-token', 'secret-draft-not-translated'], ['audio-fade-seconds', '2.7'], ['visual-fade-seconds', '4.1']]) {
        const node = document.getElementById(id); node.value = value; node.dispatchEvent(new Event('input', {bubbles: true}));
      }
      document.getElementById('audio-output').selectedIndex = 1;
    });
    const audioDraft = await localeAdmin.locator('#audio-output').inputValue();
    await localeAdmin.locator('#language-mode').selectOption('en');
    await localeAdmin.waitForFunction(() => document.documentElement.lang === 'en' && !document.getElementById('language-mode').disabled);
    assert.equal(await localeAdmin.locator('#quit-app').textContent(), 'Quit Smart Stage');
    assert.equal(await localeAdmin.locator('#save-playlist-file').textContent(), 'Save playlist…');
    assert.equal(await localeAdmin.locator('.playlist-row input').first().inputValue(), 'Color <originale> 🟢');
    assert.equal(await localeAdmin.locator('.source-path').first().textContent(), rawPath);
    assert.equal(await localeAdmin.locator('#gateway-token').inputValue(), 'secret-draft-not-translated');
    assert.equal(await localeAdmin.locator('#gateway-url').inputValue(), 'https://draft.example/smartstage');
    assert.equal(await localeAdmin.locator('#audio-fade-seconds').inputValue(), '2.7');
    assert.equal(await localeAdmin.locator('#visual-fade-seconds').inputValue(), '4.1');
    assert.equal(await localeAdmin.locator('#audio-output').inputValue(), audioDraft);
    assert.equal(await localeAdmin.locator('#remote-connection-settings').evaluate(node => node.open), true);
    assert.equal(await localeAdmin.evaluate(() => window.__localeDraft === document.querySelector('.playlist-row input') && document.activeElement === window.__localeDraft && window.__localeDraft.selectionStart === 3 && window.__localeDraft.selectionEnd === 7), true, 'locale change retains the focused input node and selection');
    assert.equal(requests.filter(r => ['/api/play', '/api/stop', '/api/emergency-stop', '/api/playlist', '/api/stage-settings', '/api/outputs', '/api/gateway'].includes(r.path) && Object.keys(r.body).length).length, beforeLocaleMutations, 'changing language sends no playback or show-edit mutation');
    assert.equal(await localeAdmin.evaluate(() => localStorage.length + sessionStorage.length), 0, 'Admin preference is persisted by the host, not WebView storage');
    await localeAdmin.reload(); await localeAdmin.locator('.playlist-row').first().waitFor();
    await localeAdmin.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await localeAdmin.locator('#language-mode').inputValue(), 'en');
    assert.equal(await localeAdmin.locator('.playlist-row input').first().inputValue(), rawLabel);
    await localeAdmin.locator('#language-mode').selectOption('it');
    await localeAdmin.waitForFunction(() => document.documentElement.lang === 'it' && !document.getElementById('language-mode').disabled);
    languageSaveFail = true;
    await localeAdmin.locator('#language-mode').selectOption('en');
    await localeAdmin.waitForFunction(() => !document.getElementById('language-mode').disabled && document.getElementById('notice').textContent.includes('Impossibile salvare'));
    assert.equal(await localeAdmin.locator('#language-mode').inputValue(), 'it', 'failed preference write restores the saved selection');
    assert.equal(await localeAdmin.locator('html').getAttribute('lang'), 'it');
    languageSaveFail = false;
    const beforeAnchorSessions = requests.filter(r => r.path === '/api/local-session').length;
    await localeAdmin.locator('a[href="#stage-section"]').click(); await localeAdmin.waitForTimeout(100);
    assert.equal(requests.filter(r => r.path === '/api/local-session').length, beforeAnchorSessions, 'Admin section navigation cannot reconnect or reload');
    const sectionClear = await localeAdmin.locator('#stage-section').evaluate(node => node.getBoundingClientRect().top >= document.querySelector('.transport').getBoundingClientRect().bottom);
    assert(sectionClear, 'anchor target clears the actual translated transport height');
    language.system = 'en';
    await localeAdmin.locator('#language-mode').selectOption('system');
    await localeAdmin.waitForFunction(() => document.documentElement.lang === 'en' && !document.getElementById('language-mode').disabled);
    await localeContext.close();

    const italianRemoteContext = await browser.newContext({locale: 'it-IT', viewport: {width: 390, height: 844}});
    const italianRemote = await italianRemoteContext.newPage(); italianRemote.on('pageerror', e => errors.push(e.message));
    await italianRemote.goto(commandBase + '/command#token=' + token); await italianRemote.locator('#connection.live').waitFor();
    assert.equal(await italianRemote.locator('html').getAttribute('lang'), 'it');
    assert.equal(await italianRemote.locator('#connection').textContent(), 'Collegato al computer');
    assert.equal(await italianRemote.locator('#keep-awake-status').textContent(), await italianRemote.evaluate(() => window.isSecureContext && typeof navigator.wakeLock?.request === 'function') ? 'Disattivo' : 'Richiede HTTPS');
    const remoteLabel = await italianRemote.locator('.cue-title').first().textContent();
    const remoteButton = await italianRemote.locator('.cue').first().elementHandle();
    await italianRemote.locator('#language-mode').selectOption('en');
    assert.equal(await italianRemote.locator('#connection').textContent(), 'Connected to host');
    assert.equal(await italianRemote.locator('.cue-title').first().textContent(), remoteLabel);
    assert(await remoteButton.evaluate(node => node === document.querySelector('.cue')), 'language changes retain cue button nodes');
    assert.equal(await italianRemote.evaluate(() => localStorage.getItem('smartstage.remote.language')), 'en');
    await italianRemote.reload(); await italianRemote.locator('#connection.live').waitFor();
    assert.equal(await italianRemote.locator('html').getAttribute('lang'), 'en');
    await italianRemote.locator('#language-mode').selectOption('system');
    assert.equal(await italianRemote.locator('html').getAttribute('lang'), 'it');
    assert.equal(await italianRemote.evaluate(() => localStorage.length), 0);
    for (const width of [320, 390, 768]) {
      await italianRemote.setViewportSize({width, height: 844});
      assert(await italianRemote.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Italian remote horizontal overflow at ${width}`);
    }
    const bindingBaseline = await italianRemote.evaluate(() => window.smartStageI18n.bindingCount);
    for (let batch = 0; batch < 15; batch++) {
      await italianRemote.evaluate(() => { for (let i = 0; i < 20; i++) { renderCues(); } });
      await italianRemote.waitForTimeout(0);
    }
    assert(await italianRemote.evaluate(before => window.smartStageI18n.bindingCount <= before + 4, bindingBaseline), 'repeated state rendering cannot retain removed localized nodes indefinitely');
    assert.equal(requests.some(r => r.listenerRole === 'command' && r.path === '/api/language'), false, 'Remote never accesses the privileged language API');
    // Transport fixture checks only browser gestures and HTTP ordering; it never
    // claims to decode, render, or audibly pause the media source.
    const beforeSeekFixture = structuredClone(state);
    const seekCue = state.cues.find(cue => ['audio', 'video'].includes(cue.kind) && !cue.background);
    assert(seekCue, 'Seek checks need an ordinary audio/video cue');
    const seekContext = await browser.newContext({locale: 'en-US', viewport: {width: 390, height: 844}, hasTouch: true});
    const seekPage = await seekContext.newPage(); seekPage.on('pageerror', e => errors.push(e.message));
    await seekPage.goto(commandBase + '/command#token=' + token); await seekPage.locator('#connection.live').waitFor();
    const seekCount = () => requests.filter(item => item.path === '/api/play' && item.body.action === 'seek').length;
    const publishSeekState = async (patch = {}) => {
      Object.assign(state, {state: 'playing', activeCueId: seekCue.id, duration: 120, elapsed: 12, paused: false, seekPending: false, lastError: '', updatePending: false}, patch);
      state.revision++; broadcast(); await seekPage.evaluate(() => refreshState());
    };
    const seekReady = async (targetPage = seekPage) => targetPage.waitForFunction(() => {
      const input = document.getElementById('seek-range'); return !input.disabled && input.getAttribute('aria-disabled') === 'false';
    });
    const beginSeekDrag = async () => {
      await seekReady(); await seekPage.locator('#seek-range').scrollIntoViewIfNeeded();
      const box = await seekPage.locator('#seek-range').boundingBox();
      await seekPage.mouse.move(box.x + box.width * .2, box.y + box.height / 2); await seekPage.mouse.down();
      await seekPage.mouse.move(box.x + box.width * .65, box.y + box.height / 2, {steps: 5});
      await seekPage.locator('#seek-preview.visible').waitFor(); return box;
    };
    await publishSeekState();
    let seeksBefore = seekCount();
    await beginSeekDrag();
    const dragged = Number(await seekPage.locator('#seek-range').inputValue());
    assert(dragged > 60 && dragged < 90, 'Mouse drag tracks its pointer position');
    assert.equal(seekCount(), seeksBefore, 'Pointer movement previews without sending native work');
    state.elapsed = 13; state.revision++; broadcast(); await seekPage.waitForTimeout(60);
    assert.equal(Number(await seekPage.locator('#seek-range').inputValue()), dragged, 'Progress cannot snap a held thumb back to the native position');
    await seekPage.screenshot({path: path.join(output, 'command-seek-preview-phone.png')});
    await admin.evaluate(() => scrollTo(0, 0)); await admin.locator('#seek-bar').waitFor({state: 'visible'});
    await admin.screenshot({path: path.join(output, 'admin-active-seek.png'), mask: [admin.locator('#remote-url'), admin.locator('#remote-code'), admin.locator('#remote-qr')]});
    await seekPage.mouse.up(); await seekReady();
    assert.equal(seekCount(), seeksBefore + 1, 'Pointer release sends exactly one seek');
    assert.equal(requests.filter(item => item.body.action === 'seek').at(-1).body.position, dragged);
    assert.equal(await seekPage.locator('#seek-preview.visible').count(), 0);

    // Touch events are sent through Chromium's touchscreen device, so pointer
    // capture/default range behavior and touch cancellation are exercised.
    const touch = await seekContext.newCDPSession(seekPage);
    await publishSeekState({state: 'paused', paused: true}); await seekReady();
    let touchBox = await seekPage.locator('#seek-range').boundingBox();
    seeksBefore = seekCount();
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: touchBox.x + touchBox.width * .25, y: touchBox.y + touchBox.height / 2, id: 1}]});
    await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: touchBox.x + touchBox.width * .7, y: touchBox.y + touchBox.height / 2, id: 1}]});
    await seekPage.locator('#seek-preview.visible').waitFor();
    const touchTarget = Number(await seekPage.locator('#seek-range').inputValue());
    assert.equal(seekCount(), seeksBefore);
    await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await seekReady();
    assert.equal(seekCount(), seeksBefore + 1); assert.equal(state.elapsed, touchTarget); assert.equal(state.paused, true);
    touchBox = await seekPage.locator('#seek-range').boundingBox(); seeksBefore = seekCount();
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: touchBox.x + touchBox.width * .35, y: touchBox.y + touchBox.height / 2, id: 2}]});
    await touch.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []});
    assert.equal(seekCount(), seeksBefore, 'Touch cancellation never commits a seek');
    assert.equal(await seekPage.locator('#seek-preview.visible').count(), 0);

    await seekPage.locator('#seek-range').focus(); seeksBefore = seekCount();
    for (let i = 0; i < 3; i++) await seekPage.keyboard.down('ArrowLeft');
    assert.equal(seekCount(), seeksBefore, 'Repeated keyboard input is coalesced until key release');
    await seekPage.keyboard.up('ArrowLeft'); await seekReady();
    assert.equal(seekCount(), seeksBefore + 1);
    assert.equal(await seekPage.evaluate(() => document.activeElement.id), 'seek-range', 'Seeking retains keyboard focus');
    await seekPage.keyboard.press('Home'); await seekReady(); assert.equal(state.elapsed, 0);
    await seekPage.keyboard.press('End'); await seekReady(); assert.equal(state.elapsed, 120);
    assert.equal(state.paused, true, 'Keyboard endpoint seeking preserves pause');

    for (const cancelledBy of ['stop', 'replacement', 'disconnect']) {
      await publishSeekState(); seeksBefore = seekCount(); await beginSeekDrag();
      if (cancelledBy === 'disconnect') await seekPage.evaluate(() => connection(false));
      else if (cancelledBy === 'stop') { state.state = 'stopped'; state.activeCueId = ''; state.stopEpoch++; state.revision++; broadcast(); }
      else { state.generation++; state.transportRevision++; state.revision++; broadcast(); }
      await seekPage.locator('#seek-preview.visible').waitFor({state: 'hidden'}); await seekPage.mouse.up();
      assert.equal(seekCount(), seeksBefore, `${cancelledBy} invalidates the gesture captured before it`);
      if (cancelledBy === 'disconnect') await seekPage.evaluate(() => refreshState());
    }
    await publishSeekState(); rejectTransport = true;
    await seekPage.locator('#seek-range').focus(); await seekPage.keyboard.press('End');
    await seekPage.waitForFunction(() => document.getElementById('notice').textContent.includes('Seeking unavailable'));
    await seekReady(); assert.equal(Number(await seekPage.locator('#seek-range').inputValue()), 12, 'A failed seek restores the authoritative position');
    rejectTransport = false;
    let releaseSeek; transportGate = new Promise(resolve => { releaseSeek = resolve; });
    seeksBefore = seekCount(); await seekPage.keyboard.press('End');
    await seekPage.waitForFunction(() => document.getElementById('seek-range').getAttribute('aria-disabled') === 'true');
    assert.equal(await seekPage.locator('#stop').isDisabled(), false, 'STOP remains available while a seek request is pending');
    await seekPage.locator('#stop').click();
    await seekPage.locator('#seek-bar').waitFor({state: 'hidden'});
    assert.equal(state.state, 'stopped'); assert.equal(state.activeCueId, ''); assert.equal(seekCount(), seeksBefore + 1);
    const replacementCue = state.cues.find(cue => ['audio', 'video'].includes(cue.kind) && cue.id !== seekCue.id) || seekCue;
    state.generation++; state.transportRevision++;
    await publishSeekState({activeCueId: replacementCue.id}); await seekReady();
    assert.equal(await seekPage.locator('#seek-range').getAttribute('aria-disabled'), 'false', 'A new cue remains seekable while an obsolete HTTP response waits');
    transportGate = null; // Only the already-received old request retains the gate.
    await seekPage.locator('#seek-range').focus(); await seekPage.keyboard.press('ArrowRight'); await seekReady();
    assert.equal(state.elapsed, 13); assert.equal(seekCount(), seeksBefore + 2);
    releaseSeek(); await seekPage.waitForTimeout(80);
    assert.equal(state.activeCueId, replacementCue.id); assert.equal(state.state, 'playing'); assert.equal(state.elapsed, 13, 'The late seek response cannot overwrite a new foreground seek');
    await publishSeekState(); await seekReady();
    for (const locale of ['en', 'it']) {
      await seekPage.locator('#language-mode').selectOption(locale);
      for (const [width, height] of [[320, 844], [390, 844], [844, 390]]) {
        await seekPage.setViewportSize({width, height});
        const geometry = await seekPage.evaluate(() => {
          const seek = document.getElementById('seek-bar').getBoundingClientRect(), stop = document.getElementById('stop').getBoundingClientRect();
          return {overflow: document.documentElement.scrollWidth > innerWidth, seekBottom: seek.bottom, stopBottom: stop.bottom, stopTop: stop.top, height: innerHeight};
        });
        assert.equal(geometry.overflow, false, `${locale} seek layout fits ${width}`);
        assert(geometry.seekBottom <= geometry.height + 1 && geometry.stopBottom <= geometry.height + 1 && geometry.stopTop >= 0, `${locale} seek and STOP stay visible at ${width}x${height}`);
      }
    }
    const publicSeekContext = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch:true});
    const publicSeek = await publicSeekContext.newPage(); publicSeek.on('pageerror', e => errors.push(e.message));
    await publicSeek.goto(publicBase + publicPrefix + '/command#token=' + gatewayRemoteToken);
    await publicSeek.locator('#connection.live').waitFor(); await seekReady(publicSeek);
    await publicSeek.locator('#seek-range').focus(); await publicSeek.keyboard.press('ArrowRight'); await seekReady(publicSeek);
    const publicSeekRequest = requests.filter(item => item.body.action === 'seek').at(-1);
    assert.equal(publicSeekRequest.requestPath, publicPrefix + '/api/play', 'Gateway seek uses the deployed endpoint-relative PLAY route');
    assert.equal(publicSeekRequest.body.generation, state.generation);
    // The synthetic host controls HTTP/SSE ordering; these checks verify the
    // browser queue and visible levels without claiming native audio execution.
    state.masterVolume = .75; state.revision++; broadcast();
    await publicSeek.waitForFunction(() => document.getElementById('master-volume').value === '75');
    const masterRequests = () => requests.filter(item => item.requestPath === publicPrefix + '/api/play' && item.body.action === 'volume');
    const masterResponse = value => publicSeek.waitForResponse(response => response.url() === publicBase + publicPrefix + '/api/play' && response.request().postDataJSON()?.action === 'volume' && response.request().postDataJSON()?.volume === value);
    const inputMaster = value => publicSeek.evaluate(value => {
      const range = document.getElementById('master-volume'); range.value = String(value);
      range.dispatchEvent(new Event('input', {bubbles:true}));
    }, value);
    const releaseMaster = event => publicSeek.evaluate(event => document.getElementById('master-volume').dispatchEvent(new Event(event, {bubbles:true})), event);
    const waitForMaster = value => publicSeek.waitForFunction(value => {
      const range = document.getElementById('master-volume');
      return range.value === String(value) && range.getAttribute('aria-valuetext') === `${value}%` && document.getElementById('master-volume-value').value === `${value}%`;
    }, value);
    const beforeVolume = {generation: state.generation, transportRevision: state.transportRevision, elapsed: state.elapsed, activeCueId: state.activeCueId, state: state.state};
    let acceptedMaster = masterResponse(0); await publicSeek.locator('#master-volume').fill('0'); await acceptedMaster; await waitForMaster(0);
    assert.equal(state.masterVolume, 0);
    assert.deepEqual({generation: state.generation, transportRevision: state.transportRevision, elapsed: state.elapsed, activeCueId: state.activeCueId, state: state.state}, beforeVolume, 'Master mute preserves playback/transport');

    // Movement spans more than 200ms, but each new value arrives before the
    // previous value has been stable for 200ms. Only the final value may send.
    let volumeBefore = masterRequests().length;
    const finalInputAt = await publicSeek.evaluate(async () => {
      const range = document.getElementById('master-volume');
      for (const value of [10, 20, 30, 40, 50, 60]) {
        if (value !== 10) await new Promise(resolve => setTimeout(resolve, 70));
        range.value = String(value); range.dispatchEvent(new Event('input', {bubbles:true}));
      }
      return Date.now();
    });
    assert.equal(masterRequests().length, volumeBefore, 'Continuous input cannot send before the final value becomes stable');
    acceptedMaster = masterResponse(.6); await publicSeek.waitForTimeout(100);
    assert.equal(masterRequests().length, volumeBefore, 'The last input must remain stable for the full debounce interval');
    await acceptedMaster; await waitForMaster(60); await publicSeek.waitForTimeout(220);
    assert.equal(masterRequests().length, volumeBefore + 1, 'A stable burst sends exactly one final volume');
    assert.equal(masterRequests().at(-1).body.volume, .6);
    assert(masterRequests().at(-1).receivedAt - finalInputAt >= 185, 'The debounce interval starts at the last input');

    // Use Chromium's real keyboard range events to verify release flushing.
    const keyboardGate = responseGate(); volumePostGate = keyboardGate;
    volumeBefore = masterRequests().length; await publicSeek.locator('#master-volume').focus();
    await publicSeek.keyboard.down('ArrowRight'); assert.equal(await publicSeek.locator('#master-volume').inputValue(), '61');
    assert.equal(masterRequests().length, volumeBefore, 'Keydown previews without an immediate POST');
    const keyReleasedAt = Date.now(); await publicSeek.keyboard.up('ArrowRight'); await keyboardGate.received;
    assert(masterRequests().at(-1).receivedAt - keyReleasedAt < 180, 'Key release flushes before the 200ms debounce expires');
    acceptedMaster = masterResponse(.61); keyboardGate.release(); await acceptedMaster; await waitForMaster(61);
    await publicSeek.evaluate(() => {
      const range = document.getElementById('master-volume');
      for (const type of ['pointerup', 'change', 'blur', 'input', 'change']) range.dispatchEvent(new Event(type, {bubbles:true}));
    });
    await publicSeek.waitForTimeout(250);
    assert.equal(masterRequests().length, volumeBefore + 1, 'Unchanged input and overlapping release events never duplicate an accepted value');

    const pointerGate = responseGate(); volumePostGate = pointerGate;
    volumeBefore = masterRequests().length;
    const masterBox = await publicSeek.locator('#master-volume').boundingBox();
    await publicSeek.mouse.move(masterBox.x + masterBox.width * .25, masterBox.y + masterBox.height / 2); await publicSeek.mouse.down();
    await publicSeek.mouse.move(masterBox.x + masterBox.width * .55, masterBox.y + masterBox.height / 2, {steps:3});
    await publicSeek.mouse.move(masterBox.x + masterBox.width * .55, masterBox.y + masterBox.height + 40);
    const pointerValue = Number(await publicSeek.locator('#master-volume').inputValue());
    assert.equal(masterRequests().length, volumeBefore, 'A short pointer drag previews before release');
    const pointerReleasedAt = Date.now(); await publicSeek.mouse.up(); await pointerGate.received;
    assert(masterRequests().at(-1).receivedAt - pointerReleasedAt < 180, 'Pointer release outside the slider flushes the captured final value');
    assert.equal(masterRequests().at(-1).body.volume, pointerValue / 100);
    acceptedMaster = masterResponse(pointerValue / 100); pointerGate.release(); await acceptedMaster; await waitForMaster(pointerValue);
    await publicSeek.waitForTimeout(220); assert.equal(masterRequests().length, volumeBefore + 1, 'Pointerup and native change together send only once');

    const masterTouch = await publicSeekContext.newCDPSession(publicSeek), touchVolumeGate = responseGate(); volumePostGate = touchVolumeGate;
    volumeBefore = masterRequests().length;
    await masterTouch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:masterBox.x + masterBox.width * .25, y:masterBox.y + masterBox.height / 2, id:3}]});
    await masterTouch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:masterBox.x + masterBox.width * .75, y:masterBox.y + masterBox.height / 2, id:3}]});
    const touchVolumeValue = Number(await publicSeek.locator('#master-volume').inputValue());
    assert(touchVolumeValue > 60 && touchVolumeValue < 90, 'Native touch movement previews its final slider value');
    assert.equal(masterRequests().length, volumeBefore, 'A short touch drag previews before release');
    const touchReleasedAt = Date.now(); await masterTouch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]}); await touchVolumeGate.received;
    assert(masterRequests().at(-1).receivedAt - touchReleasedAt < 180, 'Touch release flushes before the debounce expires');
    assert.equal(masterRequests().at(-1).body.volume, touchVolumeValue / 100);
    acceptedMaster = masterResponse(touchVolumeValue / 100); touchVolumeGate.release(); await acceptedMaster; await waitForMaster(touchVolumeValue);
    await publicSeek.waitForTimeout(220); assert.equal(masterRequests().length, volumeBefore + 1, 'Touch release and native change together send only once');

    const firstVolume = responseGate({broadcast:false}); volumePostGate = firstVolume;
    volumeBefore = masterRequests().length; await inputMaster(30); await releaseMaster('change'); await firstVolume.received;
    for (const value of [44, 65, 82]) { await inputMaster(value); await publicSeek.waitForTimeout(70); }
    await releaseMaster('change'); await publicSeek.waitForTimeout(220);
    assert.equal(masterRequests().length, volumeBefore + 1, 'Only one volume POST can be in flight');
    assert.equal(await publicSeek.locator('#master-volume').isDisabled(), false, 'The slider stays editable while an earlier POST waits');
    broadcast(firstVolume.snapshot); await publicSeek.waitForTimeout(60); await waitForMaster(82);
    const nextVolume = responseGate({broadcast:false}), prohibitedRead = responseGate({requestPath:publicPrefix + '/api/state'});
    volumePostGate = nextVolume; stateReadGate = prohibitedRead;
    const beforeFirstAck = requests.length, firstAckAt = Date.now(); firstVolume.release();
    await Promise.race([nextVolume.received, publicSeek.waitForTimeout(1200).then(() => { throw new Error('The newest pending master volume did not drain immediately after acknowledgement'); })]);
    assert.equal(masterRequests().length, volumeBefore + 2);
    assert.equal(masterRequests().at(-1).body.volume, .82, 'Acknowledgement drains only the newest queued value');
    assert(masterRequests().at(-1).receivedAt - firstAckAt < 180, 'An acknowledged request does not restart the debounce for an already stable/released target');
    assert.equal(requests.slice(beforeFirstAck).some(item => item.requestPath === publicPrefix + '/api/state'), false, 'A successful volume POST does not wait for a redundant state GET before draining');
    stateReadGate = null; prohibitedRead.release();
    await inputMaster(82); await releaseMaster('pointerup'); await releaseMaster('change'); await releaseMaster('blur');
    acceptedMaster = masterResponse(.82); nextVolume.release(); await acceptedMaster;
    broadcast(firstVolume.snapshot); await publicSeek.waitForTimeout(250); await waitForMaster(82);
    assert.equal(masterRequests().length, volumeBefore + 2, 'Releasing the same in-flight value cannot queue a duplicate');
    broadcast(nextVolume.snapshot); await waitForMaster(82);

    // A second controller can change the host while our old acknowledgement
    // waits. Repeating our first target is then a fresh user intent, not a duplicate.
    const competingVolume = responseGate({broadcast:false}); volumePostGate = competingVolume;
    volumeBefore = masterRequests().length; await inputMaster(50); await releaseMaster('change'); await competingVolume.received;
    broadcast(competingVolume.snapshot); state.masterVolume = .4; state.revision++; broadcast(); await publicSeek.waitForTimeout(60);
    await inputMaster(50); await releaseMaster('change');
    const restoreIntent = responseGate(); volumePostGate = restoreIntent; competingVolume.release();
    await Promise.race([restoreIntent.received, publicSeek.waitForTimeout(1200).then(() => { throw new Error('A newer controller state incorrectly deduplicated the final user volume intent'); })]);
    assert.equal(masterRequests().length, volumeBefore + 2); assert.equal(masterRequests().at(-1).body.volume, .5);
    acceptedMaster = masterResponse(.5); restoreIntent.release(); await acceptedMaster; await waitForMaster(50);

    // An old GET can finish after a newer accepted POST when no fresh SSE has
    // arrived. The acknowledged slider level must remain visible.
    const oldStateRead = responseGate({requestPath:publicPrefix + '/api/state'}); stateReadGate = oldStateRead;
    const delayedRead = publicSeek.evaluate(() => refreshState()); await oldStateRead.received;
    const newerVolume = responseGate({broadcast:false}); volumePostGate = newerVolume;
    await inputMaster(88); await releaseMaster('change'); await newerVolume.received;
    acceptedMaster = masterResponse(.88); newerVolume.release(); await acceptedMaster;
    oldStateRead.release(); await delayedRead; await publicSeek.waitForTimeout(80); await waitForMaster(88);
    broadcast(newerVolume.snapshot); await waitForMaster(88);

    rejectVolume = true; acceptedMaster = masterResponse(.2); await inputMaster(20); await releaseMaster('change');
    assert.equal((await acceptedMaster).status(), 503);
    await publicSeek.waitForFunction(() => document.getElementById('notice').textContent.includes('Volume change is unconfirmed'));
    await waitForMaster(88); assert.equal(state.masterVolume, .88, 'A rejected master level restores the last host value'); rejectVolume = false;

    const stoppedVolume = responseGate({broadcast:false}); volumePostGate = stoppedVolume;
    volumeBefore = masterRequests().length; await inputMaster(40); await releaseMaster('change'); await stoppedVolume.received;
    await inputMaster(90); await releaseMaster('change');
    assert.equal(await publicSeek.locator('#stop').isDisabled(), false, 'STOP stays available while volume HTTP acknowledgement waits');
    await publicSeek.locator('#stop').click(); await publicSeek.waitForFunction(() => document.getElementById('play-state').textContent === 'stopped'); await waitForMaster(40);
    acceptedMaster = masterResponse(.4); stoppedVolume.release(); await acceptedMaster; broadcast(stoppedVolume.snapshot);
    await publicSeek.waitForTimeout(250); await waitForMaster(40);
    assert.equal(masterRequests().length, volumeBefore + 1, 'STOP discards queued targets from the previous stop epoch, including after late HTTP/SSE');

    const confirmedVolume = responseGate({broadcast:false}); volumePostGate = confirmedVolume;
    await inputMaster(67); await releaseMaster('change'); await confirmedVolume.received;
    acceptedMaster = masterResponse(.67); confirmedVolume.release(); await acceptedMaster; await publicSeek.waitForTimeout(40); await waitForMaster(67);
    assert.equal(await publicSeek.evaluate(() => state.masterVolume), .4, 'The accepted level is visible before its full-state SSE arrives');
    const waitingStop = responseGate({broadcast:false}); stopPostGate = waitingStop;
    await publicSeek.locator('#stop').click(); await waitingStop.received;
    assert.equal(await publicSeek.locator('#master-volume').isDisabled(), true, 'A pending local STOP prevents fresh volume targets');
    await waitForMaster(67);
    assert.equal(await publicSeek.evaluate(() => state.masterVolume), .4, 'STOP preserves the acknowledged level while its authoritative state is delayed');
    broadcast(waitingStop.snapshot); await waitForMaster(67);
    const stopResponse = publicSeek.waitForResponse(response => response.url() === publicBase + publicPrefix + '/api/stop');
    waitingStop.release(); await stopResponse; await publicSeek.waitForFunction(() => !document.getElementById('master-volume').disabled);

    const escapedVolume = responseGate({broadcast:false}); volumePostGate = escapedVolume;
    volumeBefore = masterRequests().length; await inputMaster(43); await releaseMaster('change'); await escapedVolume.received;
    await inputMaster(90); await releaseMaster('change'); await publicSeek.locator('#language-mode').focus();
    const waitingEscape = responseGate({broadcast:false}); stopPostGate = waitingEscape;
    const emergencyBefore = requests.filter(item => item.requestPath === publicPrefix + '/api/emergency-stop').length;
    await publicSeek.keyboard.press('Escape'); await waitingEscape.received;
    assert.equal(requests.filter(item => item.requestPath === publicPrefix + '/api/emergency-stop').length, emergencyBefore + 1, 'Escape from another focused control sends emergency STOP');
    assert.equal(await publicSeek.locator('#master-volume').isDisabled(), true, 'Emergency STOP reserves the volume control before its state arrives');
    acceptedMaster = masterResponse(.43); escapedVolume.release(); await acceptedMaster; await publicSeek.waitForTimeout(80); await waitForMaster(67);
    assert.equal(masterRequests().length, volumeBefore + 1, 'Escape immediately cancels the queued target and old acknowledgement before stop-epoch SSE');
    broadcast(waitingEscape.snapshot); await waitForMaster(43);
    const emergencyResponse = publicSeek.waitForResponse(response => response.url() === publicBase + publicPrefix + '/api/emergency-stop');
    waitingEscape.release(); await emergencyResponse; await publicSeek.waitForFunction(() => !document.getElementById('master-volume').disabled);
    broadcast(escapedVolume.snapshot); await publicSeek.waitForTimeout(250); await waitForMaster(43);
    assert.equal(masterRequests().length, volumeBefore + 1, 'Late emergency-stop-era HTTP/SSE cannot revive the cancelled volume target');

    const oldInstanceVolume = responseGate({broadcast:false}); volumePostGate = oldInstanceVolume;
    volumeBefore = masterRequests().length; await inputMaster(45); await releaseMaster('change'); await oldInstanceVolume.received;
    await inputMaster(95); await releaseMaster('change');
    state.instanceId = 'browser-fixture-volume-restart'; state.revision = 1; state.masterVolume = .65; broadcast();
    await waitForMaster(65); acceptedMaster = masterResponse(.45); oldInstanceVolume.release(); await acceptedMaster;
    await publicSeek.waitForTimeout(250); await waitForMaster(65);
    assert.equal(masterRequests().length, volumeBefore + 1, 'A new host instance clears the old target and ignores its late acknowledgement');

    acceptedMaster = masterResponse(.75); await publicSeek.locator('#master-volume').fill('75'); await acceptedMaster; await waitForMaster(75);
    assert.equal(masterRequests().at(-1).requestPath, publicPrefix + '/api/play', 'Gateway volume uses the deployed endpoint-relative PLAY route');
    const topVolume = await publicSeek.locator('#master-volume-control').boundingBox(), identity = await publicSeek.locator('.identity').boundingBox();
    assert(topVolume.y < identity.y && topVolume.x >= 0 && topVolume.x + topVolume.width <= 391, 'Master speaker slider is above the remote header and fits the phone');
    await publicSeek.locator('#language-mode').selectOption('it');
    assert.equal(await publicSeek.locator('#master-volume').getAttribute('aria-valuetext'), '75%');
    assert.equal(await publicSeek.getByText('Volume generale', {exact:true}).count(), 1);

    const volumeAdminContext = await browser.newContext({viewport:{width:1280, height:900}, hasTouch:true});
    const volumeAdmin = await volumeAdminContext.newPage(); volumeAdmin.on('pageerror', e => errors.push(e.message));
    await volumeAdmin.goto(adminBase + '/admin'); await volumeAdmin.locator('#connection.live').waitFor();
    const audioVolumeCue = config.cues.find(cue => ['audio', 'video'].includes(cue.cache.media.kind));
    const trackRange = volumeAdmin.locator(`#track-volume-${audioVolumeCue.id}`);
    const trackOutput = volumeAdmin.locator('.track-volume-control').filter({has:trackRange}).locator('output');
    const trackResponse = (value, cueId = audioVolumeCue.id) => volumeAdmin.waitForResponse(response => response.url() === adminBase + '/api/playlist/volume' && response.request().postDataJSON()?.cueId === cueId && response.request().postDataJSON()?.volume === value);
    const trackRequests = () => requests.filter(item => item.listenerRole === 'admin' && item.path === '/api/playlist/volume');
    const trackCheckpoint = () => ({count:trackRequests().length, revision:config.playlistRevision});
    const assertTrackWrites = (before, count, message) => {
      assert.equal(trackRequests().length, before.count + count, message);
      assert.equal(config.playlistRevision, before.revision + count, `${message}: each meaningful save advances the playlist revision once`);
      assert.equal(state.playlistRevision, config.playlistRevision);
    };
    const inputTrack = (raw, cueId = audioVolumeCue.id) => volumeAdmin.evaluate(({raw, cueId}) => {
      const range = document.getElementById(`track-volume-${cueId}`); range.value = String(raw);
      range.dispatchEvent(new Event('input', {bubbles:true})); return Date.now();
    }, {raw, cueId});
    const releaseTrack = (type = 'change', cueId = audioVolumeCue.id) => volumeAdmin.evaluate(({type, cueId}) => {
      document.getElementById(`track-volume-${cueId}`).dispatchEvent(new Event(type, {bubbles:true}));
    }, {type, cueId});
    const waitTrackGate = gate => Promise.race([gate.received, volumeAdmin.waitForTimeout(1500).then(() => { throw new Error('Track save did not reach its controlled response gate'); })]);
    const acceptTrackGate = async (gate, value, cueId = audioVolumeCue.id) => {
      const response = trackResponse(value, cueId); gate.release();
      assert.equal((await response).status(), 200); await volumeAdmin.waitForTimeout(30);
    };
    const trackLabel = async label => {
      await volumeAdmin.waitForFunction(({id, label}) => {
        const range = document.getElementById(id); return range.getAttribute('aria-valuetext') === label && range.closest('.track-volume-control').querySelector('output').value === label;
      }, {id:`track-volume-${audioVolumeCue.id}`, label});
      assert.equal(await trackOutput.textContent(), label, 'The signed track level is visible as well as exposed to assistive technology');
    };
    await trackRange.waitFor(); assert.equal(await trackRange.inputValue(), String(Math.round(100 * (audioVolumeCue.volume ?? .5))));
    assert.equal(await trackRange.getAttribute('min'), '0'); assert.equal(await trackRange.getAttribute('max'), '100');
    let acceptedTrack;
    if (Number(await trackRange.inputValue()) !== 50) {
      acceptedTrack = trackResponse(.5); await trackRange.fill('50'); await acceptedTrack;
    }
    await trackLabel('0%');
    assert.equal(await trackRange.inputValue(), '50', 'The center remains native normalized volume .5');

    // Continuous movement lasts longer than 200ms. No accepted write or
    // playlist revision may occur until the final value has been quiet 200ms.
    let trackBefore = trackCheckpoint();
    const trackFinalInputAt = await volumeAdmin.evaluate(async id => {
      const range = document.getElementById(id);
      for (const raw of [10, 20, 30, 40, 55, 65]) {
        if (raw !== 10) await new Promise(resolve => setTimeout(resolve, 70));
        range.value = String(raw); range.dispatchEvent(new Event('input', {bubbles:true}));
      }
      return Date.now();
    }, `track-volume-${audioVolumeCue.id}`);
    assertTrackWrites(trackBefore, 0, 'Continuous track movement cannot persist intermediate values');
    acceptedTrack = trackResponse(.65); await volumeAdmin.waitForTimeout(100);
    assertTrackWrites(trackBefore, 0, 'The track deadline starts at its final input');
    assert.equal((await acceptedTrack).status(), 200); await trackLabel('+30%'); await volumeAdmin.waitForTimeout(220);
    assertTrackWrites(trackBefore, 1, 'A stable track burst persists only its final value');
    assert(trackRequests().at(-1).receivedAt - trackFinalInputAt >= 185, 'Track saving requires 200ms of quiet after the latest value');

    trackBefore = trackCheckpoint(); await inputTrack(65);
    for (const type of ['pointerup', 'change', 'blur', 'change']) await releaseTrack(type);
    await volumeAdmin.waitForTimeout(230);
    await inputTrack(40); await volumeAdmin.waitForTimeout(70); await inputTrack(65); await volumeAdmin.waitForTimeout(230);
    await releaseTrack(); await volumeAdmin.waitForTimeout(30);
    assertTrackWrites(trackBefore, 0, 'Unchanged values and returning to the saved level do not write a playlist');

    // Chromium emits input AND change on range keydown. Neither may flush
    // while the adjustment key is held; the real keyup must flush immediately.
    const trackKeyboardGate = responseGate(); trackVolumeWriteGate = trackKeyboardGate;
    trackBefore = trackCheckpoint(); await trackRange.focus(); await volumeAdmin.keyboard.down('ArrowRight');
    assert.equal(await trackRange.inputValue(), '66');
    await volumeAdmin.waitForTimeout(300);
    assertTrackWrites(trackBefore, 0, 'Native track keydown previews without saving through its change event');
    const trackKeyReleasedAt = Date.now(); await volumeAdmin.keyboard.up('ArrowRight'); await waitTrackGate(trackKeyboardGate);
    assert(trackRequests().at(-1).receivedAt - trackKeyReleasedAt < 180, 'Track key release flushes before the debounce interval');
    assertTrackWrites(trackBefore, 1, 'Track keyboard release accepts one save');
    await acceptTrackGate(trackKeyboardGate, .66); await trackLabel('+32%');

    const trackBlurGate = responseGate(); trackVolumeWriteGate = trackBlurGate;
    trackBefore = trackCheckpoint(); await trackRange.focus(); await inputTrack(79);
    assertTrackWrites(trackBefore, 0, 'An enabled focused track previews until user release');
    const trackBlurAt = Date.now(); await volumeAdmin.locator('#language-mode').focus(); await waitTrackGate(trackBlurGate);
    assert(trackRequests().at(-1).receivedAt - trackBlurAt < 180, 'Moving focus away from an enabled track flushes immediately');
    await acceptTrackGate(trackBlurGate, .79); await volumeAdmin.waitForTimeout(220);
    assertTrackWrites(trackBefore, 1, 'Enabled blur persists exactly one track value');

    // Use actual mouse input: movement and a stationary hold both outlast the
    // former debounce. Native release inside/outside must end dragging fully.
    await verifyMouseTrackDrag(volumeAdmin, trackRange, {refreshWhileHeld:true});
    await verifyMouseTrackDrag(volumeAdmin, trackRange, {outside:true, refreshWhileHeld:true});

    const trackTouch = await volumeAdminContext.newCDPSession(volumeAdmin);
    let trackBox = await trackRange.boundingBox();
    const trackTouchGate = responseGate(); trackVolumeWriteGate = trackTouchGate; trackBefore = trackCheckpoint();
    await trackTouch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:trackBox.x + trackBox.width * .25, y:trackBox.y + trackBox.height / 2}]});
    await trackTouch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:trackBox.x + trackBox.width * .75, y:trackBox.y + trackBox.height / 2}]});
    const trackTouchRaw = Number(await trackRange.inputValue());
    assert(trackTouchRaw >= 60 && trackTouchRaw <= 90, 'A real touch gesture changes track volume');
    await volumeAdmin.waitForTimeout(300);
    assertTrackWrites(trackBefore, 0, 'Track touch movement previews before release');
    const trackTouchReleasedAt = Date.now(); await trackTouch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]}); await waitTrackGate(trackTouchGate);
    assert(trackRequests().at(-1).receivedAt - trackTouchReleasedAt < 180, 'Touch release flushes track volume immediately');
    assert.equal(trackRequests().at(-1).body.volume, trackTouchRaw / 100);
    await acceptTrackGate(trackTouchGate, trackTouchRaw / 100); await volumeAdmin.waitForTimeout(220);
    assertTrackWrites(trackBefore, 1, 'Touch release persists one track value'); await trackTouch.detach();

    // Delay the full-playlist acknowledgement and its SSE independently. The
    // input remains editable and only the newest ready target follows the ACK.
    const firstTrackSave = responseGate({broadcast:false}); trackVolumeWriteGate = firstTrackSave;
    trackBefore = trackCheckpoint(); await inputTrack(30); await releaseTrack(); await waitTrackGate(firstTrackSave);
    assert.equal(await trackRange.isDisabled(), false, 'Track sliders remain editable during a pending save');
    for (const raw of [40, 65, 82]) { await inputTrack(raw); await volumeAdmin.waitForTimeout(70); }
    await releaseTrack(); await volumeAdmin.waitForTimeout(220);
    assertTrackWrites(trackBefore, 1, 'A held track acknowledgement permits only one in-flight write');
    broadcast(firstTrackSave.stateSnapshot); await trackLabel('+64%');
    assert.equal(await trackRange.inputValue(), '82', 'An older accepted SSE does not snap the newer track draft');
    const latestTrackSave = responseGate(); trackVolumeWriteGate = latestTrackSave;
    const heldTrackStateRead = responseGate();
    const holdTrackState = async route => { heldTrackStateRead.entered(); await heldTrackStateRead.released; await route.continue(); };
    await volumeAdmin.route(adminBase + '/api/state', holdTrackState);
    const firstTrackAckAt = Date.now(); await acceptTrackGate(firstTrackSave, .30); await waitTrackGate(latestTrackSave);
    assert(trackRequests().at(-1).receivedAt - firstTrackAckAt < 180, 'A ready track target drains immediately after the accepted playlist');
    heldTrackStateRead.release(); await volumeAdmin.unrouteAll({behavior:'wait'});
    assert.equal(trackRequests().at(-1).body.volume, .82);
    assert.equal(trackRequests().at(-1).body.expectedRevision, trackBefore.revision + 1, 'A queued track target uses the acknowledged revision');
    assertTrackWrites(trackBefore, 2, 'Only the newest queued track target is persisted');
    await inputTrack(82); await releaseTrack(); await acceptTrackGate(latestTrackSave, .82);
    await volumeAdmin.waitForTimeout(230); await trackLabel('+64%');
    assertTrackWrites(trackBefore, 2, 'Returning to the in-flight accepted value does not write it again');

    const movingTrackSave = responseGate(); trackVolumeWriteGate = movingTrackSave;
    trackBefore = trackCheckpoint(); await inputTrack(24); await releaseTrack(); await waitTrackGate(movingTrackSave);
    const movingTrackFinalAt = await inputTrack(68); acceptedTrack = trackResponse(.68);
    await volumeAdmin.waitForTimeout(50); await acceptTrackGate(movingTrackSave, .24); await volumeAdmin.waitForTimeout(70);
    assertTrackWrites(trackBefore, 1, 'An ACK does not flush a newer track value that is still inside its quiet interval');
    assert.equal((await acceptedTrack).status(), 200);
    assert(trackRequests().at(-1).receivedAt - movingTrackFinalAt >= 185, 'A pending track value retains its original final-input deadline');
    await volumeAdmin.waitForTimeout(30); assertTrackWrites(trackBefore, 2, 'A delayed save then a stable newer target advances two revisions');

    const awayFromSavedTrack = responseGate({broadcast:false}); trackVolumeWriteGate = awayFromSavedTrack;
    trackBefore = trackCheckpoint(); await inputTrack(24); await releaseTrack(); await waitTrackGate(awayFromSavedTrack);
    await inputTrack(68); await releaseTrack();
    assertTrackWrites(trackBefore, 1, 'Returning to the previous saved level waits for the earlier write');
    const restorePreviousTrack = responseGate(); trackVolumeWriteGate = restorePreviousTrack;
    await acceptTrackGate(awayFromSavedTrack, .24); await waitTrackGate(restorePreviousTrack);
    assert.equal(trackRequests().at(-1).body.volume, .68, 'A different in-flight save cannot erase the intent to restore the previous level');
    assert.equal(trackRequests().at(-1).body.expectedRevision, trackBefore.revision + 1);
    await acceptTrackGate(restorePreviousTrack, .68); await volumeAdmin.waitForTimeout(230); await trackLabel('+36%');
    assertTrackWrites(trackBefore, 2, 'Moving back during a save persists the earlier write and exactly one restoration');

    const secondVolumeCue = config.cues.find(cue => cue.id !== audioVolumeCue.id && ['audio', 'video'].includes(cue.cache.media.kind));
    assert(secondVolumeCue, 'The fixture provides two independently adjustable tracks');
    const secondSavedRaw = Math.round(100 * (secondVolumeCue.volume ?? .5));
    // Editing A, then B, then A again must let B's earlier quiet deadline win.
    trackBefore = trackCheckpoint(); await inputTrack(20); await volumeAdmin.waitForTimeout(70);
    const secondFinalAt = await inputTrack(75, secondVolumeCue.id); await volumeAdmin.waitForTimeout(70);
    const firstFinalAt = await inputTrack(25); const secondAccepted = trackResponse(.75, secondVolumeCue.id), firstAccepted = trackResponse(.25);
    await volumeAdmin.waitForTimeout(70); assertTrackWrites(trackBefore, 0, 'Neither track saves during interleaved movement');
    assert.equal((await secondAccepted).status(), 200);
    const firstIndependentWrite = trackRequests()[trackBefore.count];
    assert.equal(firstIndependentWrite.body.cueId, secondVolumeCue.id, 'Each track keeps its own deadline instead of sharing a restarted timer');
    assert(firstIndependentWrite.receivedAt - secondFinalAt >= 185 && firstIndependentWrite.receivedAt - firstFinalAt < 185, 'The earlier stable track saves while the re-edited track still waits');
    assert.equal((await firstAccepted).status(), 200);
    assert(trackRequests().at(-1).receivedAt - firstFinalAt >= 185);
    await volumeAdmin.waitForTimeout(30); assertTrackWrites(trackBefore, 2, 'Independent stable tracks each advance one revision');

    // Releasing A marks only A ready. B must still finish its own quiet period.
    trackBefore = trackCheckpoint(); const unreleasedTrackAt = await inputTrack(63, secondVolumeCue.id); await volumeAdmin.waitForTimeout(70);
    const releasedTrackSave = responseGate(); trackVolumeWriteGate = releasedTrackSave;
    await inputTrack(35); const releasedTrackAt = Date.now(); await releaseTrack(); await waitTrackGate(releasedTrackSave);
    assert.equal(trackRequests().at(-1).body.cueId, audioVolumeCue.id);
    assert(trackRequests().at(-1).receivedAt - releasedTrackAt < 180);
    assertTrackWrites(trackBefore, 1, 'Release saves only the released track');
    acceptedTrack = trackResponse(.63, secondVolumeCue.id); await acceptTrackGate(releasedTrackSave, .35); await volumeAdmin.waitForTimeout(40);
    assertTrackWrites(trackBefore, 1, 'Releasing another cue cannot prematurely flush a moving track');
    assert.equal((await acceptedTrack).status(), 200);
    assert(trackRequests().at(-1).receivedAt - unreleasedTrackAt >= 185);
    await volumeAdmin.waitForTimeout(30); assertTrackWrites(trackBefore, 2, 'The other track saves once its own deadline expires');

    acceptedTrack = trackResponse(secondSavedRaw / 100, secondVolumeCue.id);
    await volumeAdmin.locator(`#track-volume-${secondVolumeCue.id}`).fill(String(secondSavedRaw)); await acceptedTrack;
    acceptedTrack = trackResponse(.5); await trackRange.fill('50'); await acceptedTrack; await trackLabel('0%');

    // A structural host edit must rebuild rows even with a focused slider.
    // Preserve the valid cue draft/deadline and reject callbacks from old DOM.
    await trackRange.focus(); const oldTrackControl = await trackRange.elementHandle();
    await oldTrackControl.evaluate(node => {
      window.__trackReorderEvents = [];
      for (const type of ['blur', 'change', 'lostpointercapture']) node.addEventListener(type, () => {
        window.__trackReorderEvents.push({type, at:Date.now(), disabled:node.disabled, connected:node.isConnected});
      });
    });
    const reorderedTrackSave = responseGate({broadcast:false}); trackVolumeWriteGate = reorderedTrackSave;
    const reorderInputAt = await inputTrack(27);
    const originalCueOrder = config.cues.map(cue => cue.id), firstTrackIndex = config.cues.findIndex(cue => cue.id === audioVolumeCue.id), secondTrackIndex = config.cues.findIndex(cue => cue.id === secondVolumeCue.id);
    [config.cues[firstTrackIndex], config.cues[secondTrackIndex]] = [config.cues[secondTrackIndex], config.cues[firstTrackIndex]];
    state.cues = config.cues.map((cue, index) => ({...state.cues.find(item => item.id === cue.id), position:index + 1}));
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    trackBefore = trackCheckpoint();
    const reorderedTracks = volumeAdmin.waitForResponse(response => response.url() === adminBase + '/api/playlist' && response.request().method() === 'GET');
    await volumeAdmin.locator('#reload-playlist').dispatchEvent('click'); await reorderedTracks;
    await volumeAdmin.waitForFunction(node => !node.isConnected, oldTrackControl);
    assert.equal(await trackRange.inputValue(), '27', 'Reordering tracks preserves the draft on its cue ID');
    await oldTrackControl.evaluate(node => {
      node.value = '91'; node.dispatchEvent(new Event('input', {bubbles:true}));
      for (const type of ['change', 'pointerup', 'blur']) node.dispatchEvent(new Event(type, {bubbles:true}));
      node.dispatchEvent(new KeyboardEvent('keyup', {key:'ArrowRight', bubbles:true}));
    });
    await waitTrackGate(reorderedTrackSave);
    assert.equal(trackRequests().at(-1).body.cueId, audioVolumeCue.id); assert.equal(trackRequests().at(-1).body.volume, .27);
    const reorderSaveDelay = trackRequests().at(-1).receivedAt - reorderInputAt;
    assert(reorderSaveDelay >= 185, `Rebuilding focused rows cannot flush a still-moving track draft (${reorderSaveDelay}ms; events ${JSON.stringify(await volumeAdmin.evaluate(() => window.__trackReorderEvents))})`);
    assertTrackWrites(trackBefore, 1, 'Detached track callbacks cannot replace or duplicate the preserved target');
    await acceptTrackGate(reorderedTrackSave, .27); await trackLabel('-46%'); await oldTrackControl.dispose();
    const originalTrackLabel = config.cues.find(cue => cue.id === audioVolumeCue.id).label;
    const secondTrackLabel = config.cues.find(cue => cue.id === secondVolumeCue.id).label;
    const reorderedTrackLabel = volumeAdmin.locator('.playlist-row').filter({has:trackRange}).locator('input[maxlength="512"]');
    let reorderedLabelSave = volumeAdmin.waitForResponse(response => response.url() === adminBase + '/api/playlist' && response.request().method() === 'PUT');
    await reorderedTrackLabel.fill(originalTrackLabel + ' reorder check'); await reorderedTrackLabel.press('Tab'); await reorderedLabelSave;
    assert.equal(config.cues.find(cue => cue.id === audioVolumeCue.id).label, originalTrackLabel + ' reorder check', 'The displayed track label edits its own cue after a reorder');
    assert.equal(config.cues.find(cue => cue.id === secondVolumeCue.id).label, secondTrackLabel, 'A stale row index cannot rename the other cue');
    reorderedLabelSave = volumeAdmin.waitForResponse(response => response.url() === adminBase + '/api/playlist' && response.request().method() === 'PUT');
    await reorderedTrackLabel.fill(originalTrackLabel); await reorderedTrackLabel.press('Tab'); await reorderedLabelSave;
    const restoredTrackControl = await trackRange.elementHandle();
    config.cues.sort((a, b) => originalCueOrder.indexOf(a.id) - originalCueOrder.indexOf(b.id));
    state.cues = config.cues.map((cue, index) => ({...state.cues.find(item => item.id === cue.id), position:index + 1}));
    config.playlistRevision++; state.playlistRevision = config.playlistRevision; state.revision++; broadcast();
    const originalTracks = volumeAdmin.waitForResponse(response => response.url() === adminBase + '/api/playlist' && response.request().method() === 'GET');
    await volumeAdmin.locator('#reload-playlist').dispatchEvent('click'); await originalTracks;
    // The response can arrive before Admin applies the structural reload.
    // Start the independent reset only after the original rows are restored.
    await volumeAdmin.waitForFunction(({node, order}) => {
      const rendered = [...playlistRows.keys()];
      return !node.isConnected && !playlistBusy && rendered.length === order.length && rendered.every((id, index) => id === order[index]);
    }, {node: restoredTrackControl, order: originalCueOrder});
    await restoredTrackControl.dispose();
    acceptedTrack = trackResponse(.5); await trackRange.fill('50'); await acceptedTrack; await trackLabel('0%');

    for (const [raw, label] of [[0, '-100%'], [25, '-50%'], [75, '+50%'], [100, '+100%'], [23, '-54%']]) {
      acceptedTrack = trackResponse(raw / 100); await trackRange.fill(String(raw)); await acceptedTrack; await trackLabel(label);
      assert.equal(config.cues.find(cue => cue.id === audioVolumeCue.id).volume, raw / 100, 'Signed track labels retain the normalized native gain');
    }
    assert.equal(config.cues.find(cue => cue.id === audioVolumeCue.id).volume, .23);
    const exported = await volumeAdmin.evaluate(() => api('GET', '/api/playlist/export'));
    assert.equal(exported.cues.find(cue => cue.id === audioVolumeCue.id).volume, .23, 'Playlist export keeps track volume');
    await volumeAdmin.reload(); await volumeAdmin.locator('#connection.live').waitFor();
    assert.equal(await volumeAdmin.locator(`#track-volume-${audioVolumeCue.id}`).inputValue(), '23', 'Track volume survives reloading Admin');
    await trackLabel('-54%');
    for (const cue of config.cues.filter(cue => cue.cache.media.kind === 'image')) {
      assert.equal(await volumeAdmin.locator(`#track-volume-${cue.id}`).isVisible(), false, 'Images have no volume slider');
    }
    const failedTrackRevision = config.playlistRevision;
    rejectTrackVolume = true; acceptedTrack = trackResponse(.75); await trackRange.fill('75');
    assert.equal((await acceptedTrack).status(), 503);
    await volumeAdmin.waitForFunction(() => document.getElementById('notice').textContent.includes('Track volume was not saved'));
    await trackLabel('-54%'); assert.equal(await trackRange.inputValue(), '23');
    assert.equal(config.cues.find(cue => cue.id === audioVolumeCue.id).volume, .23, 'A failed save restores the visible and accessible confirmed level');
    assert.equal(config.playlistRevision, failedTrackRevision, 'A rejected track save never advances the saved playlist revision'); rejectTrackVolume = false;
    for (const locale of ['en', 'it']) {
      await volumeAdmin.locator('#language-mode').selectOption(locale); await publicSeek.locator('#language-mode').selectOption(locale);
      await trackLabel('-54%'); await waitForMaster(75);
      for (const [width, height] of [[320, 844], [390, 844], [844, 390], [1280, 800]]) {
        await volumeAdmin.setViewportSize({width, height}); await publicSeek.setViewportSize({width, height});
        await trackRange.scrollIntoViewIfNeeded();
        const geometry = await volumeAdmin.evaluate(id => {
          const range = document.getElementById(id), output = range.closest('.track-volume-control').querySelector('output');
          return {overflow: document.documentElement.scrollWidth > innerWidth, range: range.getBoundingClientRect().toJSON(), output:output.getBoundingClientRect().toJSON()};
        }, `track-volume-${audioVolumeCue.id}`);
        assert.equal(geometry.overflow, false, `${locale} Admin volume fits ${width}`);
        assert(geometry.range.width > 40 && geometry.range.left >= 0 && geometry.range.right <= width + 1 && geometry.output.left >= 0 && geometry.output.right <= width + 1, `${locale} signed track level and slider remain visible at ${width}`);
        const remoteGeometry = await publicSeek.evaluate(() => {
          const master = document.getElementById('master-volume-control').getBoundingClientRect(), stop = document.getElementById('stop').getBoundingClientRect();
          return {overflow:document.documentElement.scrollWidth > innerWidth, master:master.toJSON(), stop:stop.toJSON()};
        });
        assert.equal(remoteGeometry.overflow, false, `${locale} Remote volume fits ${width}`);
        assert(remoteGeometry.master.left >= 0 && remoteGeometry.master.right <= width + 1 && remoteGeometry.stop.top >= 0 && remoteGeometry.stop.bottom <= height + 1, `${locale} master volume and STOP remain accessible at ${width}x${height}`);
      }
    }
    await volumeAdmin.setViewportSize({width:390, height:844}); await trackRange.scrollIntoViewIfNeeded();
    await volumeAdmin.screenshot({path:path.join(output, 'admin-track-volume-signed-phone.png')});
    acceptedTrack = trackResponse(.5); await trackRange.fill('50'); await acceptedTrack; await trackLabel('0%');
    await volumeAdminContext.close();
    await publicSeekContext.close(); await seekContext.close();
    Object.assign(state, beforeSeekFixture); state.revision++; broadcast();
    await italianRemoteContext.close();
    await verifyCloudflareBrowser();
    assert.equal(assetRequests.some(request => request.listenerRole !== 'admin' && /\/playlist-sorter\.(?:js|css)$/.test(request.path)), false, 'remote and public pages never request the Admin-only sorter assets');
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ passed: true, ...sectionChecks, ...sorterChecks, cloudflareModeOnlySavesPreserveGatewayDraftsAndStoredCredentials:true, cloudflareEnglishItalianCapabilitiesAndTemporaryQR:true, cloudflareWebSocketLiveStatusAndHTTPCommands:true, cloudflareWebSocketBackoffHeartbeatAndSessionRecovery:true, cloudflareWebSocketWireScripted:true, cloudflarePublicTunnelVerified:false, trackVolumeLiveAndPlaylistPersistence: true, trackVolumeHeldMouseTouchKeyboardSaveOnlyOnRelease: true, trackVolumeHoverAfterReleaseAndPointerCaptureCleared: true, trackVolumeStateRefreshPreservesActiveDOMAndFocus: true, trackVolumeUntrackedInputTrailing200msFallback: true, trackVolumeUnchangedValueDeduplicationAndExactRevisions: true, trackVolumeDelayedLatestPendingAndIndependentCueDeadlines: true, trackVolumeReadyTargetsDrainWithoutStateRefresh: true, trackVolumeStructuralRefreshPreservesDeadlineAndCueIdentity: true, trackVolumeSignedLabelsAndNormalizedEndpoints: true, trackVolumeSignedFailureRollbackAndReload: true, masterVolumeDefaultMuteAndGatewayControl: true, masterVolumeTrailing200msAndImmediateRelease: true, masterVolumeSingleFlightLatestPendingWithoutStateGet: true, masterVolumeSameValueDeduplicationAndCompetingControllerIntent: true, masterVolumeDelayedStateSSEAndAcknowledgementProtection: true, masterVolumeStopEpochAndInstanceCancellation: true, masterVolumeGlobalEscapeCancellationAndStopConfirmation: true, volumeControlsEnglishItalianAndResponsive: true, validationRefreshDrainsFinalStateAndPreservesDrafts: true, audioFlagsPersistAndOnlyAudioCues: true, audioLayersIndependentRemotePauseResume: true, audioFlagsEnglishItalian: true, visualCueToggleControls: true, audioAndVisualFadeSettings: true, playlistFilesBrowserRoundtrip: true, playlistFilesNativeCapabilityAndStatus: true, playlistFilesCancelInvalidAndRevisionProtection: true, playlistFilesDraftAndPlaybackGuards: true, playlistFilesEnglishItalian: true, playlistFilesNativeDialogExecutionVerified: false, adminHostSystemLanguage: true, englishItalianInPlacePreference: true, localizationPreservesUnsavedDraftsAndFocus: true, localizationNeverTranslatesMediaData: true, localeSelectionSendsNoPlaybackOrShowEdits: true, adminPreferencePersistedByHost: true, remoteLocaleIndependentAndLocalOnly: true, translatedWakeLockStatus: true, localizedBindingsBoundedAcrossStateUpdates: true, browser: await browser.version(), viewportWidths: [320, 390, 768, 844, 1280], remoteCuesDirectlyBelowHeader: true, remoteErrorsRemainVisible: true, adminQuitClosedState: true, adminAuthenticatedPresence: true, existingAdminTabReloadsOnceAfterRelaunch: true, nativeFilePickerCapabilityAndRequest: true, nativeFilePickerExecutionVerified: false, desktopFinderDropGuidance: true, desktopExplorerDropGuidance: true, windowsDesktopChooserAndImportFeedback: true, desktopCapabilitiesGateNativePicker: true, windowsBrowserChooserAndPathFallback: true, desktopSettingsCollapseAndQRPreserved: true, desktopMarkerGrantsNoFileAccess: true, desktopPlaylistAdditionFeedback: true, nativeWindowExecutionVerified: false, hostFilesPanelAndBackgroundBrowsingRemoved: true, nativeChooserImportUpdatesPlaylist: true, fallbackOriginalPathImportAndRetry: true, connectionSettingsCollapsedByDefault: true, connectionSettingsDisclosurePreservedDuringPolling: true, connectionQRAvailableWhileCollapsed: true, savedLANFirewallGuidanceVisibleWhileCollapsed: true, externalFileDropGuidance: true, remoteStageOutputControl: true, stageIndependentOfMusic: true, imageCueRetainsSelectedMusic: true, backgroundButtonsAndSelection: true, hiddenRemoteButtonsEditableInAdmin: true, stageSettingsSaveReloadAndRevisionConflict: true, stageDraftSurvivesOwnHiddenCueEditAndLanguage: true, stageDraftIgnoresOlderGetAndDrainsNewerSSE: true, stageRevisionConflictRebasesOnlyUnchangedSettings: true, stageConflictRecoveryPreservesDraftOnReadFailure: true, backgroundOverrideToggleRestoresDefaultOrBlack: true, backgroundDefaultDoesNotSelectOverrideButton: true, audioVideoRepeatPauseResume: true, seekMouseTouchKeyboardAndHUD: true, seekStaleGestureAndStopPriority: true, seekFailureAndPublicGatewayPath: true, seekEnglishItalianResponsiveLayout: true, emergencyEscapeCommand: true, nativeBackgroundAndFadeExecutionVerified: false, compactHeaderDisconnect: true, cueColorSaveResetAndStateUpdates: true, cueColorContrastUnderCSP: true, adminAutomaticSession: true, remoteFragmentPairing: true, cookieResume: true, manualReconnect: true, remoteLinkRefresh: true, publicEndpointRelativeAssetsAndAPIs: true, publicFragmentPairingAndScopedCookieResume: true, publicRemoteAdminIsolation: true, gatewayFallbackAndLANRestartAcknowledgement: true, gatewaySettingsSecretClearingAndDraftPreservation: true, gatewayURLOnlySaveWithStoredToken: true, gatewayTokenReplacement: true, gatewayFirstSetupRequiresToken: true, gatewayPollingReconnectAndQRRefresh: true, gatewayNativeConnectionVerified: false, clipboardHTTPFallback: true, updatesAdminOnly: true, updateCheckRetry: true, automaticUpdateStartupReservation: true, automaticUpdateBannerLifecycle: true, automaticUpdateBannerEnglishItalian: true, automaticUpdateBannerStickyAndStopAccessible: true, automaticUpdateBannerErrorAndNoUpdateClearing: true, updateStageAndPlaybackGuard: true, updateMutationGuard: true, updateRestartSessionAndQRRefresh: true, updateExecutionVerified: false, physicalPlaybackVerified: false, qrContentVerified: false }, null, 2));
    console.log('Browser checks passed: compact remote cues/errors, authenticated Admin presence/Quit/relaunch reload, Choose Media capability/import feedback, collapsed connection settings and visible QR, cue colors, stage controls, and update/authentication regressions.');
    await context.close();
  } catch (error) {
    if (trackDragOnly) fs.writeFileSync(path.join(output, `track-drag-${browserName}${process.env.SMARTSTAGE_BROWSER_ASSETS ? '-baseline' : ''}.json`), JSON.stringify({passed:false, browser:browserName, browserVersion:await browser.version(), error:error.message, mouseDrags:trackDragObservations, nativeMacWebViewVerified:false}, null, 2));
    throw error;
  } finally { for (const gate of responseGates) gate.release(); await browser.close(); for (const c of clients) c.end(); await Promise.all([adminServer, commandServer, publicServer].map(server => new Promise(resolve => server.close(resolve)))); }
})().catch(e => { console.error(e); process.exit(1); });
