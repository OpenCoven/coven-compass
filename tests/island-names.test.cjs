'use strict';
// The islands stylesheet must not share class or theme-variable names with the vanilla app (ui/island-names.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const guard = import(path.join(__dirname, '..', 'ui', 'island-names.mjs'));

function app(files) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'island-names-'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dist, name), text);
  return dist;
}

const islands = '@layer theme{:root,:host{--spacing:.25rem;--font-sans:Geist}}@layer utilities{.grid{display:grid}.\\@max-\\[650px\\]\\/approval\\:hidden{display:none}.approval-lock{width:1rem}}';

test('names the app neither uses nor styles pass, as do the shared island hooks', async () => {
  const { collisions } = await guard;
  const dist = app({ 'index.html': '<style>.btn{padding:0}</style><div class="approval-lock btn"></div><script>if (el.hidden === false) {}</script>', 'app.css': '.plan{display:block}', 'app.js': "el.classList.add('open')" });
  assert.deepEqual(collisions(islands, dist), []);
});

test('a utility class the app uses, a class the app styles, and a theme variable the app sets all fail', async () => {
  const { collisions } = await guard;
  assert.deepEqual(collisions(islands, app({ 'index.html': '<div class="map grid"></div>' })), ['class .grid is also used by the app (index.html)']);
  assert.deepEqual(collisions(islands, app({ 'app.js': "node.classList.toggle('grid', open)" })), ['class .grid is also used by the app (app.js)']);
  assert.deepEqual(collisions(islands, app({ 'app.css': '.left .grid > a{color:red}' })), ['class .grid is also styled by the app (app.css)']);
  assert.deepEqual(collisions(islands, app({ 'index.html': '<style>:root{--spacing:4px}</style>' })), ['variable --spacing is also set by the app (index.html)']);
});

test('the escaped variant class is read whole, so it does not collide with a plain .hidden', async () => {
  const { islandNames } = await guard;
  const { classes } = islandNames(islands);
  assert.ok(classes.has('@max-[650px]/approval:hidden'));
  assert.ok(!classes.has('hidden'));
});
