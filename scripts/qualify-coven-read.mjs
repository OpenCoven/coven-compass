#!/usr/bin/env node
// Qualifies the packaged desktop app's read of a Coven daemon (docs/coven-read-qualification.md).
//
//   node scripts/qualify-coven-read.mjs --app "<dir>/Coven Compass.app" [--coven coven] [--scratch DIR] [--out record.json]
//
// It makes a disposable Coven home, starts a daemon there from the installed `coven`, and runs the app's
// self-check (`--coven-snapshot`, which prints the snapshot the window would receive) through each case
// below. It never reads ~/.coven. Every child process gets a short, fixed environment: COVEN_HOME is the
// disposable home and HOME is a private directory beside it, because Coven looks for its engine under HOME,
// not COVEN_HOME. The script never runs `coven --version`, which probes for that engine. No other COVEN_ or COMPASS_ variable is passed on. The script refuses a
// scratch directory with a `.coven` component or inside your own Coven home before it creates anything.
// Each child has a time limit, a daemon it started is stopped and confirmed gone before its home is
// removed, and Ctrl-C runs the same cleanup.
//
// Three cases cannot be produced with a real daemon: another API version, a peer that hangs up, and a peer
// that never answers. For those the script listens on a socket itself. They are marked stand_in in the record.
//
// The session and familiar data is synthetic. The record holds no path: the disposable home is written as
// <COVEN_HOME>. Exit 0 when every case matched, 1 when one did not, 2 for a setup error.
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = 'coven-compass.coven-read-qualification/1';
const SNAPSHOT_SCHEMA = 'coven-compass.daemon-snapshot/1';
// Fields the daemon's routes carry that must never reach the page (chapter 17, section 5).
const DROPPED = ['transcript', 'conversation', 'labels', 'visibility', 'archived', 'workspace', 'description', 'emoji', 'pronouns', 'memory'];

function options(argv) {
  const o = {coven: 'coven', scratch: os.tmpdir(), app: null, out: null};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, '');
    if (!(name in o) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete option ${argv[i]}`);
    o[name] = argv[i + 1];
  }
  if (!o.app) throw new Error('Give the built app with --app "<dir>/Coven Compass.app"');
  return o;
}

const CHILD_TIMEOUT_MS = 30000;

/** Run a child to completion, or kill it after `timeoutMs` and report `timedOut`. */
function run(command, args, env, timeoutMs = CHILD_TIMEOUT_MS) {
  return new Promise(resolve => {
    const child = spawn(command, args, {env, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => { clearTimeout(timer); resolve({exit: null, stdout, stderr: String(error), timedOut}); });
    child.on('close', exit => { clearTimeout(timer); resolve({exit: timedOut ? null : exit, stdout, stderr, timedOut}); });
  });
}

/** The owner's Coven homes this script must never use, resolved where they exist. Lower case: macOS disks ignore case. */
function ownHomes() {
  const homes = [path.join(os.homedir(), '.coven')];
  if (process.env.COVEN_HOME) homes.push(path.resolve(process.env.COVEN_HOME));
  return homes.flatMap(home => { try { return [home, fs.realpathSync(home)]; } catch { return [home]; } })
    .map(home => home.toLowerCase());
}

/** Refuse a scratch directory that is, or is inside, a Coven home: checked before anything is created. */
function checkScratch(scratch) {
  const resolved = fs.realpathSync(scratch);
  for (const candidate of [path.resolve(scratch), resolved]) {
    const lower = candidate.toLowerCase();
    if (candidate.split(path.sep).some(part => part.toLowerCase() === '.coven')) throw new Error('The scratch directory must not be inside a .coven directory.');
    for (const own of ownHomes()) if (lower === own || lower.startsWith(own + path.sep)) throw new Error('The scratch directory must not be your own Coven home.');
  }
  return resolved;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Test setup only: register a synthetic session with the disposable daemon. The app never sends this. */
function post(socketPath, target, body) {
  return new Promise((resolve, reject) => {
    const text = JSON.stringify(body);
    const request = http.request({socketPath, path: target, method: 'POST',
      headers: {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text)}}, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
    request.end(text);
  });
}

const SILENT = Symbol('silent'), HANG_UP = Symbol('hang up');

/** A listener that stands in for a daemon the installed Coven cannot be made to be. */
function standIn(socketPath, answer) {
  const sockets = new Set();
  // allowHalfOpen: Coven's client closes its sending side after the request. Without this, Node would
  // close the connection in reply and a listener that is meant to stay silent would hang up instead.
  const server = net.createServer({allowHalfOpen: true}, socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.once('data', () => {
      if (answer === SILENT) return;
      if (answer === HANG_UP) { socket.end(); return; }
      const body = JSON.stringify(answer);
      socket.end(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(socketPath, () => {
      fs.chmodSync(socketPath, 0o600);
      resolve(() => new Promise(done => { for (const socket of sockets) socket.destroy(); server.close(() => done()); }));
    });
  });
}

async function main() {
  const o = options(process.argv.slice(2));
  const binary = o.app.endsWith('.app') ? path.join(o.app, 'Contents', 'MacOS', 'coven-compass') : o.app;
  if (!fs.existsSync(binary)) throw new Error(`No app binary at ${binary}`);
  const scratch = fs.mkdtempSync(path.join(checkScratch(o.scratch), 'ccq-'));
  const home = path.join(scratch, 'h');
  // A private HOME for every child: Coven resolves its engine under HOME, not COVEN_HOME.
  const userHome = path.join(scratch, 'u');
  fs.mkdirSync(userHome, {mode: 0o700});
  const KEEP = ['PATH', 'TMPDIR', 'USER', 'LOGNAME', 'LANG'];
  const env = home_ => {
    const e = {HOME: userHome, COVEN_HOME: home_};
    for (const name of KEEP) if (process.env[name] !== undefined) e[name] = process.env[name];
    return e;
  };
  const socket = path.join(home, 'coven.sock');
  const redact = text => text.split(scratch).join('<SCRATCH>');

  const cases = [];
  const raw = [];
  async function check(id, description, expected, {homePath = home, standIn: isStandIn = false} = {}) {
    const result = await run(binary, ['--coven-snapshot'], env(homePath));
    raw.push(result.stdout);
    const timedOut = result.timedOut;
    let snapshot = null;
    try { snapshot = JSON.parse(result.stdout); } catch { /* reported below */ }
    const observed = {exit: result.exit, schema: snapshot && snapshot.schema, state: snapshot && snapshot.state, reason: snapshot && snapshot.reason};
    if (snapshot && snapshot.state === 'ok') {
      Object.assign(observed, {apiVersion: snapshot.daemon.apiVersion, covenVersion: snapshot.daemon.covenVersion, instance: snapshot.daemon.instance,
        sessions: {status: snapshot.sessions.status, complete: snapshot.sessions.complete, count: snapshot.sessions.items.length,
          statuses: snapshot.sessions.items.map(item => item.status).sort()},
        familiars: {status: snapshot.familiars.status, count: snapshot.familiars.items.length},
        overview: snapshot.overview.value});
    } else if (snapshot) {
      observed.detail = snapshot.detail === null ? null : redact(String(snapshot.detail));
      observed.carriesRows = ['daemon', 'sessions', 'familiars', 'overview'].some(key => snapshot[key] !== null);
    }
    const mismatches = [];
    for (const [key, value] of Object.entries(expected)) {
      const actual = key.split('.').reduce((node, part) => (node === null || node === undefined ? undefined : node[part]), observed);
      if (JSON.stringify(actual) !== JSON.stringify(value)) mismatches.push(`${key}: expected ${JSON.stringify(value)}, observed ${JSON.stringify(actual)}`);
    }
    if (timedOut) mismatches.push(`the self-check did not finish within ${CHILD_TIMEOUT_MS / 1000} s and was killed`);
    if (observed.schema !== SNAPSHOT_SCHEMA) mismatches.push(`schema: observed ${JSON.stringify(observed.schema)}`);
    if (observed.state === 'unavailable' && observed.carriesRows) mismatches.push('an unavailable snapshot carried rows');
    cases.push({id, description, stand_in: isStandIn, expected, observed, pass: mismatches.length === 0, mismatches});
    console.log(`${mismatches.length ? 'FAIL' : 'PASS'} ${id}: ${observed.state}${observed.reason ? ' (' + observed.reason + ')' : ''}, exit ${observed.exit}`);
    for (const line of mismatches) console.log('     ' + line);
    return {snapshot, observed};
  }
  const coven = args => run(o.coven, args, env(home));
  async function daemonUp() {
    const started = await coven(['daemon', 'start']);
    if (started.exit !== 0) throw new Error('coven daemon start failed: ' + redact(started.stderr || started.stdout).slice(0, 300));
    for (let n = 0; n < 40 && !fs.existsSync(socket); n++) await wait(250);
    if (!fs.existsSync(socket)) throw new Error('coven daemon start returned, but no socket appeared within 10 s.');
  }
  /** Stop the disposable daemon and confirm its socket is gone. Throws if either fails. */
  async function daemonDown() {
    const stopped = await coven(['daemon', 'stop']);
    if (stopped.exit !== 0) throw new Error('coven daemon stop failed: ' + redact(stopped.stderr || stopped.stdout).slice(0, 300));
    for (let n = 0; n < 40 && fs.existsSync(socket); n++) await wait(250);
    if (fs.existsSync(socket)) throw new Error('coven daemon stop returned, but the socket was still there after 10 s.');
  }

  let daemonRunning = false;
  let cleaned = false;
  // Never remove the home of a daemon that may still be running: keep it and say where it is instead.
  async function cleanup() {
    if (cleaned) return;
    cleaned = true;
    if (daemonRunning) {
      try { await daemonDown(); daemonRunning = false; } catch (error) {
        console.error(`The disposable daemon may still be running (${error.message}). Its home is kept at ${scratch}: stop it with COVEN_HOME set to ${home}, then remove the directory.`);
        return;
      }
    }
    fs.rmSync(scratch, {recursive: true, force: true});
  }
  const interrupted = signal => { cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143)); };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  try {
    // No `coven --version`: it probes for an engine outside the disposable home. The record takes the
    // version the disposable daemon reports instead (case `empty`).

    await check('no-home', 'The Coven home does not exist.', {exit: 3, state: 'unavailable', reason: 'daemon_not_running'});

    fs.mkdirSync(home, {mode: 0o700});
    fs.writeFileSync(path.join(home, 'familiars.toml'),
      '[[familiar]]\nid = "ember"\ndisplay_name = "Ember"\nrole = "Implementation"\ndescription = "Synthetic familiar for the Compass read qualification."\n\n[[familiar]]\nid = "wren"\n',
      {mode: 0o600});
    await check('no-daemon', 'The home exists and no daemon has been started.', {exit: 3, state: 'unavailable', reason: 'daemon_not_running'});

    await daemonUp();
    daemonRunning = true;
    const empty = await check('empty', 'A running daemon with no sessions. Zero is a count here, not a missing value.',
      {exit: 0, state: 'ok', reason: null, apiVersion: 'coven.daemon.v1', 'sessions.status': 'ok', 'sessions.complete': true, 'sessions.count': 0,
        'familiars.count': 2, 'overview.openSessions': 0});
    const version = empty.observed.covenVersion ? `coven ${empty.observed.covenVersion} (reported by the daemon)` : null;

    // Test setup against the disposable daemon. Compass never sends these.
    const seeded = [
      await post(socket, '/api/v1/sessions/external', {id: 'qual-a1', projectRoot: '/qual/checkout-a', harness: 'coven-code', title: 'Synthetic session A1'}),
      await post(socket, '/api/v1/sessions/external', {id: 'qual-a2', projectRoot: '/qual/checkout-a', harness: 'codex', title: 'Synthetic session A2'}),
      await post(socket, '/api/v1/sessions/external', {id: 'qual-b1', projectRoot: '/qual/checkout-b', harness: 'coven-code'}),
      await post(socket, '/api/v1/sessions/qual-a2/complete', {exitCode: 3}),
    ];
    if (seeded.some(status => status < 200 || status > 299)) throw new Error('Seeding the disposable daemon failed: HTTP ' + seeded.join(', '));

    const normal = await check('normal-read', 'Three synthetic sessions in two checkouts and two familiars.',
      {exit: 0, state: 'ok', reason: null, 'sessions.complete': true, 'sessions.count': 3, 'sessions.statuses': ['failed', 'running', 'running'],
        'familiars.status': 'ok', 'familiars.count': 2, 'overview.openSessions': 2, 'overview.totalFamiliars': 2});

    const homeMode = fs.statSync(home).mode & 0o777;
    fs.chmodSync(home, 0o755);
    await check('home-open-to-others', 'The Coven home is readable by other users (mode 755). Coven’s client refuses it without contacting the daemon.',
      {exit: 3, state: 'unavailable', reason: 'endpoint_refused'});
    fs.chmodSync(home, homeMode);

    const socketMode = fs.statSync(socket).mode & 0o777;
    fs.chmodSync(socket, 0o666);
    await check('socket-open-to-others', 'The socket is writable by other users (mode 666). Coven’s client refuses it.',
      {exit: 3, state: 'unavailable', reason: 'endpoint_refused'});
    fs.chmodSync(socket, socketMode);
    await check('modes-restored', 'With the modes restored the same daemon reads again.', {exit: 0, state: 'ok', instance: normal.observed.instance});

    await daemonDown();
    daemonRunning = false;
    await check('stopped', 'The daemon was stopped with `coven daemon stop`.', {exit: 3, state: 'unavailable', reason: 'daemon_not_running'});

    await daemonUp();
    daemonRunning = true;
    const restarted = await check('restarted', 'The daemon was started again. It is a new instance, read from the start.', {exit: 0, state: 'ok', reason: null});
    const changed = restarted.observed.instance && restarted.observed.instance !== normal.observed.instance;
    cases.push({id: 'restart-changes-instance', description: 'The instance marker differs from the one before the restart.', stand_in: false,
      expected: {changed: true}, observed: {changed: Boolean(changed)}, pass: Boolean(changed), mismatches: changed ? [] : ['the instance marker did not change']});
    console.log(`${changed ? 'PASS' : 'FAIL'} restart-changes-instance`);

    await daemonDown();
    daemonRunning = false;

    // Stand-ins: a second private home whose socket this script answers.
    const other = path.join(scratch, 's');
    fs.mkdirSync(other, {mode: 0o700});
    const otherSocket = path.join(other, 'coven.sock');
    let close = await standIn(otherSocket, {ok: true, apiVersion: 'coven.daemon.v2', covenVersion: '0.0.0-stand-in',
      capabilities: {sessions: true, structuredErrors: true}});
    await check('wrong-api-version', 'Health answers with apiVersion coven.daemon.v2.', {exit: 3, state: 'unavailable', reason: 'unsupported_api_version'},
      {homePath: other, standIn: true});
    await close();
    fs.rmSync(otherSocket, {force: true});
    close = await standIn(otherSocket, HANG_UP);
    await check('hangs-up', 'Something accepts the request and closes the connection without answering.', {exit: 3, state: 'unavailable', reason: 'invalid_response'},
      {homePath: other, standIn: true});
    await close();
    fs.rmSync(otherSocket, {force: true});
    close = await standIn(otherSocket, SILENT);
    await check('silent-daemon', 'Something accepts the request and never answers.', {exit: 3, state: 'unavailable', reason: 'timeout'},
      {homePath: other, standIn: true});
    await close();

    // Nothing printed may carry a path on this machine or a field the reader is meant to drop.
    const everything = raw.join('\n');
    const leaks = [];
    if (everything.includes(scratch) || everything.includes(os.homedir())) leaks.push('a path on this machine');
    for (const word of DROPPED) if (new RegExp(`"[^"]*${word}[^"]*"\\s*:`, 'i').test(everything)) leaks.push(`a key containing "${word}"`);
    cases.push({id: 'least-data', description: 'No snapshot carried a local path or a field the reader drops.', stand_in: false,
      expected: {leaks: []}, observed: {leaks}, pass: leaks.length === 0, mismatches: leaks});
    console.log(`${leaks.length ? 'FAIL' : 'PASS'} least-data`);

    const git = async args => (await run('git', ['-C', ROOT, ...args], process.env)).stdout.trim();
    const record = {
      schema: SCHEMA,
      recorded_at: new Date().toISOString(),
      evidence_level: 'packaged: the built app binary’s self-check against a real daemon on a disposable Coven home. Cases marked stand_in used a listener in this script, not a daemon.',
      revision: await git(['rev-parse', 'HEAD']),
      worktree_dirty: (await git(['status', '--porcelain'])) !== '',
      // What the app is built from. Build it from this checkout for the record to describe it.
      source_trees: {dist: await git(['rev-parse', 'HEAD:dist']), 'src-tauri': await git(['rev-parse', 'HEAD:src-tauri'])},
      app: {binary_sha256: crypto.createHash('sha256').update(fs.readFileSync(binary)).digest('hex'), self_check: '--coven-snapshot'},
      coven: version,
      platform: `${os.type()} ${os.release()} ${os.arch()}`,
      coven_home: '<COVEN_HOME> (disposable, created and removed by the script)',
      cases,
      passed: cases.filter(item => item.pass).length,
      failed: cases.filter(item => !item.pass).length,
    };
    if (o.out) fs.writeFileSync(o.out, JSON.stringify(record, null, 2) + '\n');
    console.log(`${record.failed ? 'FAILED' : 'PASSED'}: ${record.passed} of ${cases.length} cases.${o.out ? ' Record: ' + o.out : ''}`);
    return record.failed ? 1 : 0;
  } finally {
    await cleanup();
    process.removeListener('SIGINT', interrupted);
    process.removeListener('SIGTERM', interrupted);
  }
}

main().then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 2; });
