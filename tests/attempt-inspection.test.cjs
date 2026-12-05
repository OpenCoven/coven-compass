const test = require('node:test');
const assert = require('node:assert/strict');
const {createInspection} = require('../experimental/mission-attempt/attempt.js');
const selection = {principalId: 'owner-a', missionId: 'm', attemptId: 'a'};
const verified = {...selection, verdict: 'verified', receiptDigest: 'sha256:' + 'a'.repeat(64), report: '9 days'};

test('reopen reads again and clears the report before the next read', async () => {
  const views = [];
  let calls = 0;
  const ui = createInspection(async () => ++calls === 1 ? verified : {...verified, verdict:'unresolved'}, (...v) => views.push(v));
  await ui.open(selection);
  await ui.open(selection);
  assert.equal(calls, 2);
  assert.deepEqual(views.map(v => v[1]), [null, verified, null, null]);
  assert.equal(views.at(-1)[0], 'Acknowledgment unresolved.');
});

test('owner switch discards an older response and refuses a mismatched result', async () => {
  let finish;
  const views = [];
  const ui = createInspection(s => s === selection ? new Promise(r => {finish = r;}) : verified, (...v) => views.push(v));
  const old = ui.open(selection);
  await ui.open({...selection, principalId: 'owner-b'});
  finish(verified);
  await old;
  assert.ok(views.every(v => v[1] === null));
});

test('the reader identifies a mission report bound to the execution receipt', async () => {
  const views = [];
  const matched = {...verified, reportSource: 'mission-report'};
  const ui = createInspection(async () => matched, (...v) => views.push(v));
  await ui.open(selection);
  assert.deepEqual(views.at(-1), ['Mission report matches the verified execution receipt.', matched]);
});
