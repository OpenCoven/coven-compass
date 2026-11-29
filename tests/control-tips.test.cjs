const test = require('node:test');
const assert = require('node:assert/strict');
const {place, labelFor, hasVisibleLabel, TARGETS} = require('../dist/control-tips.js');

const view = {width: 1000, height: 700};
const rect = (left, top, width = 36, height = 36) => ({left, top, width, height, right: left + width, bottom: top + height});

test('a tip opens toward the middle of the screen, centered on its control', () => {
  assert.deepEqual(place(rect(482, 10), {width: 80, height: 24}, view), {x: 460, y: 54, side: 'below'});
  // A camera control above the timeline opens upward instead of covering the timeline.
  assert.deepEqual(place(rect(482, 560), {width: 80, height: 24}, view), {x: 460, y: 528, side: 'above'});
  assert.deepEqual(place(rect(482, 650), {width: 80, height: 24}, view), {x: 460, y: 618, side: 'above'});
});

test('a tip in the lower half flips below when there is no room above', () => {
  assert.equal(place(rect(482, 220, 36, 36), {width: 80, height: 240}, {width: 1000, height: 520}).side, 'below');
});

test('a tip stays inside the viewport at either side', () => {
  assert.equal(place(rect(0, 10), {width: 120, height: 24}, view).x, 8);
  assert.equal(place(rect(980, 10, 20), {width: 120, height: 24}, view).x, 1000 - 8 - 120);
});

function el(attrs, spans = []) {
  return {getAttribute: k => (k in attrs ? attrs[k] : null), querySelectorAll: () => spans};
}
const span = (textContent, offsetWidth = 40, offsetHeight = 14) => ({textContent, offsetWidth, offsetHeight});

test('the tip repeats the accessible name, falling back to a parked or native title', () => {
  assert.equal(labelFor(el({'aria-label': 'Zoom in', title: 'Ignored'})), 'Zoom in');
  assert.equal(labelFor(el({'data-tip-title': 'Fit the map'})), 'Fit the map');
  assert.equal(labelFor(el({title: ' Lock the map '})), 'Lock the map');
  assert.equal(labelFor(el({})), '');
});

test('only controls without a visible text label get a tip', () => {
  assert.equal(hasVisibleLabel(el({}, [])), false, 'an icon alone');
  assert.equal(hasVisibleLabel(el({}, [span('Inbox', 1, 1), span('3', 16)])), false, 'a visually hidden name and a count');
  assert.equal(hasVisibleLabel(el({}, [span('Projects', 0, 0)])), false, 'a label hidden by layout');
  assert.equal(hasVisibleLabel(el({}, [span('Projects')])), true, 'a shown label');
  assert.equal(hasVisibleLabel(el({}, [span('Stopped · Resume')])), true);
});

test('the stop control and the camera dock are covered', () => {
  for (const id of ['#stopBtn', '#needBtn', '#atlasCameraDock button', '#workspaceTools > summary']) assert.ok(TARGETS.includes(id), id);
});
