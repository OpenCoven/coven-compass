// Run beside Playwright: node coven-read-qa.mjs URL chromium|webkit <daemon-snapshot.json> [screenshots-directory]
//
// The ?source=coven projection in a real browser engine (docs/handoff/17-coven-read-adapter.md).
//
// Part 1 opens the mode in a plain browser tab and proves it has no transport: the state is desktop-only,
// the page starts no request while the mode is on screen, and five minutes later it still has not.
// Part 2 stands in for the desktop app. This script, and nothing in dist/, injects a test bridge shaped like
// the app runtime (window.__TAURI__.core.invoke) that answers from a script. It walks every state by keyboard.
// The bridge is a stand-in: this is browser evidence for the page, not evidence about the app or a daemon.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {after, test} from 'node:test';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [url, engine, fixture, shots] = process.argv.slice(2);
const captured = JSON.parse(fs.readFileSync(fixture, 'utf8'));
const T0 = Date.parse(captured.observedAt);
const target = new URL('?source=coven', url).href;
const origin = new URL(url).origin;
const tab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
const desktop = {width: 1440, height: 900};
const narrow = {width: 390, height: 844};
const browser = await ({chromium, webkit})[engine].launch();
after(() => browser.close());

const clone = value => JSON.parse(JSON.stringify(value));
const ok = (change = () => {}) => { const copy = clone(captured); change(copy); return {kind: 'resolve', stamp: true, value: copy}; };
const down = (reason, detail = null) => ({kind: 'resolve', value: {schema: captured.schema, observedAt: captured.observedAt, state: 'unavailable',
  reason, detail, daemon: null, sessions: null, familiars: null, overview: null}});
const HANG = {kind: 'hang'};

// Records every way a page can start a request, before any page script runs.
function installNetworkProbe() {
  const log = [];
  Object.defineProperty(window, '__qaNet', {value: log});
  const wrap = (owner, name, label) => {
    const original = owner && owner[name];
    if (typeof original !== 'function') return;
    owner[name] = function (...args) { log.push(label + ' ' + String(args[0]).slice(0, 120)); return original.apply(this, args); };
  };
  wrap(window, 'fetch', 'fetch');
  wrap(XMLHttpRequest.prototype, 'open', 'xhr');
  wrap(navigator, 'sendBeacon', 'beacon');
  for (const name of ['WebSocket', 'EventSource', 'Worker', 'SharedWorker']) {
    const Original = window[name];
    if (typeof Original !== 'function') continue;
    window[name] = new Proxy(Original, {construct(Target, args) { log.push(name + ' ' + String(args[0]).slice(0, 120)); return new Target(...args); }});
  }
}

// The stand-in for the desktop runtime. Answers come from a queue; the last answer repeats.
function installTestBridge() {
  const qa = {calls: [], queue: [], last: {kind: 'hang'}};
  Object.defineProperty(window, '__qa', {value: qa});
  window.__TAURI__ = {core: {invoke(...args) {
    qa.calls.push(args);
    const next = qa.queue.length ? qa.queue.shift() : qa.last;
    qa.last = next;
    if (next.kind === 'hang') return new Promise(() => {});
    if (next.kind === 'reject') return Promise.reject(next.value);
    if (next.kind === 'throw') throw new Error(next.value);
    let value = next.value;
    if (next.stamp) { value = JSON.parse(JSON.stringify(value)); value.observedAt = new Date(Date.now() - (next.ageMs || 0)).toISOString(); }
    return Promise.resolve(value);
  }}};
}

async function open(viewport, {bridge, first, policy} = {}) {
  const context = await browser.newContext({viewport, reducedMotion: 'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  page.on('request', request => requests.push({url: request.url(), method: request.method(), type: request.resourceType()}));
  await page.clock.install({time: T0});
  await page.addInitScript(installNetworkProbe);
  if (bridge) {
    await page.addInitScript(installTestBridge);
    await page.addInitScript(answer => { window.__qa.queue.push(answer); }, first || ok());
  }
  if (policy) {
    // Serve the document with a content policy, as the desktop app does. Everything else is untouched.
    await page.route(target, async route => {
      const response = await route.fetch();
      await route.fulfill({response, headers: {...response.headers(), 'content-security-policy': policy}});
    });
  }
  await page.goto(target);
  const status = page.locator('.coven-read [role=status]');
  await status.waitFor();
  await page.waitForFunction(() => document.body.getAttribute('data-projection-state') !== 'loading');
  // From here time moves only when the journey moves it.
  await page.clock.pauseAt(T0 + 5000);
  return {context, page, status, errors, requests};
}
// What index.html's own markup loads: the Site's files from its origin, and the web font it links.
const FONT_HOSTS = {'https://fonts.googleapis.com': ['stylesheet'], 'https://fonts.gstatic.com': ['font']};
function assertStaticLoad(request) {
  const from = new URL(request.url).origin;
  assert.equal(request.method, 'GET', request.url);
  // WebKit reports the linked web manifest as 'other'.
  if (from === origin && new URL(request.url).pathname.endsWith('/manifest.webmanifest')) return;
  const allowed = from === origin ? ['document', 'script', 'stylesheet', 'font', 'image'] : FONT_HOSTS[from];
  assert.ok(allowed, `a request left for ${from}: ${request.url}`);
  assert.ok(allowed.includes(request.type), `${request.type} ${request.url}`);
}
const state = async status => [await status.getAttribute('data-state'), await status.getAttribute('data-reason')];
const answer = (page, ...answers) => page.evaluate(list => { window.__qa.queue.push(...list); }, answers);
const calls = page => page.evaluate(() => window.__qa.calls);
const tables = page => page.locator('.coven-read table').count();
const sections = page => page.locator('.coven-read section').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-section')));
const shot = async (page, name) => { if (shots) await page.screenshot({path: join(shots, `${name}.png`), fullPage: true}); };
const focused = page => page.evaluate(() => document.activeElement && document.activeElement.id);
async function fitsViewport(page, context) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `${context}: the page does not scroll sideways (overflow ${overflow}px)`);
}
/** Focus "Read again" from the top of the page with the keyboard alone. */
async function focusReadAgain(page) {
  for (let n = 0; n < 6 && await focused(page) !== 'crRefresh'; n++) await page.keyboard.press(tab);
  assert.equal(await focused(page), 'crRefresh', 'Tab reaches Read again');
}
/** Press Enter on "Read again" and wait for the read it starts to be drawn. */
async function readAgain(page, status, expected) {
  const before = (await calls(page)).length;
  assert.equal(await focused(page), 'crRefresh');
  await page.keyboard.press('Enter');
  await page.waitForFunction(count => window.__qa.calls.length > count, before);
  if (expected) {
    await page.waitForFunction(([wantState, wantReason]) => {
      const node = document.querySelector('.coven-read [role=status]');
      return node.getAttribute('data-state') === wantState && node.getAttribute('data-reason') === wantReason;
    }, expected);
  }
  assert.equal(await focused(page), 'crRefresh', 'reading again keeps focus on the button');
}

for (const [name, viewport] of [['desktop', desktop], ['narrow', narrow]]) {
  test(`${name}: in a browser the mode is desktop-only and starts no request`, async () => {
    const {context, page, status, errors, requests} = await open(viewport);
    try {
      assert.deepEqual(await state(status), ['unavailable', 'desktop_only']);
      const text = await status.innerText();
      assert.match(text, /This read is only available in the Compass desktop app\. A browser tab makes no request to a Coven daemon\./);
      assert.match(text, /Nothing is shown, and no sample data is substituted\./);
      assert.match(text, /Open the Compass desktop app\./);
      assert.equal(await page.evaluate(() => typeof window.__TAURI__), 'undefined', 'a browser has no desktop runtime');
      assert.equal(await page.locator('#app').isHidden(), true, 'the simulation UI is hidden');
      assert.equal(await tables(page), 0);
      assert.deepEqual(await sections(page), []);
      assert.equal(await page.locator('#crRefresh').count(), 0, 'there is nothing to read again');
      assert.equal(await page.locator('#crAge').innerText(), 'No read is made in a browser.');
      assert.deepEqual(await page.getByRole('heading', {level: 1}).allInnerTexts(), ['Coven Compass · Local Coven daemon'], 'one exposed top heading');
      await fitsViewport(page, name);

      // Every request the tab made is index.html loading what its markup names, in any mode: its own
      // files and its web font. Nothing was started from script.
      assert.ok(requests.length > 0);
      for (const request of requests) assertStaticLoad(request);
      assert.deepEqual(await page.evaluate(() => window.__qaNet), [], 'no fetch, XHR, beacon, socket, event stream or worker was started');
      const loaded = requests.length;

      // Five minutes pass. A polling source would have read thirty times.
      await page.clock.fastForward(5 * 60 * 1000);
      assert.deepEqual(await state(status), ['unavailable', 'desktop_only']);
      assert.equal(requests.length, loaded, 'no request after the page loaded');
      assert.deepEqual(await page.evaluate(() => window.__qaNet), []);
      assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => !['script', 'link', 'css', 'img'].includes(entry.initiatorType)).length), 0,
        'the browser itself recorded no request started by script');
      await shot(page, `browser-${name}`);

      // The way back works by keyboard and needs no daemon.
      await page.keyboard.press(tab);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Return to simulation');
      await page.keyboard.press('Enter');
      await page.waitForURL(/\?source=simulation$/);
      await page.locator('#app').waitFor({state: 'visible'});
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

test('desktop: a read through the test bridge draws the daemon, totals, checkouts, sessions and familiars', async () => {
  const {context, page, status, errors, requests} = await open(desktop, {bridge: true});
  try {
    assert.deepEqual(await state(status), ['fresh', null]);
    assert.match(await status.innerText(), /COVEN DAEMON · FRESH\s*Read from the local Coven daemon\. Not authoritative in Compass: the daemon remains the authority\./i);
    assert.deepEqual(await calls(page), [['coven_snapshot']], 'the page calls one command and passes it nothing');
    assert.deepEqual(await sections(page), ['crDaemon', 'crTotals', 'crProjects', 'crCheckouts', 'crSessions', 'crFamiliars', 'crNotSupplied']);
    assert.equal(await page.locator('#app').isHidden(), true);

    const rows = id => page.locator(`[data-section=${id}] table tr:not(.cr-head)`).evaluateAll(trs => trs.map(tr => [...tr.cells].map(cell => cell.innerText.trim())));
    assert.deepEqual(await rows('crCheckouts'), [['/qual/checkout-a', '2', '1', 'running 1, failed 1'], ['/qual/checkout-b', '1', '1', 'running 1']]);
    const sessionRows = await rows('crSessions');
    assert.deepEqual(sessionRows.map(row => [row[1], row[2], row[4]]),
      captured.sessions.items.map(item => [item.id, item.status, item.projectRoot]), 'sessions are listed in the daemon\u2019s order');
    assert.deepEqual((await rows('crFamiliars')).map(row => [row[1], row[5]]), captured.familiars.items.map(item => [item.id, 'Not recorded']),
      'the daemon\u2019s placeholder for last seen is not shown as a value');
    for (const heading of await page.locator('.coven-read th').all()) {
      const lines = await heading.evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size; });
      assert.equal(lines, 1, 'a column heading is not broken across lines');
    }
    const totals = await page.locator('[data-section=crTotals] dl').innerText();
    assert.match(totals, /Open sessions, as the daemon counts them\s+2/);
    assert.match(totals, /Sessions in the list, counted by Compass\s+3/);

    // No Project is shown or implied.
    const projects = page.locator('[data-section=crProjects]');
    assert.match(await projects.innerText(), /Project identity: not issued\./);
    assert.match(await projects.innerText(), /A checkout is not a Project\./);
    assert.equal(await page.locator('[data-project-identity]').getAttribute('data-project-identity'), 'not_issued');
    const absent = await page.locator('[data-section=crNotSupplied] dd').allInnerTexts();
    assert.equal(absent.length, 8);
    assert.ok(absent.every(value => value === 'Not available from this daemon'));

    // Headings give the page an outline, and the status is a polite live region.
    assert.equal(await page.getByRole('heading', {level: 1}).count(), 1);
    assert.deepEqual(await page.getByRole('heading', {level: 2}).allInnerTexts(),
      ['Daemon', 'Totals', 'Projects', 'Checkouts', 'Sessions', 'Familiars', 'Not available from this daemon']);
    assert.equal(await status.getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('.coven-read th[scope=col]').count(), 4 + 10 + 6);
    await fitsViewport(page, 'desktop fresh');
    await shot(page, 'app-desktop-fresh');

    // The bridge is this script's. The page still started no request of its own.
    assert.deepEqual(await page.evaluate(() => window.__qaNet), []);
    for (const request of requests) assertStaticLoad(request);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('desktop: every state is reached by keyboard, and no failed read leaves rows on screen', async () => {
  const {context, page, status, errors} = await open(desktop, {bridge: true});
  try {
    await focusReadAgain(page);
    const focusRing = await page.locator('#crRefresh').evaluate(node => getComputedStyle(node).outlineStyle);
    assert.notEqual(focusRing, 'none', 'the focused button shows a focus ring');

    // A poll that finds nothing new announces nothing: the live region keeps its nodes.
    await page.evaluate(() => { window.__qaBadge = document.querySelector('.coven-read [role=status] .cr-badge'); });
    await answer(page, ok());
    await readAgain(page, status, ['fresh', null]);
    assert.equal(await page.evaluate(() => window.__qaBadge === document.querySelector('.coven-read [role=status] .cr-badge')), true);

    // Part of the read failed: what was read is shown, what was not is named.
    await answer(page, ok(s => {
      s.sessions = {status: 'unavailable', reason: 'capability_missing', detail: null, complete: false, items: []};
      s.overview = {status: 'unavailable', reason: 'not_available', detail: 'HTTP 404 not_found', value: null};
    }));
    await readAgain(page, status, ['stale', 'partial']);
    assert.match(await status.innerText(), /part of the read failed or is incomplete/);
    assert.match(await page.locator('[data-section=crSessions]').innerText(), /Not available from this daemon\. The session list was not read: capability missing\./);
    assert.match(await page.locator('[data-section=crTotals]').innerText(), /Not read \(not available\)/);
    assert.match(await page.locator('[data-section=crTotals]').innerText(), /Not counted: the session list was not read/);
    assert.equal(await page.locator('[data-section=crFamiliars] table').count(), 1, 'the roster that was read is still drawn');
    await shot(page, 'app-desktop-partial');

    await answer(page, ok(s => { s.sessions.complete = false; s.sessions.reason = 'too_many_sessions'; }));
    await readAgain(page, status, ['stale', 'partial']);
    assert.equal(await page.locator('[data-section=crSessions] caption').innerText(), 'Sessions in the daemon’s order (incomplete: too many sessions)');
    assert.match(await page.locator('[data-section=crTotals]').innerText(), /Not counted: the session list is incomplete/);

    // Missing values use the field map's words and are never zero. Markup in a daemon string stays text.
    await answer(page, ok(s => {
      s.daemon.covenVersion = null;
      s.overview.value = {openSessions: null, activeFamiliars: null, totalFamiliars: null};
      s.sessions.items = [{id: 'qa-1', title: '<img src=x onerror="window.__qaInjected=1">', projectRoot: '/qual/<b>bold</b>', harness: 'codex', status: 'paused',
        exitCode: null, familiarId: null, external: null, bound: false, createdAt: null, updatedAt: null}];
      s.familiars.items = [{id: 'qa-f', displayName: null, role: null, status: null, activeSessions: null, lastSeen: null}];
    }));
    await readAgain(page, status, ['fresh', null]);
    const sparse = await page.locator('[data-section=crSessions] table tr:not(.cr-head) td').allInnerTexts();
    assert.deepEqual(sparse, ['<img src=x onerror="window.__qaInjected=1">', 'qa-1', 'paused (unrecognized)', 'codex', '/qual/<b>bold</b>', 'None recorded',
      'Not reported', 'Not bound', 'None recorded', 'Not reported']);
    assert.equal(await page.locator('.coven-read img, .coven-read b').count(), 0);
    assert.equal(await page.evaluate(() => window.__qaInjected), undefined);
    assert.match(await page.locator('[data-section=crDaemon]').innerText(), /Coven build\s+Not reported/);
    assert.match(await page.locator('[data-section=crTotals]').innerText(), /Open sessions, as the daemon counts them\s+Not reported/);
    assert.deepEqual(await page.locator('[data-section=crFamiliars] table tr:not(.cr-head) td').allInnerTexts(),
      ['qa-f', 'qa-f', 'None recorded', 'Not reported', 'Not reported', 'Not recorded']);

    // Every unavailable reason: its own words, Coven's hint where there is one, and nothing else on screen.
    const hints = {daemon_not_running: 'Start it with: coven daemon start', unsupported_api_version: 'Update Coven or Compass.', capability_missing: 'Update Coven.'};
    const seen = new Set();
    for (const reason of ['daemon_not_running', 'endpoint_refused', 'unsupported_api_version', 'health_not_ready', 'capability_missing', 'timeout',
      'invalid_response', 'response_too_large', 'daemon_error', 'transport_failed', 'client_refused', 'home_unavailable', 'bridge_failed']) {
      await answer(page, ok(), down(reason, '<COVEN_HOME>/coven.sock'));
      await readAgain(page, status, ['fresh', null]);
      assert.ok(await tables(page) > 0, 'rows are on screen before the failure');
      await readAgain(page, status, ['unavailable', reason]);
      const text = await status.innerText();
      assert.match(text, /Nothing is shown, and no sample data is substituted\./, reason);
      assert.match(text, /Diagnostic: <COVEN_HOME>\/coven\.sock/, reason);
      assert.equal(await page.locator('.coven-read .cr-hint').count(), hints[reason] ? 1 : 0, reason);
      if (hints[reason]) assert.equal(await page.locator('.coven-read .cr-hint').innerText(), hints[reason]);
      assert.equal(await tables(page), 0, `${reason}: no row from the earlier read stays on screen`);
      assert.deepEqual(await sections(page), [], reason);
      assert.equal(await page.locator('#crAge').innerText(), 'No read is shown. Reads again every 10 s.');
      assert.equal(await page.locator('#app').isHidden(), true, `${reason}: the simulation does not appear`);
      seen.add(text);
      if (reason === 'daemon_not_running') await shot(page, 'app-desktop-daemon-not-running');
    }
    assert.equal(seen.size, 13, 'each reason reads differently');

    // The command itself failing, three ways.
    for (const [bad, detail] of [
      [{kind: 'reject', value: 'coven_snapshot not allowed'}, /Diagnostic: coven_snapshot not allowed/],
      [{kind: 'throw', value: 'runtime gone'}, /Diagnostic: runtime gone/],
      [{kind: 'resolve', value: {state: 'ok', sessions: [{title: 'not a snapshot'}]}}, /Diagnostic: The snapshot was not in the expected form\./],
    ]) {
      await answer(page, ok(), bad);
      await readAgain(page, status, ['fresh', null]);
      await readAgain(page, status, ['unavailable', 'bridge_failed']);
      assert.match(await status.innerText(), detail);
      assert.equal(await tables(page), 0);
    }

    // A daemon that changed mid-read: reconciling, nothing shown, and a reread a second later on its own.
    await answer(page, ok(), down('daemon_changed'), ok(s => { s.daemon.instance = '0123456789abcdef'; s.sessions.items = []; s.overview.value.openSessions = 0; }));
    await readAgain(page, status, ['fresh', null]);
    await readAgain(page, status, ['reconciling', 'daemon_changed']);
    assert.match(await status.innerText(), /COVEN DAEMON · RECONCILING\s*The daemon behind the socket changed during the read\. Nothing from the earlier daemon is shown\. Reading again\./i);
    assert.equal(await tables(page), 0);
    assert.equal(await page.locator('#crAge').innerText(), 'No read is shown. Reads again every 1 s.');
    await shot(page, 'app-desktop-reconciling');
    const beforeReread = (await calls(page)).length;
    await page.clock.fastForward(1000);
    await page.waitForFunction(() => document.querySelector('.coven-read [role=status]').getAttribute('data-state') === 'fresh');
    assert.equal((await calls(page)).length, beforeReread + 1, 'the reread needed no key press');
    assert.match(await page.locator('.coven-read .cr-restart').innerText(), /^The daemon restarted\. The read that finished at \d\d:\d\d:\d\d UTC was the first from the new daemon\. Nothing from the earlier daemon is shown\.$/);
    assert.match(await page.locator('[data-section=crSessions]').innerText(), /The daemon lists no sessions\./);
    assert.match(await page.locator('[data-section=crTotals]').innerText(), /Sessions in the list, counted by Compass\s+0/, 'a complete empty list is zero, not unknown');

    // A read that never comes back: the rows on screen are relabelled last known, then the guard ends it.
    await answer(page, ok(), HANG);
    await readAgain(page, status, ['fresh', null]);
    await readAgain(page, status, null);
    await page.clock.fastForward(31000);
    await page.waitForFunction(() => document.querySelector('.coven-read [role=status]').getAttribute('data-reason') === 'aged');
    assert.deepEqual(await state(status), ['stale', 'aged']);
    assert.match(await status.innerText(), /COVEN DAEMON · STALE\s*The last read is older than the 30 s freshness window\. Shown as last known, not current\./i);
    for (const caption of await page.locator('.coven-read caption').allInnerTexts()) assert.match(caption, / \(last known, not current\)$/);
    for (const heading of (await page.locator('.coven-read h2').allInnerTexts()).filter(h => !/^(Projects|Not available)/.test(h))) {
      assert.match(heading, / \(last known, not current\)$/);
    }
    await shot(page, 'app-desktop-stale');
    await page.clock.fastForward(15000);
    await page.waitForFunction(() => document.querySelector('.coven-read [role=status]').getAttribute('data-reason') === 'bridge_failed');
    assert.match(await status.innerText(), /Diagnostic: The command did not settle in time\./);
    assert.equal(await tables(page), 0);

    // It polls on its own every ten seconds.
    await answer(page, ok());
    const beforePoll = (await calls(page)).length;
    await page.clock.fastForward(10000);
    await page.waitForFunction(() => document.querySelector('.coven-read [role=status]').getAttribute('data-state') === 'fresh');
    assert.equal((await calls(page)).length, beforePoll + 1);

    // Whatever happened, the command was only ever called with its name.
    const all = await calls(page);
    assert.ok(all.length > 40);
    assert.ok(all.every(args => args.length === 1 && args[0] === 'coven_snapshot'), 'no argument is ever passed to the command');
    assert.deepEqual(await page.evaluate(() => window.__qaNet), []);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('narrow: the tables stack with their labels and nothing scrolls sideways', async () => {
  const long = '/qual/' + 'a-very-long-checkout-directory-name/'.repeat(6) + 'end';
  const {context, page, status, errors} = await open(narrow, {bridge: true, first: ok(s => { s.sessions.items[0].projectRoot = long; })});
  try {
    assert.deepEqual(await state(status), ['fresh', null]);
    await fitsViewport(page, 'narrow fresh');
    assert.equal(await page.locator('.coven-read .cr-head').first().isHidden(), true, 'the heading row gives way to per-cell labels');
    for (const caption of await page.locator('.coven-read caption').all()) {
      const box = await caption.boundingBox();
      assert.ok(box.width > 200 && box.height < 80, 'a caption reads across, not down');
    }
    const labels = await page.locator('[data-section=crSessions] table tr:not(.cr-head)').first().locator('td')
      .evaluateAll(cells => cells.map(cell => getComputedStyle(cell, '::before').content.replace(/^"|"$/g, '')));
    assert.deepEqual(labels, ['Title', 'Session', 'Status', 'Harness', 'Checkout root', 'Familiar', 'Supervision', 'Psyche binding', 'Exit code', 'Updated']);
    const button = await page.locator('#crRefresh').boundingBox();
    assert.ok(button.height >= 44, 'the button is a comfortable touch target');
    await shot(page, 'app-narrow-fresh');

    await focusReadAgain(page);
    await answer(page, down('daemon_not_running'));
    await readAgain(page, status, ['unavailable', 'daemon_not_running']);
    await fitsViewport(page, 'narrow unavailable');
    assert.equal(await tables(page), 0);
    await shot(page, 'app-narrow-daemon-not-running');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('desktop: under a content policy that refuses script-made style elements, the page is still styled', async () => {
  // The desktop app's style-src carries build-time hashes, which switch 'unsafe-inline' off. This policy
  // has the same effect on a style element made by script. The page's own inline style element is refused
  // here too, which is why this checks only rules that belong to this page.
  const refused = [];
  const {context, page, status} = await open(desktop, {bridge: true, policy: "style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'"});
  try {
    page.on('console', message => { if (/Content.Security.Policy/i.test(message.text())) refused.push(message.text()); });
    assert.deepEqual(await state(status), ['fresh', null]);
    assert.equal(await page.evaluate(() => document.body.getAttribute('data-projection-style')), 'constructed');
    // Proof that the policy is in force: a style element made by script changes nothing.
    assert.equal(await page.evaluate(() => {
      const probe = document.createElement('style');
      probe.textContent = '.coven-read h1{letter-spacing:7px}';
      document.head.appendChild(probe);
      return getComputedStyle(document.querySelector('.coven-read h1')).letterSpacing;
    }), 'normal', 'the policy refuses a style element made by script');
    const styled = await page.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      return {statusBorder: style('.coven-read [role=status]').borderTopWidth, statusPadding: style('.coven-read [role=status]').paddingLeft,
        buttonHeight: document.querySelector('#crRefresh').getBoundingClientRect().height, listDisplay: style('.coven-read dl').display,
        mainMax: style('.coven-read').maxWidth, cellBorder: style('.coven-read .cr-table td').borderBottomWidth};
    });
    assert.deepEqual(styled, {statusBorder: '1px', statusPadding: '14px', buttonHeight: styled.buttonHeight, listDisplay: 'grid', mainMax: '1180px', cellBorder: '1px'});
    assert.ok(styled.buttonHeight >= 44);
    assert.deepEqual(await page.evaluate(() => window.__qaNet), []);
    await shot(page, 'app-desktop-under-policy');
  } finally { await context.close(); }
});
