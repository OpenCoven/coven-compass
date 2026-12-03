const test = require('node:test');
const assert = require('node:assert/strict');
const {assignments} = require('../dist/familiar-relationships.js');
const map = values => new Map(values.map(value => [value.id, value]));
test('familiar assignments keep seated missions, unstaffed shared tasks and work delegated across councils', () => {
  const project = {key: 'P', world: {
    missions: map([{id: 'first', name: 'Same', seats: ['sage']}, {id: 'second', name: 'Same', seats: ['cody']},
      {id: 'third', name: 'Staffed', seats: ['cody']}, {id: 'fourth', name: 'Other', seats: []}]),
    tasks: map([{id: 'empty', name: 'Write brief', mission: 'second', leads: ['cody', 'sage']},
      {id: 'draft', name: 'Draft', mission: 'third', leads: ['cody']}]),
    agents: map([{id: 'one', fam: 'sage', mission: 'first', task: 'draft'}, {id: 'two', fam: 'cody', mission: 'third', task: 'draft'}])
  }};
  assert.deepEqual(assignments(project, 'sage'), [
    {id: 'first', project: 'P', name: 'Same', tasks: []},
    {id: 'second', project: 'P', name: 'Same', tasks: [{id: 'empty', name: 'Write brief', agents: 0}]},
    {id: 'third', project: 'P', name: 'Staffed', tasks: [{id: 'draft', name: 'Draft', agents: 2}]}
  ]);
  assert.deepEqual(assignments(project, 'absent'), []);
  assert.deepEqual(assignments({key: 'Empty', world: {missions: new Map(), tasks: new Map(), agents: new Map()}}, 'sage'), []);
});
test('the map chips include every recorded lead and keep the same counts until this Project advances or is replaced', () => {
  const {participants} = require('../dist/familiar-relationships.js');
  const project = {key: 'P', applied: 2, world: {missions: map([{id: 'alpha', seats: ['sage']}]),
    tasks: map([{id: 'first', leads: ['unknown']}]), agents: new Map()}};
  const initial = participants(project);
  assert.deepEqual([...initial], [['sage', 0], ['unknown', 0]]);
  assert.equal(participants(project), initial);
  project.world.agents.set('agent', {fam: 'sage'});
  project.applied++;
  assert.deepEqual([...participants(project)], [['sage', 1], ['unknown', 0]]);
  project.world = {missions: new Map(), tasks: new Map(), agents: new Map()};
  assert.deepEqual([...participants(project)], []);
});
