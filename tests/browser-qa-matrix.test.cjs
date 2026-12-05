'use strict';
// The browser QA runner's matrix, counts and setup checks. The runner itself needs a browser and is run by hand.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname, '..');
const load = () => import(pathToFileURL(path.join(root, 'scripts/browser-qa-matrix.mjs')).href);
const qaScripts = () => fs.readdirSync(path.join(root, 'scripts')).filter(name => name.endsWith('-qa.mjs')).sort();
const context = {url: 'http://127.0.0.1:1/', revision: 'abc', file: p => '/repo/' + p, shots: id => '/out/shots/' + id, result: (id, name) => '/out/results/' + id + '-' + name};

test('every QA script is in the matrix with the engines it imports', async () => {
  const {SCRIPTS, ENGINES} = await load();
  assert.deepEqual(Object.keys(SCRIPTS).sort(), qaScripts(), 'add new scripts/*-qa.mjs files to SCRIPTS in browser-qa-matrix.mjs');
  for (const script of qaScripts()) {
    const source = fs.readFileSync(path.join(root, 'scripts', script), 'utf8');
    const imported = source.match(/import\s*\{([^}]*)\}\s*from\s*'playwright'/)[1].split(',').map(name => name.trim());
    assert.deepEqual([...SCRIPTS[script].engines].sort(), ENGINES.filter(engine => imported.includes(engine)).sort(), script);
  }
});

test('modes follow each script header', async () => {
  const {SCRIPTS} = await load();
  const header = script => fs.readFileSync(path.join(root, 'scripts', script), 'utf8').split('\n')[0];
  assert.match(header('mission-history-qa.mjs'), new RegExp(SCRIPTS['mission-history-qa.mjs'].modes.join('\\|')));
  assert.match(header('project-selection-qa.mjs'), new RegExp(SCRIPTS['project-selection-qa.mjs'].modes.join('\\|')));
});

test('every QA script flag runs in the matrix or has a documented disposition', async () => {
  const {buildJobs, EXCLUDED, SUBSETS = []} = await load();
  const jobs = buildJobs(context);
  const scheduled = new Set(jobs.flatMap(job => job.args.filter(arg => arg.startsWith('--')).map(flag => job.script + ' ' + flag)));
  const documented = new Map();
  for (const {script, mode, reason} of [...EXCLUDED, ...SUBSETS]) {
    const key = script + ' ' + mode;
    assert.ok(!scheduled.has(key) && !documented.has(key), key + ' has more than one disposition');
    assert.ok(reason.trim(), key + ' needs a reason');
    documented.set(key, reason);
  }
  const recognized = new Set();
  for (const script of qaScripts()) {
    const source = fs.readFileSync(path.join(root, 'scripts', script), 'utf8');
    // QA scripts read named flags with argv.includes or compare a positional mode from argv.
    const flags = /(?:process\.argv\.includes\(\s*|\bmode\s*===\s*)(['"])(--[a-z][a-z-]*)\1/g;
    for (const [, , flag] of source.matchAll(flags)) {
      const key = script + ' ' + flag;
      assert.ok(scheduled.has(key) || documented.has(key), key + ' has no matrix disposition');
      recognized.add(key);
    }
  }
  for (const key of documented.keys()) assert.ok(recognized.has(key), key + ' no longer appears in the script');
});

test('the pinned Playwright version matches the install instructions', async () => {
  const {PLAYWRIGHT_VERSION} = await load();
  assert.match(fs.readFileSync(path.join(root, 'scripts/browser-qa.mjs'), 'utf8'), new RegExp('playwright@' + PLAYWRIGHT_VERSION.replace(/\./g, '\\.') + '\\b'));
  assert.match(fs.readFileSync(path.join(root, 'docs/mission-journey.md'), 'utf8'), new RegExp('Playwright ' + PLAYWRIGHT_VERSION.replace(/\./g, '\\.') + '\\b'));
});

test('jobs cover both engines, pass fixtures, and never run a baseline mode', async () => {
  const {buildJobs, EXCLUDED} = await load();
  const jobs = buildJobs(context);
  assert.equal(new Set(jobs.map(job => job.id)).size, jobs.length, 'job ids are unique');
  const browserQa = jobs.filter(job => job.script === 'browser-qa.mjs');
  assert.deepEqual(browserQa.map(job => job.args.includes('--webkit')), [false, true]);
  assert.deepEqual(jobs.find(job => job.id === 'approval-replay-qa-chromium').args, ['http://127.0.0.1:1/', '/repo/tests/recordings/approval-replay.jsonl']);
  assert.deepEqual(jobs.filter(job => job.script === 'mission-history-qa.mjs').map(job => job.id), [
    'mission-history-qa-chromium-desktop', 'mission-history-qa-chromium-keyboard', 'mission-history-qa-chromium-touch', 'mission-history-qa-chromium-landscape',
    'mission-history-qa-webkit-desktop', 'mission-history-qa-webkit-keyboard', 'mission-history-qa-webkit-touch', 'mission-history-qa-webkit-landscape']);
  const capture = buildJobs(context, {only: ['project-capture-qa'], engines: ['webkit']});
  assert.deepEqual(capture.map(job => job.mode), ['1440x900', '390x844', '740x360']);
  for (const job of capture) {
    assert.deepEqual(job.args, [context.url, 'webkit', job.mode, context.file('scripts/project-observation/journey.mjs')]);
    assert.deepEqual(buildJobs(context, {only: [job.id]}), [job]);
  }
  assert.equal(jobs.find(job => job.id === 'mission-journey-qa-webkit').env.COMPASS_JOURNEY_SHOTS, '/out/shots/mission-journey-qa-webkit');
  for (const {script, mode} of EXCLUDED) assert.ok(!jobs.some(job => job.script === script && job.args.includes(mode)), script + ' ' + mode);
});

test('engine and name filters narrow the matrix', async () => {
  const {buildJobs} = await load();
  assert.ok(buildJobs(context, {engines: ['webkit']}).every(job => job.engine === 'webkit'));
  assert.deepEqual(buildJobs(context, {only: ['review-queue', 'plan']}).map(job => job.id), ['plan-qa-chromium', 'review-queue-qa-chromium', 'review-queue-qa-webkit']);
  assert.deepEqual(buildJobs(context, {only: ['project-selection-qa-webkit-controls']}).map(job => job.id), ['project-selection-qa-webkit-controls']);
});

test('counts come from each script\'s own summary', async () => {
  const {parseCounts} = await load();
  assert.deepEqual(parseCounts('node-test', 'ℹ tests 5\nℹ pass 4\nℹ fail 1\nℹ cancelled 0\n', 1), {unit: 'test', pass: 4, fail: 1, cancelled: 0});
  assert.deepEqual(parseCounts('node-test', 'TypeError: boom\n', 1), {unit: 'script', pass: 0, fail: 1, note: 'no node:test summary'});
  assert.deepEqual(parseCounts('browser-qa', 'noise\n{"checks":9,"passed":8,"failed":1}\nFAIL x\n', 1), {unit: 'check', pass: 8, fail: 1});
  const selection = JSON.stringify({engine: 'webkit', suite: 'pointer', results: [{passed: true}, {passed: false}, {passed: true}]}, null, 2);
  assert.deepEqual(parseCounts('selection', '[pid=1][err] noise\n' + selection + '\n', 1), {unit: 'trial', pass: 2, fail: 1});
  assert.deepEqual(parseCounts('progress', 'chromium 1440 passed\n[pid=9][err] noise\nchromium 390 passed\n', 0), {unit: 'script', pass: 1, fail: 0, progress_lines: 2});
  assert.deepEqual(parseCounts('progress', 'chromium 1440 passed\nError: Tab could not reach\n    at tabTo\n', 1), {unit: 'script', pass: 0, fail: 1, progress_lines: 1});
});

test('a job passes only with exit 0, no timeout and no failed count', async () => {
  const {jobPassed} = await load();
  assert.equal(jobPassed({exit_code: 0, timed_out: false, counts: {fail: 0}}), true);
  assert.equal(jobPassed({exit_code: 0, timed_out: false, counts: {fail: 1}}), false);
  assert.equal(jobPassed({exit_code: 1, timed_out: false, counts: {fail: 0}}), false);
  assert.equal(jobPassed({exit_code: 0, timed_out: true, counts: {fail: 0}}), false);
});

test('evidence is complete only for a clean, verified, unfiltered run in both engines', async () => {
  const {completeness} = await load();
  const full = {served: {status: 'pass'}, dirty: false, only: [], engines: ['chromium', 'webkit']};
  assert.deepEqual(completeness(full), {complete: true, reasons: []});
  for (const [change, reason] of [
    [{served: {status: 'skipped'}}, /served-file check skipped/],
    [{served: {status: 'fail'}}, /served-file check fail/],
    [{dirty: true}, /uncommitted/],
    [{only: ['plan']}, /--only/],
    [{engines: ['webkit']}, /engine/],
  ]) {
    const result = completeness({...full, ...change});
    assert.equal(result.complete, false);
    assert.match(result.reasons.join('; '), reason);
  }
});

test('the CLI rejects every unmatched filter before launching browsers', () => {
  const {spawnSync} = require('node:child_process');
  const script = path.join(root, 'scripts/browser-qa-matrix.mjs');
  for (const filters of ['plan', 'browser-qa,missing-job', '']) {
    const probe = spawnSync(process.execPath, [script, '--engine', 'webkit', '--only', filters,
      '--playwright', '/unused', '--url', context.url, '--out', '/unused'], {encoding: 'utf8'});
    assert.equal(probe.status, 2);
    assert.match(probe.stderr, /filter/i);
    assert.doesNotMatch(probe.stderr, /No Playwright install/);
  }
});

test('the Playwright check names the installed and pinned versions', async () => {
  const {checkPlaywright, PLAYWRIGHT_VERSION} = await load();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pw-'));
  try {
    assert.match(checkPlaywright(dir).message, /No Playwright install/);
    fs.mkdirSync(path.join(dir, 'node_modules/playwright'), {recursive: true});
    fs.writeFileSync(path.join(dir, 'node_modules/playwright/package.json'), JSON.stringify({version: '1.62.0'}));
    const old = checkPlaywright(dir);
    assert.equal(old.ok, false);
    assert.match(old.message, new RegExp('is 1\\.62\\.0; Compass browser QA is pinned to ' + PLAYWRIGHT_VERSION.replace(/\./g, '\\.')));
    fs.writeFileSync(path.join(dir, 'node_modules/playwright/package.json'), JSON.stringify({version: PLAYWRIGHT_VERSION}));
    assert.deepEqual(checkPlaywright(dir), {ok: true, version: PLAYWRIGHT_VERSION});
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('options come from flags or the environment', async () => {
  const {parseArgs, launchOptions} = await load();
  const env = {COMPASS_QA_PLAYWRIGHT: '/pw', COMPASS_QA_URL: 'http://x/', COMPASS_QA_OUT: '/out', COMPASS_QA_CHROMIUM_SANDBOX: '0'};
  const fromEnv = parseArgs([], env);
  assert.deepEqual([fromEnv.playwright, fromEnv.url, fromEnv.out, fromEnv.engines], ['/pw', 'http://x/', '/out', ['chromium', 'webkit']]);
  assert.deepEqual(launchOptions(fromEnv), {chromium: {chromiumSandbox: false}});
  const flags = parseArgs(['--playwright', '/p', '--url', 'u', '--out', 'o', '--engine', 'webkit', '--webkit-executable', '/wk', '--only', 'plan,trace'], {});
  assert.deepEqual([flags.engines, flags.only], [['webkit'], ['plan', 'trace']]);
  assert.deepEqual(launchOptions(flags), {webkit: {executablePath: '/wk'}});
  assert.deepEqual(launchOptions(parseArgs(['--playwright', '/p', '--url', 'u', '--out', 'o'], {})), {});
  assert.throws(() => parseArgs(['--url', 'u', '--out', 'o'], {}), /Missing --playwright/);
  assert.throws(() => parseArgs(['--playwright', '/p', '--url', 'u', '--out', 'o', '--engine', 'firefox'], {}), /Unknown engine firefox/);
  assert.throws(() => parseArgs(['--playwright'], {}), /--playwright needs a value/);
  assert.throws(() => parseArgs(['--bogus'], {}), /Unknown argument --bogus/);
});
