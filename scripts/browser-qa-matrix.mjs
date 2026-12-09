#!/usr/bin/env node
// One command for every browser QA script (scripts/*-qa.mjs) in every engine and mode it supports.
//
// The repository has no npm dependencies, so Playwright lives outside it. Install the pinned version once:
//   mkdir -p /tmp/compass-qa && cd /tmp/compass-qa && npm init -y && npm i --save-exact playwright@1.64.1
//   npx playwright install chromium webkit
// Serve dist/ and run the matrix from the checkout:
//   python3 -m http.server 18575 --bind 127.0.0.1 --directory dist
//   node scripts/browser-qa-matrix.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:18575/ --out /tmp/compass-qa-run
//
// The runner copies the scripts beside that installation (they import 'playwright' by name), runs each job in
// sequence, and writes <out>/browser-qa-evidence.json with the Git revision, browser versions, and every job's
// command, exit code and pass/fail counts. Logs go to <out>/logs and screenshots to <out>/shots; keep both
// outside the repository.
// The evidence records complete: true only for every job in both engines from a clean checkout whose served files
// match it. It exits 1 if any job fails or the served files are unverified, and 2 for setup errors.
//
// Options (environment variables in brackets):
//   --playwright DIR            external Playwright install [COMPASS_QA_PLAYWRIGHT]
//   --url URL                   served dist/ [COMPASS_QA_URL]
//   --out DIR                   evidence, logs and screenshots [COMPASS_QA_OUT]
//   --engine chromium|webkit    run one engine; repeat for both (default: both)
//   --only NAME[,NAME]          run only jobs whose script or id starts with NAME; the evidence records complete: false
//   --no-chromium-sandbox       launch Chromium with chromiumSandbox: false [COMPASS_QA_CHROMIUM_SANDBOX=0]
//   --chromium-executable PATH  [COMPASS_QA_CHROMIUM_EXECUTABLE]
//   --webkit-executable PATH    [COMPASS_QA_WEBKIT_EXECUTABLE]
//   --timeout-minutes N         per job (default 20) [COMPASS_QA_TIMEOUT_MINUTES]
// Launch options reach the unmodified scripts through a node --import preload, so no script is edited to run here.
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const PLAYWRIGHT_VERSION = '1.64.1';
export const ENGINES = ['chromium', 'webkit'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APPROVAL = 'tests/recordings/approval-replay.jsonl';
const HISTORY = 'tests/recordings/mission-history.jsonl';

// Every scripts/*-qa.mjs, with the engines it imports and the modes its header or docs/mission-journey.md name.
// tests/browser-qa-matrix.test.cjs fails when a script is missing here or the engines drift from its imports.
export const SCRIPTS = {
  'approval-replay-qa.mjs': {engines: ['chromium'], parser: 'node-test', jobs: c => [[c.url, c.file(APPROVAL)]]},
  'atlas-discovery-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'decision-history-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'disclosure-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'browser-qa.mjs': {engines: ENGINES, parser: 'browser-qa',
    jobs: (c, e) => [[c.url, c.shots(), c.result('report.json'), c.revision, ...(e === 'webkit' ? ['--webkit'] : [])]]},
  'coven-read-qa.mjs': {engines: ENGINES, parser: 'node-test',
    jobs: (c, e) => [[c.url, e, c.file('tests/coven-read/daemon-snapshot.json'), c.shots()]]},
  'coven-replay-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e]]},
  'duo-companion-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'filtered-review-qa.mjs': {engines: ['chromium'], parser: 'node-test', jobs: c => [[c.url]]},
  'inbox-event-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'kit-rails-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'kit-request-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'mission-table-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'mission-history-qa.mjs': {engines: ENGINES, parser: 'progress',
    modes: ['desktop', 'keyboard', 'touch', 'landscape'], jobs: (c, e, m) => [[c.url, e, m, c.file(HISTORY), c.shots()]]},
  'brief-evidence-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e]]},
  'left-rail-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'mission-journey-qa.mjs': {engines: ENGINES, parser: 'progress', env: c => ({COMPASS_JOURNEY_SHOTS: c.shots()}), jobs: (c, e) => [[c.url, e]]},
  'mission-request-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, c.file(APPROVAL), e, c.shots()]]},
  'plan-qa.mjs': {engines: ['chromium'], parser: 'node-test', jobs: c => [[c.url]]},
  'priority-approval-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'psyche-rail-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'project-capture-qa.mjs': {engines: ENGINES, parser: 'progress', modes: ['1440x900', '390x844', '740x360'],
    jobs: (c, e, mode) => [[c.url, e, mode, c.file('scripts/project-observation/journey.mjs')]]},
  'project-drawer-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'project-preview-qa.mjs': {engines: ['chromium'], parser: 'node-test', jobs: c => [[c.url]]},
  'project-request-review-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'project-health-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'project-selection-qa.mjs': {engines: ENGINES, parser: 'selection', modes: ['pointer', 'controls'], jobs: (c, e, m) => [[c.url, e, m]]},
  'request-dialogs-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'overlay-islands-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'projection-page-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'mission-editor-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'mission-header-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'accessibility-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
  'reader-views-qa.mjs': {engines: ENGINES, parser: 'node-test', modes: ['desktop', 'portrait', 'landscape'],
    jobs: (c, e, mode) => [[c.url, e, mode, c.shots(), c.result('timings.json'), c.revision]]},
  'replay-bookmark-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, c.file(APPROVAL), e, c.shots()]]},
  'review-queue-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'seal-legend-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'team-templates-qa.mjs': {engines: ENGINES, parser: 'progress', jobs: (c, e) => [[c.url, e]]},
  'trace-panel-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e]]},
  'workspace-header-qa.mjs': {engines: ENGINES, parser: 'node-test', jobs: (c, e) => [[c.url, e, c.shots()]]},
};
// Modes that describe a revision before a fix. They assert the old behavior, so they don't run against a candidate.
export const EXCLUDED = [
  {script: 'mission-request-qa.mjs', mode: '--baseline', reason: 'asserts the pre-fix behavior; run it only against the baseline revision'},
  {script: 'replay-bookmark-qa.mjs', mode: '--baseline', reason: 'asserts the pre-fix behavior; run it only against the baseline revision'},
];

// The full browser walkthrough already runs the scenarios in these focused modes.
export const SUBSETS = [
  {script: 'browser-qa.mjs', mode: '--keyboard-only', reason: 'runs compactMissionLabel() and keyboardJourney(), both part of the full run'},
  {script: 'browser-qa.mjs', mode: '--brief-only', reason: 'runs briefEditor(), part of the full run'},
  {script: 'browser-qa.mjs', mode: '--projection-only', reason: 'runs projectionScenarios(), which the full run calls for every viewport'},
];

// Expand the matrix into jobs. c supplies url, revision, file(repoPath), shots(), result(name).
export function buildJobs(context, {engines = ENGINES, only = []} = {}) {
  const jobs = [];
  for (const [script, spec] of Object.entries(SCRIPTS)) {
    for (const engine of spec.engines.filter(e => engines.includes(e))) {
      for (const mode of spec.modes || [null]) {
        const id = [script.replace(/\.mjs$/, ''), engine, mode].filter(Boolean).join('-');
        if (only.length && !only.some(name => id.startsWith(name) || script.startsWith(name))) continue;
        const c = {...context, shots: () => context.shots(id), result: name => context.result(id, name)};
        for (const args of spec.jobs(c, engine, mode)) jobs.push({id, script, engine, mode, args, parser: spec.parser, env: spec.env ? spec.env(c) : {}});
      }
    }
  }
  return jobs;
}

// Pass/fail counts from a job's output. Units say what was counted; a script that only prints progress
// lines counts as one script, and its progress lines are recorded separately.
export function parseCounts(parser, output, exitCode) {
  const lines = output.split('\n').filter(line => line.trim() && !/\bpid=\d+\]/.test(line));
  const scriptOutcome = {unit: 'script', pass: exitCode === 0 ? 1 : 0, fail: exitCode === 0 ? 0 : 1};
  if (parser === 'node-test') {
    const pick = key => { const m = output.match(new RegExp(`^(?:ℹ|#) ${key} (\\d+)$`, 'm')); return m ? Number(m[1]) : null; };
    const pass = pick('pass'), fail = pick('fail');
    if (pass === null || fail === null) return {...scriptOutcome, note: 'no node:test summary'};
    return {unit: 'test', pass, fail, cancelled: pick('cancelled') ?? 0};
  }
  if (parser === 'browser-qa') {
    const summary = lines.map(line => { try { return JSON.parse(line); } catch { return null; } })
      .filter(value => value && typeof value.checks === 'number').pop();
    if (!summary) return {...scriptOutcome, note: 'no browser-qa summary'};
    return {unit: 'check', pass: summary.passed, fail: summary.failed};
  }
  if (parser === 'selection') {
    const start = output.search(/^\{/m);
    try {
      const results = JSON.parse(output.slice(start)).results;
      const pass = results.filter(result => result.passed).length;
      return {unit: 'trial', pass, fail: results.length - pass};
    } catch { return {...scriptOutcome, note: 'no selection report'}; }
  }
  return {...scriptOutcome, progress_lines: lines.filter(line => !/^\s/.test(line) && !/Error|at |node:internal/.test(line)).length};
}

// A job passes only if it exits 0, was not killed, and reports no failures.
export const jobPassed = job => job.exit_code === 0 && !job.timed_out && job.counts.fail === 0;

// Evidence describes a revision only when the served files matched it and the scripts and fixtures came from it
// unchanged. A filtered or single-engine run is partial.
export function completeness({served, dirty, only, engines}) {
  const reasons = [];
  if (served.status !== 'pass') reasons.push(`served-file check ${served.status}`);
  if (dirty) reasons.push('uncommitted changes in the checkout');
  if (only.length) reasons.push('--only filter');
  if (!ENGINES.every(engine => engines.includes(engine))) reasons.push('not every engine');
  return {complete: reasons.length === 0, reasons};
}

export function checkPlaywright(directory) {
  const manifest = path.join(directory, 'node_modules', 'playwright', 'package.json');
  if (!fs.existsSync(manifest)) return {ok: false, message: `No Playwright install in ${directory}. Install it with: cd ${directory} && npm i --save-exact playwright@${PLAYWRIGHT_VERSION} && npx playwright install chromium webkit`};
  const version = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
  if (version !== PLAYWRIGHT_VERSION) return {ok: false, version, message: `Playwright in ${directory} is ${version}; Compass browser QA is pinned to ${PLAYWRIGHT_VERSION}. Install it with: cd ${directory} && npm i --save-exact playwright@${PLAYWRIGHT_VERSION} && npx playwright install chromium webkit`};
  return {ok: true, version};
}

export function parseArgs(argv, env = process.env) {
  const options = {playwright: env.COMPASS_QA_PLAYWRIGHT, url: env.COMPASS_QA_URL, out: env.COMPASS_QA_OUT, engines: [], only: [],
    chromiumSandbox: env.COMPASS_QA_CHROMIUM_SANDBOX !== '0', chromiumExecutable: env.COMPASS_QA_CHROMIUM_EXECUTABLE,
    webkitExecutable: env.COMPASS_QA_WEBKIT_EXECUTABLE, timeoutMinutes: Number(env.COMPASS_QA_TIMEOUT_MINUTES || 20)};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], value = () => { if (i + 1 >= argv.length) throw new Error(`${flag} needs a value`); return argv[++i]; };
    if (flag === '--playwright') options.playwright = value();
    else if (flag === '--url') options.url = value();
    else if (flag === '--out') options.out = value();
    else if (flag === '--engine') { const engine = value(); if (!ENGINES.includes(engine)) throw new Error(`Unknown engine ${engine}`); options.engines.push(engine); }
    else if (flag === '--only') {
      const filters = value().split(',').map(name => name.trim());
      if (filters.includes('')) throw new Error('--only requires a nonempty job filter');
      options.only.push(...filters);
    }
    else if (flag === '--no-chromium-sandbox') options.chromiumSandbox = false;
    else if (flag === '--chromium-executable') options.chromiumExecutable = value();
    else if (flag === '--webkit-executable') options.webkitExecutable = value();
    else if (flag === '--timeout-minutes') options.timeoutMinutes = Number(value());
    else if (flag === '--help' || flag === '-h') options.help = true;
    else throw new Error(`Unknown argument ${flag}`);
  }
  if (!options.engines.length) options.engines = [...ENGINES];
  if (!options.help) for (const key of ['playwright', 'url', 'out']) if (!options[key]) throw new Error(`Missing --${key}`);
  if (!(options.timeoutMinutes > 0)) throw new Error('--timeout-minutes must be positive');
  return options;
}

export function launchOptions(options) {
  const launch = {};
  if (!options.chromiumSandbox || options.chromiumExecutable) launch.chromium = {
    ...(options.chromiumSandbox ? {} : {chromiumSandbox: false}), ...(options.chromiumExecutable ? {executablePath: options.chromiumExecutable} : {})};
  if (options.webkitExecutable) launch.webkit = {executablePath: options.webkitExecutable};
  return launch;
}

// Preload for each job: merge launch options into the engines the unmodified script imports.
const PRELOAD = `import playwright from 'playwright';
const options = JSON.parse(process.env.COMPASS_QA_LAUNCH || '{}');
for (const [name, extra] of Object.entries(options)) {
  const type = playwright[name], launch = type.launch.bind(type);
  type.launch = (given = {}) => launch({...extra, ...given});
}
`;

const git = (...args) => spawnSync('git', args, {cwd: ROOT, encoding: 'utf8'}).stdout.trim();

function runJob(job, {runDir, logDir, launchEnv, timeoutMs}) {
  return new Promise(resolve => {
    const log = path.join(logDir, job.id + '.log');
    const argv = ['--import', pathToFileURL(path.join(runDir, 'compass-qa-launch.mjs')).href, path.join(runDir, job.script), ...job.args];
    const started = Date.now();
    const child = spawn(process.execPath, argv, {cwd: runDir, env: {...process.env, ...job.env, COMPASS_QA_LAUNCH: launchEnv}});
    let output = '', timedOut = false;
    const sink = fs.createWriteStream(log);
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; sink.write(chunk); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 10000).unref(); }, timeoutMs);
    child.on('close', (code, signal) => {
      clearTimeout(timer); sink.end();
      const exitCode = code ?? 1;
      resolve({id: job.id, script: job.script, engine: job.engine, mode: job.mode,
        command: ['node', 'scripts/' + job.script, ...job.args.map(arg => arg.startsWith(ROOT + path.sep) ? path.relative(ROOT, arg) : arg)],
        exit_code: exitCode, signal, timed_out: timedOut, duration_ms: Date.now() - started,
        counts: parseCounts(job.parser, output, timedOut ? 1 : exitCode), log: path.relative(path.dirname(logDir), log)});
    });
  });
}

async function browserVersions(requirePlaywright, launch, engines) {
  const playwright = requirePlaywright('playwright'), versions = {};
  for (const engine of engines) {
    const browser = await playwright[engine].launch(launch[engine] || {});
    versions[engine] = browser.version();
    await browser.close();
  }
  return versions;
}

async function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); }
  catch (error) { console.error(error.message + '\nRun node scripts/browser-qa-matrix.mjs --help for usage.'); process.exit(2); }
  if (options.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].replace(/^#!.*\n/, '').replace(/^\/\/ ?/gm, '')); return; }

  const playwrightDir = path.resolve(options.playwright), out = path.resolve(options.out);
  const revision = git('rev-parse', 'HEAD');
  const logDir = path.join(out, 'logs'), shotDir = path.join(out, 'shots');
  const jobs = buildJobs({url: options.url, revision, file: name => path.join(ROOT, name),
    shots: id => path.join(shotDir, id), result: (id, name) => path.join(out, 'results', id + '-' + name)}, options);
  const missing = options.only.filter(name => !jobs.some(job => job.id.startsWith(name) || job.script.startsWith(name)));
  if (missing.length) {
    console.error('No job matches these filters for the selected engines: ' + missing.join(', '));
    process.exit(2);
  }
  const dirty = git('status', '--porcelain').length > 0;
  const distDirty = git('status', '--porcelain', '--', 'dist').length > 0;
  const installed = checkPlaywright(playwrightDir);
  if (!installed.ok) { console.error(installed.message); process.exit(2); }
  try {
    const response = await fetch(options.url);
    if (!response.ok) throw new Error('HTTP ' + response.status);
  } catch (error) { console.error(`Cannot load ${options.url} (${error.message}). Serve dist/ first, for example: python3 -m http.server 18575 --bind 127.0.0.1 --directory dist`); process.exit(2); }

  const launch = launchOptions(options), requirePlaywright = createRequire(path.join(playwrightDir, 'package.json'));
  let browsers;
  try { browsers = await browserVersions(requirePlaywright, launch, options.engines); }
  catch (error) { console.error(`A browser did not launch: ${error.message.split('\n')[0]}\nInstall the pinned browsers with: cd ${playwrightDir} && npx playwright install chromium webkit\nInside a restricted sandbox, --no-chromium-sandbox may be needed.`); process.exit(2); }

  fs.mkdirSync(logDir, {recursive: true});
  for (const job of jobs) fs.mkdirSync(path.join(shotDir, job.id), {recursive: true});
  const runDir = fs.mkdtempSync(path.join(playwrightDir, '.compass-qa-run-'));
  fs.mkdirSync(path.join(out, 'results'), {recursive: true});
  fs.writeFileSync(path.join(runDir, 'compass-qa-launch.mjs'), PRELOAD);
  for (const script of new Set(jobs.map(job => job.script))) fs.copyFileSync(path.join(ROOT, 'scripts', script), path.join(runDir, script));

  const served = distDirty ? {status: 'skipped', reason: 'uncommitted changes under dist/; served files cannot match a revision'}
    : (() => { const r = spawnSync(process.execPath, ['scripts/verify-served.mjs', options.url, revision], {cwd: ROOT, encoding: 'utf8'});
      return {status: r.status === 0 ? 'pass' : 'fail', exit_code: r.status, command: ['node', 'scripts/verify-served.mjs', options.url, revision]}; })();
  if (served.status !== 'skipped') console.log(`${served.status.toUpperCase()} verify-served (served dist/ against ${revision.slice(0, 7)})`);

  const results = [], started = Date.now(), launchEnv = JSON.stringify(launch);
  try {
    for (const job of jobs) {
      const result = await runJob(job, {runDir, logDir, launchEnv, timeoutMs: options.timeoutMinutes * 60000});
      results.push(result);
      const {pass, fail, unit} = result.counts;
      console.log(`${jobPassed(result) ? 'PASS' : 'FAIL'} ${result.id} exit=${result.exit_code}${result.timed_out ? ' (timed out)' : ''} ${pass} pass / ${fail} fail (${unit}) ${Math.round(result.duration_ms / 1000)}s`);
    }
  } finally { fs.rmSync(runDir, {recursive: true, force: true}); }

  const failed = results.filter(result => !jobPassed(result));
  const {complete, reasons: incomplete} = completeness({served, dirty, only: options.only, engines: options.engines});
  const evidence = {
    schema: 'compass-browser-qa/1', generated_utc: new Date().toISOString(), revision, worktree_dirty: dirty,
    served_url: options.url, served_check: served, node: process.version, platform: `${os.platform()} ${os.release()} ${os.arch()}`,
    playwright: {version: installed.version, directory: playwrightDir}, browsers, launch_options: launch,
    filters: {engines: options.engines, only: options.only}, complete, incomplete_reasons: incomplete, excluded: EXCLUDED, subsets: SUBSETS,
    summary: {jobs: results.length, passed: results.length - failed.length, failed: failed.length, duration_ms: Date.now() - started},
    jobs: results,
  };
  fs.writeFileSync(path.join(out, 'browser-qa-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
  const passed = failed.length === 0 && served.status === 'pass';
  console.log(`${passed ? 'PASSED' : 'FAILED'}: ${evidence.summary.passed} of ${results.length} jobs passed${complete ? '' : ` (not complete: ${incomplete.join(', ')})`}. Evidence: ${path.join(out, 'browser-qa-evidence.json')}`);
  if (served.status === 'fail') console.log('The served files differ from the checkout; see served_check in the evidence.');
  if (served.status === 'skipped') console.log('Served-file verification was skipped: ' + served.reason);
  process.exitCode = passed ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
