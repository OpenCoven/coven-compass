const assert = require('node:assert/strict');
const test = require('node:test');
const {read, write, sources} = require('../dist/reader-navigation.js');

test('a reader URL round-trips a tied event, filter and order without changing the inspector fragment or projection source', () => {
  const url = new URL('https://example.test/?source=simulation#/project/p/mission/m?view=tasks');
  const state = {...read(url), display: 'compare', search: 'a & b', descending: false, sort: 'project', measure: 'tokens', domain: 'coven', familiar: 'astra', projectFilter: 'a / b', stateFilter: 'stalled', leadFilter: 'astra', attentionOnly: true, moment: ['project / one', 7, 0]};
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

test('source recovery accepts exact Project digests and rejects ambiguous or invalid declarations', () => {
  const url = new URL('https://example.test/');
  const digest = 'a'.repeat(64);
  assert.deepEqual(sources(url), []);
  url.searchParams.set('file', digest);
  assert.deepEqual(sources(url, ['a', 1, 0]), [['a', digest]]);
  url.searchParams.set('files', JSON.stringify([['a', digest], ['b', digest]]));
  assert.deepEqual(sources(url), [['a', digest], ['b', digest]]);
  for (const entries of [[['a', digest], ['a', digest]], [['a', 'short']], [['__proto__', digest]]]) {
    url.searchParams.set('files', JSON.stringify(entries));
    assert.equal(sources(url), null);
  }
});
