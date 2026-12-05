const test = require('node:test');
const assert = require('node:assert/strict');
const reader = require('../dist/reader-model.js');
const {loadSimulationModel} = require('./simulation-model-deps.cjs');

const world = {t: 120000};
const mission = {t0: 30000, spawned: 0, prog: {usd: 3.08, tokens: 0}, brief: {atMost: {usd: 3, tokens: 2000}}};

test('the same raw usage drives exact comparison values and nearest-limit ordering', () => {
  const metrics = reader.resources(world, mission);
  assert.equal(metrics.usd.text, '$3.08 / $3.00 · 103%');
  assert.equal(metrics.usd.ratio, 3.08 / 3);
  assert.equal(metrics.tokens.text, '0 / 2,000 · 0%');
  assert.equal(metrics.tokens.used, 0);
  assert.equal(metrics.minutes.used, 1.5);
  const time = reader.resourceFields.minutes;
  assert.equal(time.compact(242 + 10.13 / 60), '4 h 2 min');
  assert.equal(time.format(242 + 10.13 / 60), '242 min 10.13 s');
  assert.equal(time.compact(.15), '<1 min');
  assert.equal(time.compact(0), '0 min');
  assert.equal(metrics.agents.used, 0);
  assert.equal(metrics.minutes.limit, null);
  assert.match(metrics.minutes.text, /limit unset/i);
  for (const key of Object.keys(metrics)) assert.equal(metrics[key].used, reader.usage(world, mission, key));
  assert.equal(reader.nearest({resources: metrics}), metrics.usd);
  assert.match(reader.fields.nearest.text({resources: metrics}), /Budget.*103%/);
});

test('missing and invalid usage stay unknown, independently of missing limits', () => {
  const metrics = reader.resources({}, {prog: {usd: null, tokens: Infinity}, brief: {atMost: {usd: 5, tokens: 0}}});
  assert.equal(metrics.usd.used, null);
  assert.match(metrics.usd.text, /usage unknown.*\$5\.00/i);
  assert.match(metrics.tokens.text, /usage unknown.*limit unset/i);
  assert.equal(metrics.minutes.used, null);
  assert.equal(metrics.agents.used, null);
  assert.equal(metrics.usd.ratio, null);
  assert.equal(reader.nearest({resources: metrics}), null);
  assert.match(reader.fields.nearest.text({resources: metrics}), /usage unknown/i);
  assert.equal(reader.usage({}, {prog: {tests: 0}}, 'tests'), 0);
});

test('ties use the project and mission IDs in either direction and missing values sort last', () => {
  const common = {name: 'Review', state: 'needsYou', stateLabel: 'Needs you', needs: 2, council: 'Sage, Echo', lead: 'Sage'};
  const small = reader.resources(world, {...mission, prog: {usd: 1}});
  const high = reader.resources(world, mission);
  const rows = [
    {...common, project: 'b', id: 'one', resources: high},
    {...common, project: 'a', id: 'two', resources: small},
    {...common, project: 'a', id: 'one', resources: small},
    {...common, project: 'a', id: 'three', lead: null, needs: null, resources: reader.resources(world, {})},
  ];
  const ids = opts => reader.query(rows, opts).map(r => r.project + '/' + r.id);
  assert.deepEqual(ids({sort: 'needs', direction: 'desc'}), ['a/one', 'a/two', 'b/one', 'a/three']);
  assert.deepEqual(ids({sort: 'needs', direction: 'asc'}), ['a/one', 'a/two', 'b/one', 'a/three']);
  assert.deepEqual(ids({sort: 'usd', direction: 'desc'}), ['b/one', 'a/one', 'a/two', 'a/three']);
  assert.deepEqual(ids({sort: 'usd', direction: 'asc'}), ['a/one', 'a/two', 'b/one', 'a/three']);
  assert.deepEqual(ids({search: '  eCHO   Three '}), ['a/three']);
  assert.deepEqual(ids({search: 'needs you'}).length, 4);
  assert.deepEqual(rows.map(row => row.id), ['one', 'two', 'one', 'three']);
});

test('replay folds once for all lanes, preserves tied event positions and closed mission identity', () => {
  const sim = loadSimulationModel({normBrief: b => b ?? null});
  const trace = [
    {type: 'mission.opened', mission: 'm', name: 'Same'},
    {type: 'mission.opened', mission: 'other', name: 'Same'},
    {type: 'mission.briefed', mission: 'm', brief: {atMost: {usd: 3}}},
    {type: 'gate.requested', mission: 'other', ask: 'req', title: 'Approve source'},
    {type: 'gate.resolved', ask: 'req', decision: 'allowed_once'},
    {type: 'gate.resolved', ask: 'req', decision: 'held'},
    {type: 'project.stopped'},
    {type: 'project.stopped'},
    {type: 'mission.paused', mission: 'm', reason: 'you'},
    {type: 'mission.resumed', mission: 'm'},
    {type: 'mission.closed', mission: 'other'},
    {type: 'mission.renamed', mission: 'm', name: 'Later'}
  ].map(event => ({...event, t: 42}));
  let applications = 0;
  const counted = {...sim, apply(w, e) { applications++; sim.apply(w, e); }};
  const rows = reader.timeline({trace, applied: 11}, counted);
  assert.equal(applications, 11);
  assert.deepEqual(rows.map(row => [row.mission, row.position]), [
    ['m', 1], ['other', 2], ['m', 3], ['other', 4], ['other', 5], ['m', 7], ['other', 7], ['m', 9], ['m', 10], ['other', 11]
  ]);
  assert.equal(rows.find(row => row.position === 4).detail, 'Approve source');
  assert.match(rows.find(row => row.position === 5).detail, /Approve source/);
  assert.equal(rows.at(-1).name, 'Same');
  assert.equal(rows.at(-1).t, 42);
  assert.deepEqual(reader.timeline({trace, applied: 0}, sim), []);
  const exact = reader.timeline({trace, applied: 4}, sim);
  assert.equal(exact.at(-1).type, 'gate.requested');
});

test('mission triage uses positive requests and recorded blockers, with unknown counts last', () => {
  const {attention, matchesFilters, pressure, query} = require('../dist/reader-model.js');
  const rows = [
    {id: 'none', project: 'a', name: 'No requests', state: 'active', leadKey: 'cody', needs: 0, resources: {}},
    {id: 'unknown', project: 'a', name: 'Partial log', state: 'active', needs: null, partial: true, resources: {}},
    {id: 'paused', project: 'a', name: 'Paused work', state: 'planned', needs: 0, blocker: 'Project stopped'},
    {id: 'review', project: 'b', name: 'Request', state: 'active', leadKey: 'cody', needs: 1},
  ];
  assert.deepEqual(rows.filter(attention).map(row => row.id), ['paused', 'review']);
  assert.deepEqual(query(rows, {triage: true}).map(row => row.id), ['review', 'paused', 'none', 'unknown']);
  assert.deepEqual(rows.filter(row => matchesFilters(row, {projectFilter: 'a', stateFilter: 'active', leadFilter: 'cody'})).map(row => row.id), ['none']);
  assert.equal(pressure(rows[0]).text, 'No limit');
  assert.equal(pressure(rows[1]).text, 'Unknown');
  assert.equal(pressure({resources: {usd: {limit: 2, ratio: null}}}).text, 'Unknown');
  assert.equal(pressure({resources: {usd: {limit: 2, ratio: 1}}}).text, '');
  assert.equal(pressure({resources: {usd: {limit: 2, ratio: 1.001}}}).text, 'Over limit');
});
