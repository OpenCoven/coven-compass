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
  const stop = source.watch(p => seen.push([p.availability.state, p.availability.reason]));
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
  const stop = source.watch(p => seen.push(p.availability.reason), 5000);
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

test('watching in a browser reports once and sets no timer', async () => {
  const timers = {count: 0, set() { this.count += 1; return 1; }, clear() {}};
  const seen = [];
  const stop = R.createSource({model: M, invoke: null, timers}).watch(p => seen.push(p.availability.reason));
  await settled();
  assert.deepEqual(seen, ['desktop_only']);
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
  const make = tag => ({tagName: tag.toUpperCase(), attributes: {}, children: [], hidden: false, _text: '',
    setAttribute(k, v) { this.attributes[k] = String(v); }, getAttribute(k) { return this.attributes[k]; },
    removeAttribute(k) { delete this.attributes[k]; }, appendChild(c) { this.children.push(c); return c; },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; }});
  const app = make('div');
  const doc = {head: make('head'), body: make('body'), createElement: make,
    createTextNode: text => ({textContent: text}), getElementById: id => (id === 'app' ? app : null), defaultView: view};
  return {doc, app};
}
const find = (node, pred) => pred(node) ? node : (node.children || []).map(c => find(c, pred)).find(Boolean) || null;
const role = name => node => node.attributes && node.attributes.role === name;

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
  assert.equal(find(doc.body, n => n.tagName === 'TABLE'), null);
  assert.equal(P.current().kind, 'coven');
  assert.equal((await P.current().read()).availability.reason, 'coven_module_missing');
});

test('in a browser the page shows the desktop-only state and a way back', async () => {
  // The window has the modules, as index.html loads them, and no desktop runtime.
  const {doc, app} = fakeDocument({CovenRead: R, CovenDaemonProjection: M});
  const p = await P.renderStandalone(doc, P.selectMode('?source=coven'), {});
  assert.equal(app.hidden, true);
  assert.equal(doc.body.getAttribute('data-projection-mode'), 'coven');
  assert.equal(p.availability.reason, 'desktop_only');
  const status = find(doc.body, role('status'));
  assert.equal(status.getAttribute('data-state'), 'unavailable');
  assert.equal(status.getAttribute('data-reason'), 'desktop_only');
  assert.equal(status.getAttribute('aria-live'), 'polite');
  assert.match(status.textContent, /^UnavailableThis read is only available in the Compass desktop app\./);
  assert.match(status.textContent, /Open the Compass desktop app\.$/);
  assert.equal(find(doc.body, n => n.tagName === 'H1').textContent, 'Coven Compass · Local Coven daemon');
  assert.equal(find(doc.body, n => n.tagName === 'A').getAttribute('href'), '?source=simulation');
  assert.equal(P.current().kind, 'coven');
});

test('in the desktop app the page reads through the runtime’s command and shows the state', async () => {
  const seen = [];
  const view = {CovenRead: R, CovenDaemonProjection: M,
    __TAURI__: {core: {invoke: (...args) => { seen.push(args); return Promise.resolve(captured); }}}};
  const {doc} = fakeDocument(view);
  const p = await P.renderStandalone(doc, P.selectMode('?source=coven'), {now: () => OBSERVED + 2000});
  assert.deepEqual(seen, [['coven_snapshot']]);
  assert.equal(p.availability.state, 'fresh');
  const status = find(doc.body, role('status'));
  assert.equal(status.getAttribute('data-state'), 'fresh');
  assert.equal(status.getAttribute('data-reason'), undefined);
  assert.match(status.textContent, /^Coven daemon · freshRead from the local Coven daemon\. Not authoritative in Compass/);

  const refused = fakeDocument({...view, __TAURI__: {core: {invoke: () => Promise.resolve(down('daemon_not_running'))}}});
  await P.renderStandalone(refused.doc, P.selectMode('?source=coven'), {});
  const stopped = find(refused.doc.body, role('status'));
  assert.equal(stopped.getAttribute('data-reason'), 'daemon_not_running');
  assert.match(stopped.textContent, /Start it with: coven daemon start$/);
});

test('an unknown source still lists the modes, and the guard still routes every non-simulation mode', async () => {
  const {doc} = fakeDocument();
  const p = await P.renderStandalone(doc, P.selectMode('?source=daemon'), {});
  assert.equal(p.availability.reason, 'invalid_mode');
  assert.match(p.availability.message, /Choose simulation, fixture, observation or coven\./);
});
