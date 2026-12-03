const test = require('node:test');
const assert = require('node:assert/strict');
const {pending, rows} = require('../dist/review-queue.js');

function project(name, status = 'open') {
  const request = {id: 'q/1', mission: 'm/1', title: 'Send report', fam: 'echo', status};
  return {world: {asks: new Map([[request.id, request]]), missions: new Map([['m/1', {name}]])}};
}

test('request keys distinguish Projects with identical local mission and request IDs', () => {
  const projects = {beta: project('Second'), alpha: project('First')};
  const items = rows(projects, () => 'Echo');
  assert.deepEqual(items.map(r => [r.project, r.mission, r.familiar, JSON.parse(r.key)]), [
    ['alpha', 'First', 'Echo', ['alpha', 'q/1']], ['beta', 'Second', 'Echo', ['beta', 'q/1']]
  ]);
  projects.alpha.world.asks.get('q/1').status = 'held';
  assert.deepEqual(rows(projects, () => 'Echo'), items.slice(1));
  assert.equal(pending(projects.alpha.world).length, 0);
});

test('empty and unattributed requests follow the replayed worlds', () => {
  assert.deepEqual(rows({}, String), []);
  const p = project('Review');
  p.world.asks = new Map([['q', {id: 'q', title: 'Review this', status: 'open'}]]);
  const [row] = rows({p}, () => assert.fail('No familiar was supplied'));
  assert.deepEqual([row.mission, row.familiar, row.title], ['', '', 'Review this']);
  p.world = project('Review', 'allowed').world;
  assert.deepEqual(rows({p}, String), []);
});

test('the request category follows the recorded limit rather than wording in the title', () => {
  const p = project('Review');
  p.world.asks.set('limit', {id: 'limit', title: 'Continue research', limit: 'tokens', status: 'open'});
  p.world.asks.get('q/1').title = 'Publish the limit report';
  assert.deepEqual(rows({p}, String).map(row => row.isLimit), [false, true]);
});

test('mission review scopes by Project and opaque mission ID even when display names match', () => {
  const alpha = project('Proof');
  alpha.world.missions.set('other', {name: 'Proof'});
  alpha.world.asks.set('other-ask', {id: 'other-ask', mission: 'other', title: 'Send report', status: 'open'});
  const projects = {alpha, beta: project('Proof')}, scope = {project: 'alpha', mission: 'm/1'};
  assert.deepEqual(rows(projects, String, scope).map(r => [r.project, r.id]), [['alpha', 'q/1']]);
  alpha.world.asks.get('q/1').status = 'held';
  assert.deepEqual(rows(projects, String, scope), []);
});

test('Project inbox follows every pending mission in exactly one Project', () => {
  const alpha = project('Proof'), copy = project('Proof');
  alpha.world.asks.set('second', {id: 'second', mission: 'other', title: 'Send report', status: 'open'});
  const projects = {alpha, 'alpha-copy': copy}, scope = {kind: 'project', project: 'alpha'};
  assert.deepEqual(rows(projects, String, scope).map(r => r.id), ['q/1', 'second']);
  alpha.world.asks.get('q/1').status = 'held';
  assert.deepEqual(rows(projects, String, scope).map(r => r.key), ['["alpha","second"]']);
  delete projects.alpha;
  assert.deepEqual(rows(projects, String, scope), []);
});

test('a decision link identifies one applied resolution for the Project-local request', () => {
  const {decisionAt} = require('../dist/review-queue.js');
  const request = {id:'q', mission:'m', status:'held'};
  const opened = {type:'gate.requested', mission:'m', ask:'q'}, held = {type:'gate.resolved', ask:'q', decision:'held'};
  const trace = [opened, {type:'gate.resolved', ask:'other', decision:'held'}, held];
  assert.deepEqual(decisionAt(trace,3,request), {position:3, decision:'held'});
  assert.equal(decisionAt(trace,2,request), null);
  assert.equal(decisionAt(trace,3,{...request,status:'open'}),null);
  assert.deepEqual(decisionAt([opened,{...held, decision:'allowed_once'}],2,{...request,status:'allowed'}),{position:2,decision:'allowed_once'});
  for (const events of [[held], [held,opened], [opened,held,held], [opened,opened,held],
    [opened,{type:'mission.closed',mission:'m'},held], [opened,{...held, mission:'other'}],
    [{...opened,mission:'other'},held],[opened,{...held, decision:'other'}]]) {
    assert.equal(decisionAt(events,events.length,request),null);
  }
});

test('priority selects the oldest open request with deterministic Project and request ties', () => {
  const {priority, attribution} = require('../dist/review-queue.js');
  const alpha = project('First'), beta = project('Second');
  for (const p of [alpha, beta]) p.world.asks.get('q/1').t = 4;
  const earlier = {...beta.world.asks.get('q/1'), id: 'old', t: 2};
  beta.world.asks.set('old', earlier);
  const ps = {beta, alpha};
  assert.equal(priority(ps).request, earlier);
  assert.equal(priority(ps, 'alpha').key, 'alpha');
  earlier.status = 'held';
  assert.equal(priority(ps).key, 'alpha');
  const tied = {...alpha.world.asks.get('q/1'), id: 'a'};
  alpha.world.asks.set('a', tied);
  assert.equal(priority(ps).request, tied);
  alpha.trace = [
    {type:'gate.requested', ask:'a', t:4, mission:'other', user:'Wrong'},
    {type:'gate.requested', ask:'a', t:4, mission:'m/1', user:'Val', device:'Test tablet', approver:'Evidence lead'},
  ];
  alpha.applied = 1;
  assert.deepEqual(attribution(alpha,tied), {user:'Not recorded',device:'Not recorded',approver:'Not recorded'});
  alpha.applied = 2;
  assert.deepEqual(attribution(alpha,tied), {user:'Val',device:'Test tablet',approver:'Evidence lead'});
});
