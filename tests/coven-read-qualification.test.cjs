'use strict';
// The packaged-app qualification (scripts/qualify-coven-read.mjs) must never reach the owner's Coven home.
// Static checks on the script and on every committed record. Nothing here runs Coven or the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'scripts', 'qualify-coven-read.mjs'), 'utf8');
const records = fs.readdirSync(path.join(root, 'tests', 'evidence'))
  .filter(name => /^coven-read-qualification-\d{4}-\d{2}-\d{2}\.json$/.test(name));

test('no child of the script inherits the operator’s environment', () => {
  assert.doesNotMatch(script, /\.\.\.\s*process\.env/, 'a child environment must be built from a short list, not a copy of process.env');
  assert.match(script, /HOME:\s*userHome/, 'every child gets a private HOME: `coven --version` looks for its engine under HOME, not COVEN_HOME');
  assert.match(script, /COVEN_HOME:\s*home_/);
  assert.doesNotMatch(script, /\['--version'\]/, '`coven --version` probes for an engine outside the disposable home, so it is never run');
});

test('the scratch directory is checked before anything is created in it', () => {
  const check = script.indexOf('checkScratch(o.scratch)');
  assert.ok(check > -1, 'the scratch directory is checked');
  assert.equal((script.match(/mkdtempSync/g) || []).length, 1, 'one temporary directory is made');
  assert.ok(script.includes('fs.mkdtempSync(path.join(checkScratch(o.scratch)'), 'and only inside the checked path');
  assert.match(script, /toLowerCase\(\) === '\.coven'/, 'a .coven component is refused in any letter case');
});

test('a daemon the script started is confirmed stopped before its home is removed', () => {
  assert.doesNotMatch(script, /await coven\(\['daemon', 'stop'\]\);\s*daemonRunning = false/, 'a stop is checked before the flag is cleared');
  assert.match(script, /process\.once\('SIGINT'/);
  assert.match(script, /CHILD_TIMEOUT_MS/);
});

test('every committed record is free of local paths and shows the installed engine was not consulted', () => {
  assert.ok(records.length > 0, 'at least one record is committed');
  for (const name of records) {
    const text = fs.readFileSync(path.join(root, 'tests', 'evidence', name), 'utf8');
    assert.doesNotMatch(text, /\/(Users|home|private|var\/folders|tmp)\//, `${name} carries no local path`);
    const record = JSON.parse(text);
    // The version comes from the disposable daemon. `coven --version` would probe for an engine outside it.
    assert.match(record.coven, /^coven \d+\.\d+\.\d+ \(reported by the daemon\)$/, `${name}: the Coven version is the one the disposable daemon reported`);
    assert.equal(record.failed, 0, `${name}: every case matched`);
  }
});
