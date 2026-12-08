'use strict';
// One scale for z-index (dist/index.html, the --layer-* block): inside a surface the steps 0 to 9 order its own parts;
// whatever is placed over the workspace takes a named layer. No stylesheet may use another number.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// The app's own stylesheets: the page's <style> blocks and every dist/*.css. dist/ui/ is generated from the islands.
function stylesheets() {
  const page = read('dist/index.html');
  const sheets = [['dist/index.html', [...page.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n')]];
  for (const name of fs.readdirSync(dist).filter(name => name.endsWith('.css')).sort()) sheets.push(['dist/' + name, read('dist/' + name)]);
  return sheets;
}
// Every z-index declaration, as [file, selector, value].
function declarations() {
  const found = [];
  for (const [file, css] of stylesheets()) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, match => ' '.repeat(match.length));
    for (const match of text.matchAll(/z-index\s*:\s*([^;}]+)/g)) {
      const open = text.lastIndexOf('{', match.index);
      const from = Math.max(text.lastIndexOf('}', open), text.lastIndexOf('{', open - 1), text.lastIndexOf(';', open)) + 1;
      found.push([file, text.slice(from, open).trim().replace(/\s+/g, ' '), match[1].trim().replace(/\s*!important$/, '')]);
    }
  }
  return found;
}
// The scale: every --layer-* custom property the app declares, in source order, as [name, value, file].
function scale() {
  const layers = [];
  for (const [file, css] of stylesheets()) for (const match of css.matchAll(/(--layer-[a-z0-9-]+)\s*:\s*([^;}]+)/g)) layers.push([match[1], match[2].trim(), file]);
  return layers;
}

test('the scale is declared once, in the page, from back to front', () => {
  const layers = scale();
  assert.ok(layers.length >= 10, 'the scale is there');
  assert.deepEqual([...new Set(layers.map(layer => layer[2]))], ['dist/index.html'], 'only the page declares layers');
  assert.equal(new Set(layers.map(layer => layer[0])).size, layers.length, 'each layer is declared once');
  for (const [name, value] of layers) assert.match(value, /^\d+$/, name + ' is a whole number');
  const values = layers.map(layer => Number(layer[1]));
  assert.deepEqual(values, [...values].sort((a, b) => a - b), 'the layers are listed from back to front');
  assert.ok(values.every(value => value >= 10), 'named layers start above the steps 0 to 9 that a surface uses inside itself');
  const block = read('dist/index.html').match(/:root\{\s*--layer-[\s\S]*?\}/);
  assert.ok(block, 'the layers share one :root block');
  assert.equal([...block[0].matchAll(/--layer-[a-z0-9-]+\s*:/g)].length, layers.length, 'and all of them are in it');
});

test('every z-index is auto, a step from 0 to 9 inside a surface, or a named layer', () => {
  const names = new Set(scale().map(layer => layer[0]));
  const all = declarations();
  assert.ok(all.length >= 60, 'the stylesheets were read: ' + all.length);
  const wrong = all.filter(([, , value]) => !(value === 'auto' || /^[0-9]$/.test(value) || (/^var\((--layer-[a-z0-9-]+)\)$/.test(value) && names.has(value.slice(4, -1)))));
  assert.deepEqual(wrong, [], 'z-index outside the scale');
});

test('every named layer is used', () => {
  const used = new Set(declarations().map(([, , value]) => (value.match(/^var\((--layer-[a-z0-9-]+)\)$/) || [])[1]).filter(Boolean));
  // Two layers are applied outside the stylesheets; the next test holds them to the scale.
  const elsewhere = new Set(['--layer-phone-sheet', '--layer-portals']);
  assert.deepEqual(scale().map(layer => layer[0]).filter(name => !used.has(name) && !elsewhere.has(name)), []);
  for (const name of elsewhere) assert.ok(!used.has(name), name + ' is set from script, not from a stylesheet');
});

test('the phone\'s sheets and the islands\' portal host sit where the scale says', () => {
  const layers = new Map(scale().map(([name, value]) => [name, Number(value)]));
  // dist/mobile-ui.js stacks the open sheets from one base, two apart, in the order they were opened.
  const mobile = read('dist/mobile-ui.js');
  const stacking = mobile.match(/style\.setProperty\('z-index', String\((\d+) \+ index \* (\d+)\)\)/);
  assert.ok(stacking, 'the phone layer still stacks its sheets from a base');
  assert.equal(Number(stacking[1]), layers.get('--layer-phone-sheet'));
  assert.equal([...mobile.matchAll(/z-index', (?:String\()?['"]?\d/g)].length, 1, 'and sets no other number');
  const sheets = mobile.match(/var PORTALS = \[([^\]]*)\]/)[1].split(',').length;
  const top = Number(stacking[1]) + (sheets - 1) * Number(stacking[2]);
  // The portal host is above every sheet the phone can stack, and above every other layer.
  const host = read('ui/src/islands/main.tsx').match(/host\.className = "([^"]*)"/);
  assert.ok(host, 'the portal host sets its classes in one place');
  const z = host[1].split(' ').filter(name => /^z-/.test(name));
  assert.deepEqual(z, ['z-' + layers.get('--layer-portals')]);
  assert.ok(layers.get('--layer-portals') > top, 'portals are above the last sheet: ' + top);
  assert.equal(Math.max(...layers.values()), layers.get('--layer-portals'), 'nothing is above the portals');
  // Everything the phone layer lifts is a sheet above the layers those surfaces have on their own.
  for (const name of ['--layer-psyche', '--layer-inspector', '--layer-form', '--layer-drawer', '--layer-phone-chrome']) assert.ok(layers.get(name) < layers.get('--layer-phone-sheet'), name);
});

test('the order the app relies on holds', () => {
  const layers = new Map(scale().map(([name, value]) => [name, Number(value)]));
  const ascending = ['--layer-relationships', '--layer-notice', '--layer-rail', '--layer-toolbar', '--layer-window', '--layer-topbar', '--layer-phone-chrome', '--layer-psyche', '--layer-history-return', '--layer-inspector', '--layer-form', '--layer-drawer', '--layer-tip', '--layer-phone-sheet', '--layer-portals'];
  for (const name of ascending) assert.ok(layers.has(name), name + ' is declared');
  for (let index = 1; index < ascending.length; index++) assert.ok(layers.get(ascending[index - 1]) < layers.get(ascending[index]), ascending[index - 1] + ' is under ' + ascending[index]);
});
