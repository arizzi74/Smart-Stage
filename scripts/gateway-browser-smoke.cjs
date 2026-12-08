// Invoked by TestGatewayBrowser, which owns real Admin + TLS gateway servers.
// No API route, cookie, SSE stream, asset, or pairing response is mocked here.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const config = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  fs.mkdirSync(config.outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const errors = [], publicRequests = [], mutations = [], adminRequests = [];
  try {
    const adminContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const admin = await adminContext.newPage();
    admin.on('pageerror', error => errors.push(error.message));
    admin.on('request', request => adminRequests.push(new URL(request.url()).pathname));
    await admin.goto(config.adminURL + '/admin');
    await admin.locator('#connection.live').waitFor();
    assert.equal(await admin.locator('#remote-fullscreen').isVisible(), false);
    await admin.waitForFunction(() => document.getElementById('gateway-mode').value === 'gateway' && !document.getElementById('gateway-fields').hidden);
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false, 'connection settings begin collapsed');
    assert.equal(await admin.locator('#files-section, a[href="#files-section"]').count(), 0);
    assert.equal(await admin.locator('#gateway-status').isVisible(), true);
    assert.equal(await admin.locator('#lan-firewall-guidance').isVisible(), false);
    assert.equal(await admin.locator('#remote-ready').isVisible(), false, 'unconfigured default gateway must not advertise a LAN link');
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.locator('#gateway-url').fill(config.gatewayURL);
    await admin.locator('#gateway-token').fill(config.registrationToken);
    const save = admin.waitForResponse(response => response.url().endsWith('/api/gateway') && response.request().method() === 'PUT');
    await admin.locator('#save-gateway').click();
    assert.equal((await save).status(), 200);
    await admin.locator('#remote-ready').waitFor({ state: 'visible' });
    const remoteURL = await admin.locator('#remote-url').getAttribute('href');
    const parsed = new URL(remoteURL), prefix = parsed.pathname.slice(0, -'/command'.length);
    assert.match(parsed.pathname, /^\/smartstage\/e\/[a-f0-9]{32}\/command$/);
    assert.match(parsed.hash, /^#token=[a-f0-9]{64}$/);
    assert.notEqual(parsed.hash.slice(7), config.registrationToken);
    assert.equal(await admin.locator('#gateway-token').inputValue(), '', 'saved gateway secret stays out of the form');
    await admin.waitForFunction(() => document.getElementById('remote-qr').naturalWidth > 0);
    await admin.locator('#remote-connection-settings > summary').click();
    await admin.evaluate(async () => { await loadGateway(); await loadRemoteControl(); });
    assert.equal(await admin.locator('#remote-connection-settings').evaluate(node => node.open), false, 'real status requests preserve collapsed settings');
    assert.equal(await admin.locator('#remote-url').isVisible(), true);
    assert.equal(await admin.locator('#remote-qr').isVisible(), true);
    await admin.screenshot({ path: path.join(config.outputDir, 'gateway-admin.png'), fullPage: false });

    // A user-agent fixture checks Windows presentation against the real local
    // API; it is not a native WebView2 window and cannot grant file access.
    const desktopContext = await browser.newContext({ ignoreHTTPSErrors: true, userAgent: 'BrowserFixture SmartStageDesktop SmartStageWindowsDesktop' });
    const desktop = await desktopContext.newPage();
    desktop.on('pageerror', error => errors.push(error.message));
    desktop.on('request', request => adminRequests.push(new URL(request.url()).pathname));
    await desktop.goto(config.adminURL + '/admin'); await desktop.locator('#connection.live').waitFor();
    await desktop.locator('#remote-ready').waitFor({ state: 'visible' });
    assert.equal(await desktop.locator('#playlist-drop-title').textContent(), 'Drop File Explorer files here');
    assert.equal(await desktop.locator('#media-path-settings').isVisible(), false);
    assert.equal(await desktop.locator('#choose-files').isVisible(), false, 'the native marker cannot grant a picker the host did not advertise');
    assert.equal(await desktop.locator('#remote-connection-settings').evaluate(node => node.open), false);
    assert.equal(await desktop.locator('#remote-qr').isVisible(), true);
    const playlistBeforeSpoof = await desktop.evaluate(async () => (await api('GET', '/api/playlist')).playlistRevision);
    await desktop.evaluate(() => {
      const files = new DataTransfer(); files.items.add(new File(['example'], 'Explorer fixture.wav'));
      const drop = new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true });
      document.getElementById('playlist-drop').dispatchEvent(drop); window.__nativeDropPrevented = drop.defaultPrevented;
    });
    assert.equal(await desktop.evaluate(() => window.__nativeDropPrevented), true);
    assert.match(await desktop.locator('#file-drop-message').textContent(), /File Explorer/);
    assert.equal(await desktop.evaluate(async () => (await api('GET', '/api/playlist')).playlistRevision), playlistBeforeSpoof);
    await desktop.evaluate(async () => { await loadGateway(); await loadRemoteControl(); });
    assert.equal(await desktop.locator('#remote-connection-settings').evaluate(node => node.open), false);
    await desktopContext.close();

    // Follow the real target=_blank link, which starts as a cross-site
    // navigation from loopback HTTP Admin to the HTTPS public gateway.
    const popupReady = admin.waitForEvent('popup');
    const popupDocument = adminContext.waitForEvent('response', response => response.request().isNavigationRequest() && response.url() === remoteURL.split('#')[0]);
    await admin.locator('#open-remote-url').click();
    const popup = await popupReady;
    assert.equal((await popupDocument).status(), 200);
    await popup.locator('#connection.live').waitFor();
    await popup.close();

    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const u = new URL(request.url());
      if (u.origin === parsed.origin) {
        publicRequests.push(u.pathname);
        if (request.method() === 'POST') mutations.push({ path: u.pathname, request });
      }
    });
    await page.addInitScript(() => {
      window.__gatewaySSEStates = [];
      window.__gatewayCSP = [];
      document.addEventListener('securitypolicyviolation', event => window.__gatewayCSP.push(event.violatedDirective));
      const RealEvents = window.EventSource;
      window.EventSource = class extends RealEvents {
        constructor(...args) {
          super(...args);
          this.addEventListener('state', event => {
            window.__gatewaySSEStates.push(JSON.parse(event.data));
            if (window.__gatewaySSEStates.length > 100) window.__gatewaySSEStates.shift();
          });
        }
      };
      const realFetch = window.fetch;
      window.fetch = (...args) => {
        if (String(args[0]).endsWith('/api/pair')) window.__pairingHash = location.hash;
        return realFetch(...args);
      };
      window.__wakeRequests = 0;
      window.__wakeReleases = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
        async request(kind) {
          if (kind !== 'screen') throw new Error('Wrong wake-lock kind');
          window.__wakeRequests++;
          const sentinel = new EventTarget();
          sentinel.released = false;
          sentinel.release = async () => { sentinel.released = true; window.__wakeReleases++; sentinel.dispatchEvent(new Event('release')); };
          return sentinel;
        }
      }});
    });
    const documentResponse = await page.goto(remoteURL);
    assert.equal(documentResponse.status(), 200);
    assert.match(documentResponse.headers()['content-security-policy'], /script-src 'self'/);
    await page.locator('#connection.live').waitFor();
    await page.waitForFunction(() => window.__gatewaySSEStates.length > 0);
    assert.equal(await page.evaluate(() => window.isSecureContext), true);
    assert.equal(await page.evaluate(() => location.hash), '');
    assert.equal(await page.evaluate(() => window.__pairingHash), '');
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    const cookies = (await context.cookies()).filter(cookie => cookie.name === 'smartstage_command_session');
    assert.equal(cookies.length, 1);
    assert.equal(cookies[0].secure, true);
    assert.equal(cookies[0].httpOnly, true);
    assert.equal(cookies[0].sameSite, 'Strict');
    assert.equal(cookies[0].path, prefix + '/');
    assert.equal(await page.locator('#admin-view').isVisible(), false);
    assert.equal(await page.locator('#quit-app').isVisible(), false);

    const play = page.waitForResponse(response => response.url().endsWith('/api/play'));
    await page.locator('[data-cue-id="gateway-browser-cue"]').click();
    assert.equal((await play).status(), 202);
    await page.waitForFunction(() => window.__gatewaySSEStates.some(state => state.state === 'playing' && state.activeCueId === 'gateway-browser-cue'));
    await page.locator('[data-cue-id="gateway-browser-cue"].active').waitFor();
    const pause = page.waitForResponse(response => response.url().endsWith('/api/play'));
    await page.locator('[data-cue-id="gateway-browser-cue"]').click();
    assert.equal((await pause).status(), 202);
    await page.waitForFunction(() => window.__gatewaySSEStates.at(-1).state === 'paused');
    await page.waitForFunction(() => document.getElementById('seek-range').getAttribute('aria-disabled') === 'false');
    const seek = page.waitForResponse(response => response.url().endsWith('/api/play'));
    await page.locator('#seek-range').focus();
    await page.keyboard.press('PageUp');
    const sought = await seek;
    assert.equal(sought.status(), 202);
    assert.equal(sought.request().postDataJSON().action, 'seek');
    assert.equal(sought.request().postDataJSON().position, 10);
    await page.waitForFunction(() => { const s = window.__gatewaySSEStates.at(-1); return s.state === 'paused' && !s.seekPending && s.elapsed === 10; });
    const resume = page.waitForResponse(response => response.url().endsWith('/api/play'));
    await page.locator('[data-cue-id="gateway-browser-cue"]').click();
    assert.equal((await resume).status(), 202);
    await page.waitForFunction(() => window.__gatewaySSEStates.at(-1).state === 'playing');
    const fullscreen = page.locator('#remote-fullscreen');
    await fullscreen.tap();
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement
      && document.getElementById('keep-awake-status').textContent === 'On');
    assert.equal(await fullscreen.textContent(), 'Exit full screen');
    assert.equal(await page.evaluate(() => window.__wakeRequests), 1);
    await fullscreen.tap();
    await page.waitForFunction(() => !document.fullscreenElement && window.__wakeReleases === 1);
    assert.equal(await fullscreen.textContent(), 'Full screen');
    assert.equal(await page.locator('#keep-awake-status').textContent(), 'Off');

    await page.locator('#keep-awake').click();
    await page.waitForFunction(() => document.getElementById('keep-awake-status').textContent === 'On');
    await fullscreen.tap();
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    // A browser-initiated exit may deliver Escape before fullscreenchange.
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return document.exitFullscreen();
    });
    await page.waitForFunction(() => document.getElementById('remote-fullscreen').textContent === 'Full screen');
    assert.equal(await page.evaluate(() => window.__wakeRequests), 2);
    assert.equal(await page.evaluate(() => window.__wakeReleases), 1);
    assert.equal(await page.locator('#keep-awake-status').textContent(), 'On');
    assert.equal(mutations.some(m => m.path.endsWith('/api/emergency-stop')), false);
    for (const language of ['en', 'it']) {
      await page.locator('#language-mode').selectOption(language);
      for (const [width, height, maxRibbon] of [[600, 960, 155], [960, 600, 115]]) {
        await page.setViewportSize({width, height});
        await fullscreen.tap();
        await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
        const layout = await page.evaluate(() => {
          const ribbon = document.querySelector('.transport').getBoundingClientRect();
          const controls = ['remote-stage', 'logout', 'keep-awake', 'remote-fullscreen']
            .map(id => document.getElementById(id).getBoundingClientRect());
          const stop = document.getElementById('stop').getBoundingClientRect();
          return {
            ribbonHeight: ribbon.height,
            overflow: document.documentElement.scrollWidth > innerWidth,
            controls: controls.map(box => [box.left, box.right, box.y + box.height / 2]),
            stop: [stop.left, stop.right, stop.bottom]
          };
        });
        const description = `${language} tablet ${width}×${height}`;
        assert(!layout.overflow && layout.ribbonHeight <= maxRibbon, `${description} ribbon: ${JSON.stringify(layout)}`);
        assert(layout.controls.every(([left, right, center], index) =>
          left >= 0 && right <= width && Math.abs(center - layout.controls[0][2]) <= 1
          && (index === 0 || left >= layout.controls[index - 1][1])),
        `${description} horizontally arranged controls: ${JSON.stringify(layout.controls)}`);
        assert(layout.stop[0] > width / 2 && layout.stop[1] <= width && layout.stop[2] <= layout.ribbonHeight,
          `${description} STOP remains visible on the right`);
        await fullscreen.tap();
        await page.waitForFunction(() => !document.fullscreenElement);
      }
    }
    await page.locator('#language-mode').selectOption('it');
    await page.setViewportSize({width: 320, height: 700});
    const fade = page.getByRole('button', {name: 'Sfuma', exact: true});
    const fadeBounds = await fade.boundingBox(), stopBounds = await page.locator('#stop').boundingBox();
    assert(fadeBounds && stopBounds && fadeBounds.x >= 0 && fadeBounds.x + fadeBounds.width <= stopBounds.x &&
      stopBounds.x + stopBounds.width <= 320 && Math.abs(fadeBounds.y - stopBounds.y) <= 1,
      'Sfuma and STOP sit side by side on a narrow phone');
    const beforeFade = await page.evaluate(() => window.__gatewaySSEStates.at(-1).stopEpoch);
    const fadeResponse = page.waitForResponse(response => response.url().endsWith('/api/play'));
    await fade.tap();
    const faded = await fadeResponse;
    assert.equal(faded.status(), 202);
    assert.equal(faded.request().postDataJSON().action, 'fade');
    await page.waitForFunction(epoch => window.__gatewaySSEStates.some(state => state.stopEpoch > epoch && state.state === 'stopped' && !state.activeCueId), beforeFade);
    await page.locator('#language-mode').selectOption('system');
    await page.setViewportSize({width: 390, height: 844});
    const beforeStop = await page.evaluate(() => window.__gatewaySSEStates.at(-1).stopEpoch);
    const stop = page.waitForResponse(response => response.url().endsWith('/api/stop'));
    await page.locator('#stop').click();
    assert.equal((await stop).status(), 202);
    await page.waitForFunction(epoch => window.__gatewaySSEStates.some(state => state.stopEpoch > epoch && state.state === 'stopped' && !state.activeCueId), beforeStop);
    await page.screenshot({ path: path.join(config.outputDir, 'gateway-remote-phone.png') });
    assert.equal(await page.locator('#keep-awake-status').textContent(), 'On');
    assert(publicRequests.includes(prefix + '/assets/app.js'));
    assert(publicRequests.includes(prefix + '/assets/style.css'));
    assert(publicRequests.includes(prefix + '/assets/wake-lock.js'));
    assert(publicRequests.includes(prefix + '/api/events'));
    assert(publicRequests.every(p => p.startsWith(prefix + '/') || p === '/favicon.ico'), 'remote requests escaped endpoint path');
    for (const m of mutations.filter(m => !m.path.endsWith('/api/pair'))) {
      const headers = await m.request.allHeaders();
      assert.equal(headers.origin, parsed.origin);
      assert(headers['x-csrf-token'], 'real mutating request omitted CSRF');
    }
    assert.deepEqual(await page.evaluate(() => window.__gatewayCSP), []);
    assert.deepEqual(errors, []);

    const logout = page.waitForResponse(response => response.url().endsWith('/api/logout'));
    await page.locator('#logout').click();
    assert.equal((await logout).status(), 200);
    await page.locator('#pairing').waitFor({ state: 'visible' });
    assert.equal((await context.cookies()).filter(c => c.name === 'smartstage_command_session').length, 0);
    assert.equal(await page.evaluate(() => window.__wakeReleases), 2);
    assert.equal(adminRequests.some(p => ['/api/files', '/api/inspect'].includes(p)), false, 'Admin performs no hidden folder browsing');
    const report = {
      actualTLSGateway: true, actualHostTunnel: true, actualAdminConfiguration: true,
      actualAdminOpenRemoteLink: true,
      connectionSettingsCollapsedWithVisibleQR: true, statusPollingPreservesCollapsedSettings: true,
      noHostFilesPanelOrBackgroundBrowsing: true,
      windowsDesktopPresentationAndCapabilities: true, windowsDesktopDropCannotInventPaths: true,
      windowsNativeWindowExecutionVerified: false,
      actualPairingAndScopedSecureCookie: true, actualCSRFMutations: true,
      actualSSEPlaybackTransitions: true, actualTLSRelayPauseSeekResume: true, endpointRelativeAssetsAndRequests: true,
      publicPairingFragmentRemovedBeforeRequest: true, noPairingSecretInBrowserStorage: true,
      CSPWithoutViolations: true, logoutRevokesCookieAndWakeLock: true,
      HTTPSWakeLockRequested: true, remoteFullscreenAndWakeLock: true,
      nativePlaybackSimulated: true, deviceWakeLockGrantSimulated: true,
      publicRequestCount: publicRequests.length, browserErrors: errors
    };
    fs.writeFileSync(path.join(config.outputDir, 'gateway-browser.json'), JSON.stringify(report, null, 2) + '\n');
    process.stdout.write(JSON.stringify(report) + '\n');
    await context.close(); await adminContext.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
