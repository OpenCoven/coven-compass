'use strict';
// The page side of the Coven daemon read: the ?source=coven projection source (dist/coven-read.js), its
// place in the projection seam, and its page in a DOM facade. No browser, no desktop app, no daemon.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../dist/coven-projection.js');
const R = require('../dist/coven-read.js');
const P = require('../dist/projection-source.js');

const dist = name => fs.readFileSync(path.join(__dirname, '..', 'dist', name), 'utf8');
const captured = JSON.parse(fs.readFileSync(path.join(__dirname, 'coven-read', 'daemon-snapshot.json'), 'utf8'));
const clone = value => JSON.parse(JSON.stringify(value));
const OBSERVED = Date.parse(captured.observedAt);
const down = reason => ({schema: M.SNAPSHOT_SCHEMA, observedAt: captured.observedAt, state: 'unavailable', reason, detail: null,
  daemon: null, sessions: null, familiars: null, overview: null});

/** A source over a scripted command. `answers` are values, Errors (rejections) or functions. */
function scripted(answers, extra = {}) {
  const calls = [];
  const clock = {now: OBSERVED + 1000};
  const timers = {pending: new Map(), next: 1,
    set(fn, ms) { const id = this.next++; this.pending.set(id, {fn, ms}); return id; },
    clear(id) { this.pending.delete(id); }};
  const invoke = (...args) => {
    calls.push(args);
    const answer = answers[Math.min(calls.length, answers.length) - 1];
    if (typeof answer === 'function') return answer();
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  const source = R.createSource({model: M, invoke, now: () => clock.now, timers, ...extra});
  return {source, calls, clock, timers};
}

function assertNothingShown(p, context) {
  assert.deepEqual(p.projects, [], context);
  assert.deepEqual(p.checkouts, [], context);
  assert.equal(p.sessions, null, context);
  assert.equal(p.familiars, null, context);
  assert.equal(p.daemon, null, context);
}

test('the bridge is the app’s one command, called with no arguments, and absent in a browser', async () => {
  for (const win of [undefined, null, {}, {__TAURI__: {}}, {__TAURI__: {core: {}}}, {__TAURI__: {core: {invoke: 'coven_snapshot'}}}]) {
    assert.equal(R.bridge(win), null);
  }
  const seen = [];
  const command = R.bridge({__TAURI__: {core: {invoke: (...args) => { seen.push(args); return Promise.resolve(captured); }}}});
  assert.equal(await command('/etc/passwd', {socket: '/tmp/other.sock'}), captured);
  assert.deepEqual(seen, [['coven_snapshot']], 'whatever the caller passes, the command gets its name and nothing else');
  assert.equal(R.COMMAND, 'coven_snapshot');
});

test('in a browser the read is unavailable and nothing is called', async () => {
  const source = R.createSource({model: M, invoke: null});
  assert.equal(source.kind, 'coven');
  for (const p of [source.current(), await source.read(), await source.read(), source.current()]) {
    assert.equal(p.availability.state, 'unavailable');
    assert.equal(p.availability.reason, 'desktop_only');
    assert.equal(p.availability.hint, 'Open the Compass desktop app.');
    assertNothingShown(p, 'desktop_only');
  }
  assert.equal(R.createSource({model: M}).current().availability.reason, 'desktop_only', 'no command given is the same as not in the app');
  assert.throws(() => R.createSource({invoke: () => {}}), /needs the CovenDaemonProjection model/);
});

test('the page side makes no request and touches only the one command', () => {
  const code = source => source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
  const reader = code(dist('coven-read.js'));
  assert.doesNotMatch(reader, /\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|\.src\s*=|localStorage|sessionStorage|indexedDB/);
  assert.deepEqual(reader.match(/core\.invoke\b/g), ['core.invoke', 'core.invoke'], 'one existence check and one call');
  assert.equal(reader.match(/__TAURI__/g).length, 2, 'the desktop runtime is touched in one place, the bridge');
  assert.match(reader, /return function \(\) \{ return core\.invoke\(COMMAND\); \};/);
  // No other script in the Site reaches for the desktop runtime.
  const dir = path.join(__dirname, '..', 'dist');
  const others = fs.readdirSync(dir).filter(name => /\.(?:js|html)$/.test(name) && name !== 'coven-read.js');
  for (const name of others) assert.doesNotMatch(dist(name), /__TAURI|coven_snapshot/, name);
});

test('a good read is shown fresh, then ages on the clock without another call', async () => {
  const {source, calls, clock, timers} = scripted([captured]);
  assert.equal(source.current(), null, 'nothing is shown before the first read');
  const p = await source.read();
  assert.equal(p.availability.state, 'fresh');
  assert.equal(p.sessions.items.length, 3);
  assert.equal(p.restarted, false);
  assert.deepEqual(calls, [[]], 'the command is called with no arguments');
  assert.equal(timers.pending.size, 0, 'the guard timer is cleared');
  clock.now = OBSERVED + M.STALE_AFTER_MS + 5000;
  const later = source.current();
  assert.equal(later.availability.state, 'stale');
  assert.equal(later.availability.reason, 'aged');
  assert.equal(later.sessions.items.length, 3);
  assert.equal(calls.length, 1);
});

test('overlapping reads share one call', async () => {
  let release;
  const {source, calls} = scripted([() => new Promise(resolve => { release = resolve; }), captured]);
  const first = source.read(), second = source.read();
  assert.equal(first, second);
  release(captured);
  assert.equal((await first).availability.state, 'fresh');
  assert.equal(calls.length, 1);
  await source.read();
  assert.equal(calls.length, 2, 'a settled read does not block the next one');
});

test('a command that rejects, throws, never settles or returns the wrong thing is unavailable', async () => {
  const denied = 'coven_snapshot not allowed. ' + 'x'.repeat(400);
  for (const [answer, detail] of [
    [new Error('boom'), 'boom'],
    [() => Promise.reject(denied), denied.slice(0, 200)],
    [() => { throw new Error('sync'); }, 'sync'],
    [() => Promise.reject(undefined), null],
    [{state: 'ok'}, 'The snapshot was not in the expected form.'],
    [undefined, 'The snapshot was not in the expected form.'],
    ['<script>alert(1)</script>', 'The snapshot was not in the expected form.'],
  ]) {
    const {source, timers} = scripted([answer]);
    const p = await source.read();
    assert.equal(p.availability.state, 'unavailable');
    assert.equal(p.availability.reason, 'bridge_failed');
    assert.equal(p.availability.detail, detail);
    assertNothingShown(p, String(detail));
    assert.equal(source.current(), p);
    assert.equal(timers.pending.size, 0);
  }

  const {source, timers} = scripted([() => new Promise(() => {})], {timeoutMs: 1234});
  const reading = source.read();
  const [[, guard]] = [...timers.pending];
  assert.equal(guard.ms, 1234);
  guard.fn();
  const p = await reading;
  assert.equal(p.availability.reason, 'bridge_failed');
  assert.equal(p.availability.detail, 'The command did not settle in time.');
});

test('the daemon’s own unavailable states pass through with their reasons', async () => {
  for (const [reason, state] of [['daemon_not_running', 'unavailable'], ['endpoint_refused', 'unavailable'],
    ['unsupported_api_version', 'unavailable'], ['timeout', 'unavailable'], ['daemon_changed', 'reconciling']]) {
    const {source} = scripted([down(reason)]);
    const p = await source.read();
    assert.equal(p.availability.state, state, reason);
    assert.equal(p.availability.reason, reason);
    assertNothingShown(p, reason);
  }
});

test('a failed read replaces what was shown, and a new daemon is announced once', async () => {
  const restarted = clone(captured);
  restarted.daemon.instance = '0123456789abcdef';
  restarted.sessions.items = [];
  restarted.overview.value.openSessions = 0;
  const {source} = scripted([captured, down('daemon_not_running'), new Error('gone'), restarted, restarted, captured]);

  assert.equal((await source.read()).sessions.items.length, 3);
  const stopped = await source.read();
  assert.equal(stopped.availability.reason, 'daemon_not_running');
  assertNothingShown(stopped, 'after a good read');
  assertNothingShown(source.current(), 'the earlier rows are not kept as current');
  assert.equal((await source.read()).availability.reason, 'bridge_failed');

  const back = await source.read();
  assert.equal(back.availability.state, 'fresh');
  assert.equal(back.restarted, true, 'the daemon is not the one shown before the failures');
  assert.deepEqual(back.sessions.items, [], 'nothing from the earlier daemon is carried over');
  assert.equal((await source.read()).restarted, false, 'said once');
  assert.equal((await source.read()).restarted, true, 'and again when it changes back');
});

const settled = () => new Promise(resolve => setImmediate(resolve));
const fire = (timers, ms) => {
  const [id, timer] = [...timers.pending].find(([, t]) => t.ms === ms) || [];
  assert.ok(timer, `a ${ms} ms timer is pending`);
  timers.pending.delete(id);
  timer.fn();
};
const waits = timers => [...timers.pending.values()].map(t => t.ms).sort((a, b) => a - b);

test('watching polls on an interval and says when a shown read goes stale', async () => {
  let release;
  const {source, calls, clock, timers} = scripted([captured, () => new Promise(resolve => { release = resolve; })]);
  const seen = [];
  const {stop} = source.watch(p => seen.push([p.availability.state, p.availability.reason]));
  await settled();
  assert.deepEqual(seen, [['fresh', null]]);
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 1000 + 1], 'one poll timer and one age timer');

  fire(timers, R.POLL_MS);            // the next read starts and does not come back
  await settled();
  assert.equal(calls.length, 2);
  clock.now = OBSERVED + M.STALE_AFTER_MS + 1;
  fire(timers, M.STALE_AFTER_MS - 1000 + 1);
  assert.deepEqual(seen[1], ['stale', 'aged'], 'the read on screen is relabelled without waiting for the daemon');
  assert.deepEqual(waits(timers), [R.BRIDGE_TIMEOUT_MS], 'only the pending command guard remains: an aged read sets no further age timer');

  clock.now += 4000;
  const next = clone(captured);
  next.observedAt = new Date(clock.now - 200).toISOString();
  release(next);
  await settled();
  assert.deepEqual(seen[2], ['fresh', null]);
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 200 + 1]);

  stop();
  assert.deepEqual(waits(timers), [], 'stopping clears every timer');
  assert.equal(seen.length, 3);
});

test('watching rereads sooner after the daemon changed, and keeps polling through failures', async () => {
  const {source, calls, timers} = scripted([down('daemon_changed'), down('daemon_not_running'), captured]);
  const seen = [];
  const {stop} = source.watch(p => seen.push(p.availability.reason), 5000);
  await settled();
  assert.deepEqual(waits(timers), [R.RECONCILE_MS]);
  fire(timers, R.RECONCILE_MS);
  await settled();
  assert.deepEqual(waits(timers), [5000], 'an unavailable read sets no age timer and polls at the given interval');
  fire(timers, 5000);
  await settled();
  assert.deepEqual(seen, ['daemon_changed', 'daemon_not_running', null]);
  assert.equal(calls.length, 3);
  stop();
  assert.deepEqual(waits(timers), []);
});

test('stopping while a read is in flight drops its result and leaves no timer', async () => {
  let release;
  const {source, calls, timers} = scripted([() => new Promise(resolve => { release = resolve; })]);
  const seen = [];
  const {stop} = source.watch(p => seen.push(p.availability.state));
  await settled();
  stop();
  release(captured);
  await settled();
  assert.deepEqual(seen, [], 'a read that lands after stop() is not shown');
  assert.deepEqual(waits(timers), [], 'and it starts no poll or age timer');
  assert.equal(calls.length, 1);
});

test('a reread asked for while a read is in flight leaves one poll timer', async () => {
  let release;
  const {source, calls, timers} = scripted([() => new Promise(resolve => { release = resolve; }), captured]);
  const {stop, refresh} = source.watch(() => {});
  await settled();
  refresh();                          // shares the read in flight
  release(captured);
  await settled();
  assert.equal(calls.length, 1, 'the two reads share one command call');
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 1000 + 1], 'one poll timer and one age timer, not two chains');
  fire(timers, R.POLL_MS);
  await settled();
  assert.equal(calls.length, 2);
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 1000 + 1]);
  stop();
  assert.deepEqual(waits(timers), []);
});

test('a reread asked for by hand restarts the interval and keeps the quick reread after a daemon change', async () => {
  const {source, calls, timers} = scripted([captured, down('daemon_changed'), captured]);
  const seen = [];
  const {stop, refresh} = source.watch(p => seen.push(p.availability.reason));
  await settled();
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 1000 + 1]);
  assert.equal((await refresh()).availability.reason, 'daemon_changed');
  assert.deepEqual(waits(timers), [R.RECONCILE_MS], 'one poll timer, set from the reread, and no age timer for a read that shows nothing');
  fire(timers, R.RECONCILE_MS);
  await settled();
  assert.deepEqual(seen, [null, 'daemon_changed', null]);
  assert.equal(calls.length, 3);
  assert.deepEqual(waits(timers), [R.POLL_MS, M.STALE_AFTER_MS - 1000 + 1]);
  stop();
  assert.deepEqual(waits(timers), []);
});

test('watching in a browser reports once and sets no timer', async () => {
  const timers = {count: 0, set() { this.count += 1; return 1; }, clear() {}};
  const seen = [];
  const {stop, refresh} = R.createSource({model: M, invoke: null, timers}).watch(p => seen.push(p.availability.reason));
  await settled();
  assert.deepEqual(seen, ['desktop_only']);
  assert.equal((await refresh()).availability.reason, 'desktop_only');
  assert.equal(timers.count, 0);
  stop();
});

test('the seam knows the mode and never mistakes it for the simulation', () => {
  assert.deepEqual(P.MODES, ['simulation', 'fixture', 'observation', 'coven']);
  assert.deepEqual(P.selectMode('?source=coven'), {mode: 'coven', requested: 'coven', scenario: null, explicit: true});
  assert.equal(P.selectMode('?source=%20COVEN%20').mode, 'coven');
  assert.equal(P.selectMode('?source=coven&scenario=fresh').scenario, null, 'the mode takes no scenario');
  for (const near of ['daemon', 'live', 'coven-daemon', 'covens']) assert.equal(P.selectMode('?source=' + near).mode, 'invalid', near);
  const index = dist('index.html');
  const order = ['<script src="coven-projection.js"></script>', '<script src="coven-read.js"></script>',
    '<script src="projection-source.js"></script>', '<script>\n(async () => {'].map(tag => index.indexOf(tag));
  assert.ok(order.every(position => position > 0), 'every script is present');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the mapper and the reader load before the seam, and the seam before the application');
});

function fakeDocument(view = {}) {
  const make = tag => ({tagName: tag.toUpperCase(), attributes: {}, children: [], hidden: false, _text: '', listeners: {},
    setAttribute(k, v) { this.attributes[k] = String(v); }, getAttribute(k) { return this.attributes[k]; },
    removeAttribute(k) { delete this.attributes[k]; }, appendChild(c) { this.children.push(c); return c; },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; }});
  const app = make('div');
  const doc = {head: make('head'), body: make('body'), createElement: make,
    createTextNode: text => ({textContent: text}), getElementById: id => (id === 'app' ? app : null), defaultView: view};
  return {doc, app};
}
const find = (node, pred) => pred(node) ? node : (node.children || []).map(c => find(c, pred)).find(Boolean) || null;
const findAll = (node, pred, out = []) => { if (pred(node)) out.push(node); (node.children || []).forEach(c => findAll(c, pred, out)); return out; };
const role = name => node => node.attributes && node.attributes.role === name;
const tag = name => node => node.tagName === name;
const sectionOf = (doc, id) => find(doc.body, n => n.attributes && n.attributes['data-section'] === id);
const rowsOf = table => table.children.filter(c => c.tagName === 'TR' && c.attributes.class !== 'cr-head').map(tr => tr.children.map(td => td.textContent));
const manualTimers = () => ({pending: new Map(), next: 1,
  set(fn, ms) { const id = this.next++; this.pending.set(id, {fn, ms}); return id; }, clear(id) { this.pending.delete(id); }});

/** The page in a facade, over a scripted runtime. Timers never run unless a test fires them. */
async function openPage(answers, extra = {}) {
  const calls = [];
  const clock = {now: OBSERVED + 2000};
  const timers = manualTimers();
  const core = {invoke: (...args) => {
    calls.push(args);
    const answer = answers[Math.min(calls.length, answers.length) - 1];
    if (typeof answer === 'function') return answer();
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }};
  const listeners = {};
  const view = {CovenRead: R, CovenDaemonProjection: M, __TAURI__: {core}, addEventListener: (type, fn) => { listeners[type] = fn; }, ...extra.view};
  const {doc, app} = fakeDocument(view);
  let handle;
  const first = await P.renderStandalone(doc, P.selectMode('?source=coven'), {now: () => clock.now, timers, onView: v => { handle = v; }});
  return {doc, app, calls, clock, timers, handle, first, listeners, status: find(doc.body, role('status'))};
}

test('without the reader modules the page says so and reads nothing', async () => {
  const {doc, app} = fakeDocument();
  const p = await P.renderStandalone(doc, P.selectMode('?source=coven'), {});
  assert.equal(app.hidden, true, 'the simulation UI is hidden');
  assert.equal(doc.body.getAttribute('data-projection-mode'), 'coven');
  assert.equal(p.availability.state, 'unavailable');
  assert.equal(p.availability.reason, 'coven_module_missing');
  assert.equal(p.source.kind, 'coven');
  assert.deepEqual(p.projects, []);
  assert.match(find(doc.body, role('alert')).textContent, /did not load\. Nothing is read, and no sample data is substituted\./);
  assert.equal(find(doc.body, tag('TABLE')), null);
  assert.equal(P.current().kind, 'coven');
  assert.equal((await P.current().read()).availability.reason, 'coven_module_missing');
});

test('in a browser the page shows the desktop-only state, a way back, and nothing else', async () => {
  // The window has the modules, as index.html loads them, and no desktop runtime.
  const timers = {count: 0, set() { this.count += 1; return 1; }, clear() {}};
  const {doc, app} = fakeDocument({CovenRead: R, CovenDaemonProjection: M});
  const p = await P.renderStandalone(doc, P.selectMode('?source=coven'), {timers});
  assert.equal(app.hidden, true);
  assert.equal(doc.body.getAttribute('data-projection-mode'), 'coven');
  assert.equal(doc.body.getAttribute('data-projection-state'), 'unavailable');
  assert.equal(p.availability.reason, 'desktop_only');
  const status = find(doc.body, role('status'));
  assert.equal(status.getAttribute('data-state'), 'unavailable');
  assert.equal(status.getAttribute('data-reason'), 'desktop_only');
  assert.equal(status.getAttribute('aria-live'), 'polite');
  assert.match(status.textContent, /^UnavailableThis read is only available in the Compass desktop app\./);
  assert.match(status.textContent, /Open the Compass desktop app\.$/);
  assert.equal(find(doc.body, tag('H1')).textContent, 'Coven Compass · Local Coven daemon');
  assert.equal(find(doc.body, tag('A')).getAttribute('href'), '?source=simulation');
  assert.equal(find(doc.body, tag('BUTTON')), null, 'there is nothing to read again in a browser');
  assert.equal(find(doc.body, tag('TABLE')), null);
  assert.deepEqual(findAll(doc.body, tag('SECTION')), [], 'no section is drawn');
  assert.equal(find(doc.body, n => n.attributes && n.attributes.id === 'crAge').textContent, 'No read is made in a browser.');
  assert.equal(timers.count, 0, 'no timer is set');
  assert.equal(P.current().kind, 'coven');
});

test('in the desktop app the page draws the read: daemon, totals, checkouts, sessions, familiars', async () => {
  const {doc, calls, status, timers, handle} = await openPage([captured]);
  assert.deepEqual(calls, [['coven_snapshot']]);
  assert.equal(status.getAttribute('data-state'), 'fresh');
  assert.equal(status.getAttribute('data-reason'), undefined);
  assert.match(status.textContent, /^Coven daemon · freshRead from the local Coven daemon\. Not authoritative in Compass/);
  assert.equal(doc.body.getAttribute('data-projection-state'), 'fresh');
  assert.equal(find(doc.body, n => n.attributes && n.attributes.id === 'crAge').textContent,
    `Last read finished at ${captured.observedAt.slice(11, 19)} UTC. Reads again every 10 s.`);
  assert.deepEqual(findAll(doc.body, tag('SECTION')).map(s => s.attributes['data-section']),
    ['crDaemon', 'crTotals', 'crProjects', 'crCheckouts', 'crSessions', 'crFamiliars', 'crNotSupplied']);

  const pairs = id => { const dl = find(sectionOf(doc, id), tag('DL')); const out = {}; for (let i = 0; i < dl.children.length; i += 2) out[dl.children[i].textContent] = dl.children[i + 1].textContent; return out; };
  assert.deepEqual(pairs('crDaemon'), {Contract: 'coven.daemon.v1', 'Coven build': captured.daemon.covenVersion,
    'Daemon started': captured.daemon.startedAt, Instance: captured.daemon.instance});
  assert.deepEqual(pairs('crTotals'), {'Open sessions, as the daemon counts them': '2', 'Familiars active, as the daemon counts them': '0 of 2',
    'Sessions in the list, counted by Compass': '3', 'Open sessions in the list, counted by Compass': '2', 'Checkouts in the list, counted by Compass': '2'});

  const projects = sectionOf(doc, 'crProjects');
  assert.match(projects.textContent, /Project identity: not issued\./);
  assert.match(projects.textContent, /A checkout is not a Project\./);
  assert.equal(find(projects, n => n.attributes && n.attributes['data-project-identity']).getAttribute('data-project-identity'), 'not_issued');

  assert.deepEqual(rowsOf(find(sectionOf(doc, 'crCheckouts'), tag('TABLE'))),
    [['/qual/checkout-a', '2', '1', 'running 1, failed 1'], ['/qual/checkout-b', '1', '1', 'running 1']]);
  const sessions = find(sectionOf(doc, 'crSessions'), tag('TABLE'));
  const failed = rowsOf(sessions).find(row => row[1] === 'qual-a2');
  const source = captured.sessions.items.find(item => item.id === 'qual-a2');
  assert.deepEqual(failed, [source.title, 'qual-a2', 'failed', source.harness, '/qual/checkout-a', source.familiarId || 'None recorded',
    'Reported to Coven, not supervised by it', 'Not bound', '3', source.updatedAt]);
  for (const tr of sessions.children.filter(c => c.tagName === 'TR' && c.attributes.class !== 'cr-head')) {
    assert.deepEqual(tr.children.map(td => td.attributes['data-label']),
      ['Title', 'Session', 'Status', 'Harness', 'Checkout root', 'Familiar', 'Supervision', 'Psyche binding', 'Exit code', 'Updated'],
      'every cell carries its column label for the narrow layout');
  }
  assert.match(sectionOf(doc, 'crSessions').textContent, /is not proof that a process stopped/);
  assert.deepEqual(rowsOf(find(sectionOf(doc, 'crFamiliars'), tag('TABLE'))).map(row => [row[1], row[5]]), [['ember', 'Not recorded'], ['wren', 'Not recorded']],
    'the daemon\u2019s placeholder for last seen reads as not recorded');

  const absent = pairs('crNotSupplied');
  assert.equal(Object.keys(absent).length, 8);
  assert.ok(Object.values(absent).every(value => value === 'Not available from this daemon'));
  assert.ok('Projects and their IDs' in absent && 'Castles' in absent);
  assert.doesNotMatch(doc.body.textContent, /Project ID:|Castle:/);
  assert.equal(find(doc.body, tag('BUTTON')).textContent, 'Read again');
  handle.stop();
  assert.equal(timers.pending.size, 0);
});

test('missing values read as the field map words them, never as zero', async () => {
  const sparse = clone(captured);
  sparse.daemon.covenVersion = null; sparse.daemon.startedAt = null; sparse.daemon.instance = null;
  sparse.overview.value = {openSessions: null, activeFamiliars: 0, totalFamiliars: null};
  sparse.sessions.items = [{id: 's1', title: null, projectRoot: '/r', harness: 'codex', status: 'paused', exitCode: null, familiarId: null,
    external: null, bound: true, createdAt: null, updatedAt: null}];
  sparse.familiars.items = [{id: 'f1', displayName: null, role: null, status: null, activeSessions: null, lastSeen: null}];
  const {doc, handle} = await openPage([sparse]);
  const text = id => sectionOf(doc, id).textContent;
  assert.match(text('crDaemon'), /Coven buildNot reportedDaemon startedNot reportedInstanceNot reported/);
  assert.match(text('crTotals'), /Open sessions, as the daemon counts themNot reportedFamiliars active, as the daemon counts themNot reported/);
  assert.deepEqual(rowsOf(find(sectionOf(doc, 'crSessions'), tag('TABLE'))),
    [['Untitled', 's1', 'paused (unrecognized)', 'codex', '/r', 'None recorded', 'Not reported', 'Bound', 'None recorded', 'Not reported']]);
  assert.deepEqual(rowsOf(find(sectionOf(doc, 'crCheckouts'), tag('TABLE'))), [['/r', '1', '0', 'unrecognized 1']]);
  assert.deepEqual(rowsOf(find(sectionOf(doc, 'crFamiliars'), tag('TABLE'))), [['f1', 'f1', 'None recorded', 'Not reported', 'Not reported', 'Not recorded']]);
  assert.doesNotMatch(doc.body.textContent, /\u2014/);
  const marked = findAll(doc.body, n => n.attributes && n.attributes.class === 'cr-missing').map(n => n.textContent);
  assert.ok(marked.includes('Untitled') && marked.includes('Not recorded'), 'missing values are marked as missing, not styled as data');
  handle.stop();
});

test('a partial read names what was not read and draws the rest', async () => {
  const partial = clone(captured);
  partial.sessions = {status: 'unavailable', reason: 'capability_missing', detail: null, complete: false, items: []};
  partial.familiars = {status: 'unavailable', reason: 'not_available', detail: 'HTTP 404 not_found', items: []};
  partial.overview = {status: 'unavailable', reason: 'daemon_error', detail: null, value: null};
  const {doc, status, handle} = await openPage([partial]);
  assert.equal(status.getAttribute('data-state'), 'stale');
  assert.equal(status.getAttribute('data-reason'), 'partial');
  assert.match(sectionOf(doc, 'crSessions').textContent, /Not available from this daemon\. The session list was not read: capability missing\./);
  assert.match(sectionOf(doc, 'crCheckouts').textContent, /Not available from this daemon\. The session list was not read/);
  assert.match(sectionOf(doc, 'crFamiliars').textContent, /The familiar roster was not read: not available\. Diagnostic: HTTP 404 not_found/);
  assert.match(sectionOf(doc, 'crTotals').textContent, /Open sessions, as the daemon counts themNot read \(daemon error\)/);
  assert.match(sectionOf(doc, 'crTotals').textContent, /Sessions in the list, counted by CompassNot counted: the session list was not read/);
  assert.equal(find(doc.body, tag('TABLE')), null);
  handle.stop();

  const cut = clone(captured);
  cut.sessions.complete = false; cut.sessions.reason = 'too_many_sessions';
  const second = await openPage([cut]);
  assert.equal(find(sectionOf(second.doc, 'crSessions'), tag('CAPTION')).textContent, 'Sessions in the daemon’s order (incomplete: too many sessions)');
  assert.match(sectionOf(second.doc, 'crTotals').textContent, /counted by CompassNot counted: the session list is incomplete/);
  second.handle.stop();
});

test('a failed read clears the page, and the way back needs no daemon', async () => {
  const {doc, status, handle, timers} = await openPage([captured, down('daemon_not_running'), captured]);
  assert.ok(find(doc.body, tag('TABLE')));
  await handle.refresh();
  assert.equal(status.getAttribute('data-reason'), 'daemon_not_running');
  assert.match(status.textContent, /No Coven daemon is running in this Coven home\..*Start it with: coven daemon start$/);
  assert.equal(find(doc.body, tag('TABLE')), null, 'no row from the earlier read stays on screen');
  assert.deepEqual(findAll(doc.body, tag('SECTION')), []);
  assert.equal(doc.body.getAttribute('data-projection-state'), 'unavailable');
  assert.equal(find(doc.body, n => n.attributes && n.attributes.id === 'crAge').textContent, 'No read is shown. Reads again every 10 s.');
  assert.equal(find(doc.body, tag('A')).getAttribute('href'), '?source=simulation');
  await handle.refresh();
  assert.equal(status.getAttribute('data-state'), 'fresh');
  assert.ok(find(doc.body, tag('TABLE')), 'the next good read draws again');
  assert.doesNotMatch(status.textContent, /restarted/, 'the same daemon coming back is not a restart');
  handle.stop();
  assert.equal(timers.pending.size, 0);
});

test('the button reads again, and the live region is rewritten only when what it says changes', async () => {
  const next = clone(captured);
  next.observedAt = new Date(OBSERVED + 5000).toISOString();
  const {doc, status, calls, handle, clock} = await openPage([captured, next]);
  const button = find(doc.body, tag('BUTTON'));
  assert.equal(button.getAttribute('type'), 'button');
  const firstBadge = status.children[0];
  const table = find(sectionOf(doc, 'crSessions'), tag('TABLE'));
  clock.now = OBSERVED + 6000;
  await button.listeners.click[0]();
  assert.equal(calls.length, 2);
  assert.equal(status.children[0], firstBadge, 'the same state is not announced twice');
  assert.equal(find(sectionOf(doc, 'crSessions'), tag('TABLE')), table, 'unchanged rows are not redrawn');
  assert.match(find(doc.body, n => n.attributes && n.attributes.id === 'crAge').textContent, new RegExp(next.observedAt.slice(11, 19)));
  handle.stop();
});

test('a read that goes stale on screen is relabelled last known in every caption', async () => {
  let release;
  const {doc, status, timers, clock, handle} = await openPage([captured, () => new Promise(resolve => { release = resolve; })]);
  fire(timers, R.POLL_MS);
  clock.now = OBSERVED + M.STALE_AFTER_MS + 1;
  fire(timers, M.STALE_AFTER_MS - 2000 + 1);
  assert.equal(status.getAttribute('data-state'), 'stale');
  assert.equal(status.getAttribute('data-reason'), 'aged');
  assert.match(status.textContent, /Shown as last known, not current\./);
  for (const caption of findAll(doc.body, tag('CAPTION'))) assert.match(caption.textContent, / \(last known, not current\)$/);
  for (const id of ['crDaemon', 'crTotals', 'crSessions']) assert.match(find(sectionOf(doc, id), tag('H2')).textContent, /\(last known, not current\)$/);
  release(down('daemon_changed'));
  await settled();
  assert.equal(status.getAttribute('data-state'), 'reconciling');
  assert.deepEqual(findAll(doc.body, tag('SECTION')), [], 'nothing from the earlier daemon is shown while reconciling');
  assert.equal(find(doc.body, n => n.attributes && n.attributes.id === 'crAge').textContent, 'No read is shown. Reads again every 1 s.');
  handle.stop();
});

test('a restarted daemon is announced with the time of the first read from it, and the note stays', async () => {
  const restarted = clone(captured);
  restarted.daemon.instance = '0123456789abcdef';
  restarted.observedAt = new Date(OBSERVED + 20000).toISOString();
  const {status, handle, clock} = await openPage([captured, down('daemon_not_running'), restarted, restarted]);
  await handle.refresh();
  clock.now = OBSERVED + 21000;
  await handle.refresh();
  assert.equal(status.getAttribute('data-state'), 'fresh');
  const note = find(status, n => n.attributes && n.attributes.class === 'cr-restart');
  assert.match(note.textContent, new RegExp(`^The daemon restarted\\. The read that finished at ${restarted.observedAt.slice(11, 19)} UTC was the first from the new daemon\\.`));
  await handle.refresh();
  assert.equal(find(status, n => n.attributes && n.attributes.class === 'cr-restart'), note, 'the note is not re-announced or dropped by the next poll');
  handle.stop();
});

test('the page’s rules go in as a constructed sheet where there is one, and as an element otherwise', async () => {
  const plain = await openPage([captured]);
  assert.equal(plain.doc.body.getAttribute('data-projection-style'), 'element');
  assert.equal(find(plain.doc.head, tag('STYLE')).textContent.includes('.coven-read'), true);
  plain.handle.stop();

  const sheets = [];
  class CSSStyleSheet { replaceSync(text) { this.text = text; sheets.push(this); } }
  const calls = [];
  const view = {CovenRead: R, CovenDaemonProjection: M, CSSStyleSheet, __TAURI__: {core: {invoke: (...args) => { calls.push(args); return Promise.resolve(captured); }}}};
  const {doc} = fakeDocument(view);
  const existing = {};
  doc.adoptedStyleSheets = [existing];
  let handle;
  await P.renderStandalone(doc, P.selectMode('?source=coven'), {timers: manualTimers(), onView: v => { handle = v; }});
  assert.equal(doc.body.getAttribute('data-projection-style'), 'constructed');
  assert.equal(find(doc.head, tag('STYLE')), null, 'no style element is made, so the desktop content policy has nothing to refuse');
  assert.deepEqual(doc.adoptedStyleSheets, [existing, sheets[0]], 'sheets already adopted are kept');
  assert.match(sheets[0].text, /\.coven-read \.cr-status/);
  handle.stop();
});

test('leaving the page stops the polling', async () => {
  const {timers, listeners} = await openPage([captured]);
  assert.equal(timers.pending.size, 2);
  listeners.pagehide();
  assert.equal(timers.pending.size, 0);
});

test('an unknown source still lists the modes', async () => {
  const {doc} = fakeDocument();
  const p = await P.renderStandalone(doc, P.selectMode('?source=daemon'), {});
  assert.equal(p.availability.reason, 'invalid_mode');
  assert.match(p.availability.message, /Choose simulation, fixture, observation or coven\./);
});
