const assert = require('node:assert/strict');
const test = require('node:test');
const {read, write} = require('../dist/reader-navigation.js');

test('a reader URL round-trips a tied event, filter and order without changing the inspector fragment or projection source', () => {
  const url = new URL('https://example.test/?source=simulation#/project/p/mission/m?view=tasks');
  const state = {...read(url), display: 'compare', search: 'a & b', descending: false, sort: 'project', measure: 'tokens', domain: 'coven', familiar: 'astra', moment: ['project / one', 7, 0]};
  const encoded = write(url, state);
  assert.equal(encoded.hash, '#/project/p/mission/m?view=tasks');
  assert.equal(encoded.searchParams.get('source'), 'simulation');
  assert.deepEqual(read(encoded, 'table'), state);
});

test('an explicit link wins over a preference; absent, zero and invalid positions stay distinct', () => {
  const url = new URL('https://example.test/');
  assert.equal(read(url, 'table').display, 'table');
  url.hash = '#/project/p/mission/m?view=tasks';
  assert.equal(read(url, 'compare').display, 'map');
  url.searchParams.set('display', 'map');
  assert.equal(read(url, 'timeline').display, 'map');
  url.searchParams.set('at', '["p",-1,0]');
  assert.equal(read(url).moment, null);
  url.searchParams.set('at', '["p",0,-500]');
  assert.deepEqual(read(url).moment, ['p', 0, -500]);
  write(url, {...read(url), moment: null});
  assert.equal(url.searchParams.has('at'), false);
});
