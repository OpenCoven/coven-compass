'use strict';
// Island text follows the app's one text scale (--fs on the root element; ui/src/islands/islands.css, "Text size").
// A size that leaves the scale out would stay put while the rest of the interface grows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const islands = path.join(root, 'ui/src/islands');
const built = read('dist/ui/islands.css');
const scaled = /^calc\([\d.]+(?:px|rem) \* var\(--fs, ?1\)\)$/;

test('every named text size the islands use carries the scale', () => {
  const sizes = [...built.matchAll(/(--text-[a-z0-9]+):([^;}]+)/g)];
  assert.ok(sizes.length >= 4, 'the theme sizes are in the bundle');
  for (const [, name, value] of sizes) assert.match(value.trim(), scaled, name);
  const source = read('ui/src/islands/islands.css');
  for (const [, name] of sizes) assert.ok(source.includes(name + ': calc('), name + ' is set in the islands\' stylesheet');
});

test('every font size in the islands\' stylesheet is on the scale or relative to its parent', () => {
  const sizes = [...built.matchAll(/font-size:([^;}]+)/g)].map(match => match[1].trim());
  assert.ok(sizes.length >= 15, 'the font sizes were read: ' + sizes.length);
  const allowed = value => /^var\(--text-[a-z0-9]+\)$/.test(value) || scaled.test(value) || /^[\d.]+(?:em|%)$/.test(value) || value === 'inherit';
  assert.deepEqual(sizes.filter(value => !allowed(value)), []);
});

test('no island gives a text size in bare pixels or rems', () => {
  const files = fs.readdirSync(islands).filter(name => name.endsWith('.tsx'));
  assert.ok(files.length >= 10, 'the islands were read');
  const bare = [];
  for (const name of files) {
    const source = read('ui/src/islands/' + name);
    for (const match of source.matchAll(/text-\[[\d.]+(?:px|rem)\]|fontSize:\s*['"`\d]/g)) bare.push(name + ': ' + match[0]);
  }
  assert.deepEqual(bare, [], 'write text-[calc(Npx*var(--fs,1))]');
});

test('the app sets the scale where the islands read it', () => {
  const page = read('dist/index.html');
  assert.match(page, /document\.documentElement\.style\.setProperty\('--fs', fsz\)/, 'the scale is set on the root element');
  assert.match(page, /fsz = clamp\(Math\.round\(v \* 20\) \/ 20, \.85, 1\.35\)/, 'between 85% and 135%');
});
