'use strict';
// The pure mapper from a daemon snapshot to a projection (src/coven-projection.ts, generated into dist/).
// tests/coven-read/daemon-snapshot.json is what the desktop reader printed with --coven-snapshot against
// coven v0.5.2 on a disposable Coven home seeded with a synthetic roster and three external sessions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../dist/coven-projection.js');

const captured = JSON.parse(fs.readFileSync(path.join(__dirname, 'coven-read', 'daemon-snapshot.json'), 'utf8'));
const clone = value => JSON.parse(JSON.stringify(value));
const OBSERVED = Date.parse(captured.observedAt);
const at = (snapshot, ageMs = 1000, extra = {}) => M.project(snapshot, {now: OBSERVED + ageMs, ...extra});
const changed = change => { const copy = clone(captured); change(copy); return copy; };
const session = (id, projectRoot, status, extra = {}) => ({id, title: null, projectRoot, harness: 'codex', status, exitCode: null,
  familiarId: null, external: false, bound: false, createdAt: null, updatedAt: null, ...extra});

function assertNothingShown(p, context) {
  assert.deepEqual(p.projects, [], context);
  assert.deepEqual(p.checkouts, [], context);
  assert.equal(p.sessions, null, context);
  assert.equal(p.familiars, null, context);
  assert.equal(p.daemon, null, context);
  assert.deepEqual(p.totals, {daemon: null, daemonReason: null, counted: null}, context);
  assert.equal(p.complete, false, context);
  assert.equal(p.source.authoritative, false, context);
}

test('the reader’s real output maps to a fresh, complete, non-authoritative projection', () => {
  assert.equal(M.validSnapshot(captured), true);
  const p = at(captured);
  assert.equal(p.schema, 'coven-compass.projection/1');
  assert.deepEqual(p.source, {kind: 'coven', label: 'Local Coven daemon (desktop app, read-only)', authoritative: false});
  assert.equal(p.availability.state, 'fresh');
  assert.equal(p.availability.reason, null);
  assert.equal(p.availability.message, 'Read from the local Coven daemon. Not authoritative in Compass: the daemon remains the authority.');
  assert.deepEqual(p.freshness, {observedAt: captured.observedAt, ageMs: 1000, staleAfterMs: M.STALE_AFTER_MS});
  assert.equal(p.complete, true);
  assert.deepEqual(p.daemon, captured.daemon);
  assert.equal(p.daemon.apiVersion, 'coven.daemon.v1');
  assert.deepEqual(p.sessions.items.map(s => [s.id, s.status, s.kind]),
    [['qual-b1', 'running', 'open'], ['qual-a2', 'failed', 'terminal'], ['qual-a1', 'running', 'open']]);
  assert.deepEqual(p.familiars.items.map(f => f.id), ['ember', 'wren']);
  assert.deepEqual(captured.familiars.items.map(f => f.lastSeen), ['\u2014', '\u2014'], 'the daemon sent its placeholder');
  assert.deepEqual(p.familiars.items.map(f => f.lastSeen), [null, null], 'a placeholder is not a value');
  assert.equal(at(changed(s => { s.familiars.items[0].lastSeen = '2 minutes ago'; })).familiars.items[0].lastSeen, '2 minutes ago');
  assert.deepEqual(p.totals.daemon, {openSessions: 2, activeFamiliars: 0, totalFamiliars: 2});
  assert.deepEqual(p.totals.counted, {sessions: 3, open: 2, checkouts: 2});
});

test('no Project is ever produced: sessions group into checkouts by their exact root', () => {
  const p = at(captured);
  assert.deepEqual(p.projects, []);
  assert.equal(p.projectIdentity, 'not_issued');
  assert.deepEqual(p.checkouts.map(c => [c.root, c.sessions, c.open]), [['/qual/checkout-a', 2, 1], ['/qual/checkout-b', 1, 1]]);
  assert.deepEqual(p.checkouts[0].byStatus, {created: 0, running: 1, idle: 0, completed: 0, failed: 1, killed: 0, orphaned: 0});
  for (const checkout of p.checkouts) {
    assert.deepEqual(Object.keys(checkout).sort(), ['byStatus', 'open', 'root', 'sessions', 'unrecognized'],
      'a checkout carries its path and counts, and no id, reference or name');
  }
  assert.doesNotMatch(JSON.stringify(p), /"(?:projectId|reference|ref|opaque|castle)"/i);

  // Roots are compared byte for byte: no trimming, case folding or path resolution.
  const lookalikes = changed(s => {
    s.sessions.items = [session('1', '/Repo', 'running'), session('2', '/repo', 'running'), session('3', '/repo/', 'idle'),
      session('4', '/repo/../repo', 'created'), session('5', ' /repo', 'completed'), session('6', '/repo', 'killed')];
    s.overview.value.openSessions = 4;
  });
  assert.deepEqual(at(lookalikes).checkouts.map(c => [c.root, c.sessions]),
    [[' /repo', 1], ['/Repo', 1], ['/repo', 2], ['/repo/', 1], ['/repo/../repo', 1]]);
});

test('an unrecognized status is shown as sent and counted in no group', () => {
  const p = at(changed(s => { s.sessions.items = [session('x', '/r', 'paused'), session('y', '/r', 'idle'), session('z', '/r', 'orphaned')]; }));
  assert.deepEqual(p.sessions.items.map(s => s.kind), ['unrecognized', 'open', 'terminal']);
  const [checkout] = p.checkouts;
  assert.equal(checkout.sessions, 3);
  assert.equal(checkout.unrecognized, 1);
  assert.equal(checkout.open, 1);
  assert.equal(Object.values(checkout.byStatus).reduce((a, b) => a + b, 0), 2);
  assert.equal(checkout.byStatus.paused, undefined);
  assert.equal(p.totals.counted.open, 1);
});

test('a value the daemon did not report stays null, and a reported zero stays zero', () => {
  const p = at(changed(s => {
    s.daemon.covenVersion = null; s.daemon.startedAt = null; s.daemon.instance = null;
    s.overview.value = {openSessions: 0, activeFamiliars: null, totalFamiliars: null};
    s.familiars.items[0].activeSessions = null; s.familiars.items[0].lastSeen = null;
    s.sessions.items = [];
  }));
  assert.equal(p.availability.state, 'fresh');
  assert.deepEqual(p.daemon, {apiVersion: 'coven.daemon.v1', covenVersion: null, startedAt: null, instance: null});
  assert.deepEqual(p.totals.daemon, {openSessions: 0, activeFamiliars: null, totalFamiliars: null});
  assert.equal(p.familiars.items[0].activeSessions, null);
  assert.equal(p.familiars.items[1].activeSessions, 0);
  assert.deepEqual(p.totals.counted, {sessions: 0, open: 0, checkouts: 0}, 'a complete empty list is zero sessions, not unknown');
  assert.deepEqual(p.checkouts, []);
});

test('age decides fresh or stale, and a read from the future has no age', () => {
  assert.equal(at(captured, M.STALE_AFTER_MS).availability.state, 'fresh', 'exactly at the window is still fresh');
  const aged = at(captured, M.STALE_AFTER_MS + 1);
  assert.equal(aged.availability.state, 'stale');
  assert.equal(aged.availability.reason, 'aged');
  assert.match(aged.availability.message, /^The last read is older than the 30 s freshness window\. Shown as last known, not current\./);
  assert.equal(at(captured, 3600000).availability.message, aged.availability.message, 'the message does not change as the read gets older');
  assert.equal(at(captured, 20000).availability.message, at(captured, 10).availability.message);
  assert.equal(aged.sessions.items.length, 3, 'a stale read still shows what was read, labelled');
  assert.equal(at(captured, 5000, {staleAfterMs: 1000}).availability.reason, 'aged');
  assert.equal(at(captured, 5000, {staleAfterMs: -1}).freshness.staleAfterMs, M.STALE_AFTER_MS, 'an invalid window falls back to the default');

  const jitter = at(captured, -1500);
  assert.equal(jitter.availability.state, 'fresh', 'two clock reads a moment apart are not skew');
  assert.equal(jitter.freshness.ageMs, 0);
  const skew = at(captured, -60000);
  assert.equal(skew.availability.state, 'stale');
  assert.equal(skew.availability.reason, 'clock_skew');
  assert.equal(skew.freshness.ageMs, null);
  assert.match(skew.availability.message, /Its age is unknown/);
});

test('a failed or incomplete read makes the projection partial and names what is missing', () => {
  const noSessions = at(changed(s => { s.sessions = {status: 'unavailable', reason: 'capability_missing', detail: null, complete: false, items: []}; }));
  assert.equal(noSessions.availability.state, 'stale');
  assert.equal(noSessions.availability.reason, 'partial');
  assert.equal(noSessions.complete, false);
  assert.equal(noSessions.sessions.reason, 'capability_missing');
  assert.deepEqual(noSessions.checkouts, []);
  assert.equal(noSessions.totals.counted, null, 'nothing is counted from a list that was not read');
  assert.deepEqual(noSessions.totals.daemon, {openSessions: 2, activeFamiliars: 0, totalFamiliars: 2}, 'the daemon’s own totals still show');
  assert.equal(noSessions.familiars.items.length, 2);

  const incomplete = at(changed(s => { s.sessions.complete = false; s.sessions.reason = 'too_many_sessions'; }));
  assert.equal(incomplete.availability.reason, 'partial');
  assert.equal(incomplete.sessions.items.length, 3);
  assert.equal(incomplete.checkouts.length, 2, 'the rows that were read are grouped');
  assert.equal(incomplete.totals.counted, null, 'an incomplete list has no total');

  const noOverview = at(changed(s => { s.overview = {status: 'unavailable', reason: 'not_available', detail: 'HTTP 404 not_found', value: null}; }));
  assert.equal(noOverview.availability.reason, 'partial');
  assert.equal(noOverview.totals.daemon, null);
  assert.equal(noOverview.totals.daemonReason, 'not_available');
  assert.deepEqual(noOverview.totals.counted, {sessions: 3, open: 2, checkouts: 2});

  const noFamiliars = at(changed(s => { s.familiars = {status: 'unavailable', reason: 'invalid_response', detail: null, items: []}; }));
  assert.equal(noFamiliars.availability.reason, 'partial');
  assert.equal(noFamiliars.familiars.status, 'unavailable');

  assert.equal(at(changed(s => { s.sessions.complete = false; s.sessions.reason = 'timeout'; }), M.STALE_AFTER_MS + 1).availability.reason, 'aged',
    'age is reported before partiality: an old read is not current either way');
});

test('every unavailable reason has its own message, and none shows anything', () => {
  const reasons = ['home_unavailable', 'daemon_not_running', 'endpoint_refused', 'unsupported_api_version', 'health_not_ready',
    'capability_missing', 'timeout', 'invalid_response', 'response_too_large', 'daemon_error', 'transport_failed', 'client_refused', 'bridge_failed'];
  const messages = new Set();
  for (const reason of reasons) {
    const p = M.project({schema: M.SNAPSHOT_SCHEMA, observedAt: captured.observedAt, state: 'unavailable', reason,
      detail: '<COVEN_HOME>/coven.sock', daemon: null, sessions: null, familiars: null, overview: null});
    assert.equal(p.availability.state, 'unavailable', reason);
    assert.equal(p.availability.reason, reason);
    assert.equal(p.availability.detail, '<COVEN_HOME>/coven.sock', reason);
    assert.match(p.availability.message, /Nothing is shown, and no sample data is substituted\.$/, reason);
    assert.deepEqual(p.freshness, {observedAt: null, ageMs: null, staleAfterMs: null}, reason);
    assertNothingShown(p, reason);
    messages.add(p.availability.message);
  }
  assert.equal(messages.size, reasons.length, 'each reason reads differently');
  assert.equal(M.unavailable('daemon_not_running').availability.hint, 'Start it with: coven daemon start');
  assert.equal(M.unavailable('unsupported_api_version').availability.hint, 'Update Coven or Compass.');
  assert.equal(M.unavailable('capability_missing').availability.hint, 'Update Coven.');
  assert.equal(M.unavailable('timeout').availability.hint, null);

  const desktop = M.unavailable('desktop_only');
  assert.equal(desktop.availability.hint, 'Open the Compass desktop app.');
  assert.match(desktop.availability.message, /A browser tab makes no request to a Coven daemon/);
  assertNothingShown(desktop, 'desktop_only');

  const future = M.unavailable('some_new_reason');
  assert.equal(future.availability.reason, 'some_new_reason');
  assert.match(future.availability.message, /^The daemon read is unavailable \(some new reason\)\./);
  assert.equal(M.unavailable('<img src=x>').availability.reason, 'bridge_failed', 'a reason that is not a plain token is not echoed');
});

test('a daemon that changed during the read is reconciling, with nothing from the earlier daemon', () => {
  const p = M.project({schema: M.SNAPSHOT_SCHEMA, observedAt: captured.observedAt, state: 'unavailable', reason: 'daemon_changed',
    detail: null, daemon: null, sessions: null, familiars: null, overview: null});
  assert.equal(p.availability.state, 'reconciling');
  assert.equal(p.availability.reason, 'daemon_changed');
  assert.match(p.availability.message, /Nothing from the earlier daemon is shown/);
  assertNothingShown(p, 'daemon_changed');
});

test('a restart between two reads is said out loud', () => {
  assert.equal(at(captured, 1000, {previousInstance: captured.daemon.instance}).restarted, false);
  assert.equal(at(captured, 1000, {previousInstance: 'ffffffffffffffff'}).restarted, true);
  assert.equal(at(captured, 1000, {previousInstance: null}).restarted, false, 'the first read is not a restart');
  assert.equal(at(changed(s => { s.daemon.instance = null; }), 1000, {previousInstance: 'ffffffffffffffff'}).restarted, false,
    'without an instance nothing is claimed');
});

test('a snapshot of the wrong shape is refused whole', () => {
  const bad = [
    null, undefined, 'ok', [], {},
    changed(s => { s.schema = 'coven-compass.daemon-snapshot/2'; }),
    changed(s => { delete s.observedAt; }),
    changed(s => { s.observedAt = 'yesterday'; }),
    changed(s => { s.state = 'fresh'; }),
    changed(s => { s.reason = 'aged'; }),
    changed(s => { s.daemon = null; }),
    changed(s => { s.daemon.apiVersion = 1; }),
    changed(s => { s.sessions = null; }),
    changed(s => { s.sessions.items = {}; }),
    changed(s => { delete s.sessions.complete; }),
    changed(s => { s.sessions.items[0].id = ''; }),
    changed(s => { delete s.sessions.items[0].projectRoot; }),
    changed(s => { s.sessions.items[0].exitCode = '3'; }),
    changed(s => { s.sessions.items[0].bound = null; }),
    changed(s => { s.sessions.items[0].title = 7; }),
    changed(s => { s.sessions.status = 'unavailable'; s.sessions.reason = 'timeout'; }),
    changed(s => { s.sessions.status = 'unavailable'; s.sessions.reason = null; s.sessions.complete = false; s.sessions.items = []; }),
    changed(s => { s.sessions.reason = 'too_many_sessions'; }),
    changed(s => { s.familiars.items[0].id = null; }),
    changed(s => { s.familiars.items[0].activeSessions = -1; }),
    changed(s => { s.familiars.items[0].activeSessions = 1.5; }),
    changed(s => { s.familiars.status = 'unavailable'; s.familiars.reason = 'not_available'; }),
    changed(s => { s.overview.value = null; }),
    changed(s => { s.overview.value.openSessions = '2'; }),
    changed(s => { s.overview.status = 'unavailable'; s.overview.reason = 'not_available'; }),
    changed(s => { s.overview.status = 'partly'; }),
    {schema: M.SNAPSHOT_SCHEMA, observedAt: captured.observedAt, state: 'unavailable', reason: null, detail: null},
    {schema: M.SNAPSHOT_SCHEMA, observedAt: captured.observedAt, state: 'unavailable', reason: 'Daemon Not Running', detail: null},
  ];
  bad.forEach((snapshot, index) => {
    assert.equal(M.validSnapshot(snapshot), false, `case ${index}`);
    const p = M.project(snapshot, {now: OBSERVED});
    assert.equal(p.availability.state, 'unavailable', `case ${index}`);
    assert.equal(p.availability.reason, 'bridge_failed', `case ${index}`);
    assertNothingShown(p, `case ${index}`);
  });
  assert.equal(M.validSnapshot(changed(s => { s.futureField = {anything: true}; s.sessions.items[0].extra = 1; })), true,
    'unknown extra keys are ignored');
});

test('the mapper only reads the snapshot: it does not change it, and it reads no clock when given one', () => {
  const frozen = clone(captured);
  const deepFreeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); } return value; };
  deepFreeze(frozen);
  const first = at(frozen), second = at(frozen);
  assert.deepEqual(first, second);
  assert.notEqual(first.sessions.items, frozen.sessions.items, 'rows are copied, not shared');
  assert.deepEqual(frozen, captured);
  const source = fs.readFileSync(path.join(__dirname, '..', 'dist', 'coven-projection.js'), 'utf8');
  assert.doesNotMatch(source, /\bfetch\b|XMLHttpRequest|WebSocket|EventSource|document\.|setTimeout|setInterval|localStorage|__TAURI__/);
});

test('ages read plainly', () => {
  assert.deepEqual([0, 999, 1000, 59499, 60000, 3599999, 3600000].map(M.formatAge), ['under 1 s', 'under 1 s', '1 s', '59 s', '1 min', '60 min', '1 h']);
});
