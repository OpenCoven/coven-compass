'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const evidence = require('../dist/project-evidence.js');
const queue = require('../dist/review-queue.js');
const {loadSimulationModel} = require('./simulation-model-deps.cjs');

function fixture(events, {recorded = true, skippedEvents = 0} = {}) {
  const model = loadSimulationModel();
  const project = {key: 'Evidence', world: model.newWorld(), trace: events.map((e, i) => ({t: i + 1, ...e})), applied: 0, recorded, skippedEvents};
  const at = (time = project.trace.length, through) => {
    model.advance(project, time, through);
    const snapshot = evidence.summarize(project, queue);
    return {...snapshot, counts: evidence.counts(snapshot)};
  };
  return {at};
}
const founded = {type: 'project.founded'};
const records = [
  {type: 'mission.opened', mission: 'm'},
  {type: 'council.seated', mission: 'm', familiar: 'cody'},
  {type: 'agent.spawned', mission: 'm', familiar: 'cody', agent: 'a', health: 'healthy'},
];
const request = {type: 'gate.requested', mission: 'm', familiar: 'cody', ask: 'q', agents: ['a'], approver: 'Project owner'};
const allow = {type: 'gate.resolved', ask: 'q', decision: 'allowed_once'};

test('entire current roster establishes health independently of a pending approval and its replay resolution', () => {
  const events = [founded];
  for (let i = 1; i <= 128; i++) {
    const mission = 'm' + i;
    events.push({type: 'mission.opened', mission});
    if (i > 114) continue;
    events.push({type: 'council.seated', mission, familiar: 'cody'},
      {type: 'agent.spawned', mission, familiar: 'cody', agent: 'a' + i, health: 'healthy'});
  }
  const initial = events.length;
  events.push({...request, mission: 'm1', agents: ['a1'], t: initial + 1}, {...allow, t: initial + 1});
  const {at} = fixture(events);
  assert.deepEqual(at(initial).counts, {missions:'128', agents:'114'});
  assert.equal(at(initial).health, 'All agents healthy');
  assert.equal(at(initial + 1, initial + 1).blocker, 'Awaiting approval · Project owner');
  assert.equal(at(initial + 1, initial + 1).health, 'All agents healthy');
  assert.equal(at(initial + 1, initial + 2).blocker, '');
  assert.equal(at(initial + 1, initial + 1).blocker, 'Awaiting approval · Project owner');
});

test('latest explicit health observation wins, including while waiting at a gate', () => {
  const {at} = fixture([founded, ...records, request,
    {type:'agent.state', agent:'a', state:'work', health:'unhealthy'},
    {type:'agent.state', agent:'a', state:'work'}, allow,
    {type:'agent.state', agent:'a', state:'idle', health:'healthy'},
    {type:'agent.retired', agent:'a'}]);
  assert.equal(at(6).health, 'Agent needs attention');
  assert.equal(at(7).health, 'Health unknown');
  assert.equal(at(7).blocker, 'Awaiting approval · Project owner');
  assert.equal(at(8).blocker, '');
  assert.equal(at(9).health, 'All agents healthy');
  assert.deepEqual(at(10).counts, {missions:'1',agents:'0'});
  assert.equal(at(10).health, 'Health unknown');
  assert.equal(at(6).health, 'Agent needs attention');
});

test('an incomplete recording never converts observed rows into complete totals or all-healthy status', () => {
  for (const f of [fixture([...records, request, {type:'agent.retired', agent:'a'}]),
    fixture([founded, ...records, request, {type:'agent.retired', agent:'a'}], {skippedEvents:1})]) {
    const end = f.at();
    assert.deepEqual(end.counts, {missions:'Unknown (1 recorded)', agents:'Unknown'});
    assert.equal(end.health, 'Health unknown');
    assert.equal(end.blocker, 'Awaiting approval · Project owner');
    const seen = f.at(4);
    assert.equal(seen.counts.agents, 'Unknown (1 recorded)');
    assert.equal(seen.health, 'Health unknown');
  }
});

test('zero requires a known beginning, and missing approver stays unknown', () => {
  assert.deepEqual(fixture([], {recorded:false}).at().counts, {missions:'0',agents:'0'});
  assert.deepEqual(fixture([]).at().counts, {missions:'Unknown',agents:'Unknown'});
  assert.deepEqual(fixture([founded]).at(0).counts, {missions:'Unknown',agents:'Unknown'});
  assert.deepEqual(fixture([founded]).at(1).counts, {missions:'0',agents:'0'});
  const partial = fixture([{...request, approver:undefined}]).at();
  assert.equal(partial.blocker, 'Awaiting approval · Approver not recorded');
  assert.equal(partial.health, 'Health unknown');
});
