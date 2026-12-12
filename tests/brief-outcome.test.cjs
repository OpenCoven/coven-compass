'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../dist/brief-policy.js');
const P = require('../dist/projection-source.js');
const V = require('../dist/brief-policy-view.js');
const fixtures = require('../dist/fixtures/brief-policy-cases.json');

test('normalizing and revising a target take immutable snapshots without freezing caller data', () => {
  const input = {revision:'r1', required:[], targets:[{id:'t', count:4, source:{revision:'s1'}}]};
  const first = B.normalizePolicy(input).policy;
  const next = B.revise(first, {limits:{maxAttempts:2}}, 'r2').policy;
  input.targets[0].count = 1;
  input.targets[0].source.revision = 's2';
  for (const policy of [first, next]) {
    assert.deepEqual(policy.targets, [{id:'t', count:4, source:{revision:'s1'}}]);
    assert.throws(() => { policy.targets[0].source.revision = 's3'; }, TypeError);
    assert.throws(() => { policy.targets.pop(); }, TypeError);
  }
  assert.equal(B.revise(first, {targets:input.targets}, 'r1').ok, false);
});

test('the producer emits canonical unsigned 32-bit days, including zero for excess retention', () => {
  const read = (r,c,s) => V.retentionShortfall('Required retention: ' + r + ' days\nConfigured retention: ' + c + ' days\nRetention shortfall: ' + s + ' days\n');
  assert.equal(read(30,35,0).shortfall, 0);
  assert.equal(read(4294967295,0,4294967295).shortfall, 4294967295);
  for (const values of [[4294967296,0,4294967296], [0,4294967296,0], ['030',21,9], [30,'021',9], [30,21,'09']]) {
    assert.equal(read(...values), null);
  }
});

function read(name, change = () => {}) {
  const f = structuredClone(fixtures);
  const id = 'brief-outcome-' + name;
  const {record, policy} = f.cases[id];
  change(f.observations[record.observationRevision], record, f.policies[policy], f);
  const before = JSON.stringify(f);
  const projection = P.fromBriefCases(f, id, B);
  assert.equal(JSON.stringify(f), before);
  assert.equal(projection.source.authoritative, false);
  const {comparison, result} = projection.brief;
  assert.equal(result.eligible, false);
  assert.equal(result.qualification, 'unknown');
  assert.equal(result.targets.state, 'unknown');
  assert.equal(result.acceptance.state, 'not-recorded');
  assert.equal(result.next.action, 'wait-for-evidence');
  assert.deepEqual(result.limits.attempts, {used:1,max:2});
  return comparison;
}

test('fixture comparisons leave mission gates, attempts, and acceptance untouched', () => {
  for (const [name,state] of Object.entries({met:'met', shortfall:'below', correction:'met', refund:'below',
    stale:'unknown', pending:'pending', partial:'unknown'})) {
    assert.equal(fixtures.cases['brief-outcome-' + name].expect.comparison, state, name);
    assert.equal(read(name).state, state, name);
  }
  assert.equal(read('met', x => { x.state = 'unavailable'; }).state, 'unknown');
  assert.equal(read('stale').reason, 'The observation is stale.');
  assert.equal(read('met', x => { x.observedAt = '2026-11-20T11:00:00Z'; }).state, 'met');
  assert.equal(read('met', x => { x.observedAt = '2026-11-20T12:00:01Z'; }).state, 'unknown');
  assert.equal(read('correction', x => { x.report = x.report.replace('30 days', '29 days'); }).state, 'unknown');
});

test('an old observation cannot transfer across targets, revisions, candidates or attempts', () => {
  for (const change of [
    x => { delete x.evidence; }, x => { x.evidence.digest = ''; }, x => { x.revision = 'other'; },
    x => { x.candidate.attempt = 'other'; }, x => { x.candidate.digest = 'other'; },
    x => { x.policyRevision = 'other'; }, x => { x.target.source = 'other'; },
    x => { x.target.sourceRevision = 'other'; }, x => { x.target.scope = 'other'; },
    (_,r) => { delete r.observationRevision; },
    (_,r,p) => { p.targets[0].minimum = '1'; }, (_,r,p) => { p.revision = 'r2'; },
    (_,r,p) => { p.targets[0].start = '2026-11-02T00:00:00Z'; },
  ]) assert.equal(read('met', change).state, 'unknown', String(change));
});

test('a candidate needs one unambiguous, settled, current attempt', () => {
  const {compareFixture} = require('../dist/brief-outcome.js');
  const {record, policy} = fixtures.cases['brief-outcome-met'];
  const [a] = record.attempts;
  for (const attempts of [[], [a,a], [a,{...a,id:'newer'}], [{...a,state:'failed'}], [{...a,effects:'unresolved'}]]) {
    assert.equal(compareFixture(fixtures.policies[policy], {...record,attempts}, fixtures.observations, Date.parse(fixtures.asOf)).state, 'unknown');
  }
});

test('aggregate exact minor units once per ID and fail closed on conflicting or incomplete deliveries', () => {
  const original = read('met');
  assert.equal(original.history[0].value, '50000 USD cents');
  assert.deepEqual(read('met', x => x.events.reverse()), original);
  const large = read('met', x => { x.events[1].amount = '9007199254740993'; });
  assert.equal(large.history[0].value, '9007199254760993 USD cents');
  for (const change of [
    x => x.events.splice(1,1), x => x.expectedIds.pop(), x => x.expectedIds.push('b'),
    x => { x.events[0].amount = '2'; }, x => { x.events[1].amount = 30000; },
    x => { x.events[1].amount = '30000.1'; }, x => { x.events[1].unit = 'EUR cents'; },
    x => { x.events[1].settled = false; }, x => { x.events[1].kind = 'fee'; },
    x => { x.events[1].scope = 'another-project'; },
    x => { x.events[1].at = '2026-11-20T11:00:00Z'; }, x => { x.complete = false; },
  ]) assert.equal(read('met', change).state, 'unknown', String(change));
  assert.equal(read('met', x => { x.expectedIds = []; x.events = []; }).state, 'below');
});

test('refunds are linked and capped per sale, independent of delivery order', () => {
  const result = read('refund');
  assert.deepEqual(result.history.map(x => [x.revision,x.value]), [['batch-1','50000 USD cents'],['batch-2','49500 USD cents']]);
  assert.deepEqual(read('refund', x => x.events.reverse()), result);
  for (const change of [
    x => { x.events[0].refundOf = 'missing'; }, x => { x.events[0].refundOf = 'c'; },
    x => { x.events[0].at = '2026-11-05T00:00:00Z'; },
    x => { x.events.push({...x.events[0], id:'d', amount:'19501'}); x.expectedIds.push('d'); },
  ]) assert.equal(read('refund', change).state, 'unknown', String(change));
});

test('correction order follows explicit links and rejects forks, cycles, missing links and unresolved history', () => {
  const result = read('correction');
  assert.deepEqual(result.history.map(x => x.value), ['9 days short','0 days short']);
  assert.deepEqual(read('correction', (_,r) => r.observationIds.reverse()), result);
  assert.deepEqual(read('correction', (_,r) => r.observationIds.push('days-2')), result);
  for (const change of [
    x => { x.supersedes = null; }, x => { x.supersedes = x.revision; },
    x => { x.supersedes = 'missing'; }, x => { x.observedAt = '2026-11-20T11:20:00Z'; },
    (_,r) => { r.observationRevision = 'days-1'; },
    (x,r,p,f) => { f.observations.fork = {...x,revision:'fork'}; r.observationIds.push('fork'); },
  ]) assert.equal(read('correction', change).state, 'unknown', String(change));
});

test('a distinct correction needs new evidence, even with a different revision identifier', () => {
  for (const name of ['correction', 'refund']) {
    for (const key of ['id', 'digest', 'both']) {
      const result = read(name, (x,r,p,f) => {
        const original = f.observations[x.supersedes].evidence;
        if (key === 'both') x.evidence = structuredClone(original);
        else x.evidence[key] = original[key];
      });
      assert.equal(result.state, 'unknown', name + ' ' + key);
    }
  }
});

test('a retention snapshot must be explicitly complete', () => {
  for (const complete of [false, undefined, 'true', 1]) {
    assert.equal(read('correction', x => { x.complete = complete; }).state, 'unknown');
  }
});

test('a projected comparison has its own immutable policy, selection and evidence history', () => {
  const f = structuredClone(fixtures), name = 'brief-outcome-met';
  const c = f.cases[name], input = f.policies[c.policy];
  const b = P.fromBriefCases(f, name, B).brief;
  const before = structuredClone(b);
  input.targets[0].minimum = '60000';
  c.record.candidate.digest = 'new candidate';
  c.record.observationRevision = 'other';
  f.observations['batch-1'].evidence.digest = 'another digest';
  assert.deepEqual(b, before);
  assert.throws(() => { b.policy.targets = []; }, TypeError);
  assert.throws(() => { b.record.candidate.attempt = 'other'; }, TypeError);
  assert.throws(() => { b.comparison.history[0].value = 'other'; }, TypeError);
  const policy = B.normalizePolicy(input).policy;
  assert.throws(() => { policy.targets = []; }, TypeError);
});

test('invalid policies and unsupported adapters cannot compare as met even if both copies match', () => {
  for (const change of [
    (x,p) => { delete p.required; },
    (x,p) => { p.targets = {0:p.targets[0],length:1}; },
    (x,p) => { x.target.source = p.targets[0].source = 'self-report'; },
    (x,p) => { x.target.sourceRevision = p.targets[0].sourceRevision = 'unreviewed'; },
  ]) {
    const f = structuredClone(fixtures), name = 'brief-outcome-met';
    change(f.observations['batch-1'], f.policies['amount-target']);
    const b = P.fromBriefCases(f, name, B).brief;
    assert.equal(b.comparison.state, 'unknown');
    assert.equal(b.result.eligible, false);
  }
});

test('malformed IDs and ambiguous prior attempts fail closed without throwing', () => {
  assert.equal(read('met', (_,r) => r.observationIds.push({toString:'not a function'})).state, 'unknown');
  const {compareFixture} = require('../dist/brief-outcome.js');
  const {record, policy} = fixtures.cases['brief-outcome-met'];
  for (const prior of [null, {}, {id:'old',state:'running',effects:'pending'}, {id:'old',state:'completed',effects:'unresolved'}]) {
    const changed = {...record,attempts:[prior, ...record.attempts]};
    assert.equal(compareFixture(fixtures.policies[policy], changed, fixtures.observations, Date.parse(fixtures.asOf)).state, 'unknown');
  }
});

test('a malformed outcome clock yields an unavailable fixture, never a current comparison', () => {
  for (const asOf of ['2026-11-20 12:00:00Z', '2026-02-30T00:00:00Z']) {
    const p = P.fromBriefCases({...fixtures,asOf}, 'brief-outcome-met', B);
    assert.equal(p.availability.state, 'unavailable');
    assert.equal(p.availability.reason, 'brief_invalid');
    assert.equal(p.brief, undefined);
  }
});

test('case and policy identifiers cannot be coerced into known fixture keys', () => {
  const name = 'brief-outcome-met';
  for (const value of [id => [id], () => ({toString:null})]) {
    assert.equal(P.fromBriefCases(fixtures, value(name), B).availability.state, 'unavailable');
    const f = structuredClone(fixtures);
    f.cases[name].policy = value(f.cases[name].policy);
    assert.equal(P.fromBriefCases(f, name, B).availability.state, 'unavailable');
  }
});

test('a synthetic retention example cannot lose its fixture provenance or attempt', () => {
  const name = 'brief-retention-shortfall';
  for (const change of [
    c => { delete c.retentionExample.sourceRevision; },
    c => { c.retentionExample.sourceRevision = ['a']; },
    c => { delete c.record.candidate; },
    c => { c.record.candidate.attempt = ['a']; }
  ]) {
    const f = structuredClone(fixtures);
    change(f.cases[name]);
    assert.equal(P.fromBriefCases(f, name, B).availability.state, 'unavailable');
  }
});

test('a one-day shortfall uses singular wording without changing the report format', () => {
  const result = read('shortfall', x => {
    x.report = 'Required retention: 30 days\nConfigured retention: 29 days\nRetention shortfall: 1 days';
  });
  assert.equal(result.history[0].value, '1 day short');
});

test('one cent uses singular wording while source units stay fixed', () => {
  const result = read('met', (x, r, policy) => {
    x.target.minimum = policy.targets[0].minimum = '1';
    x.expectedIds = ['b'];
    x.events = [{...x.events[0], amount:'1'}];
  });
  assert.equal(result.rule, 'At least 1 USD cent');
  assert.equal(result.history[0].value, '1 USD cent');
  assert.equal(result.state, 'met');
});
