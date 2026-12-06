'use strict';
// The 2D-only restriction (AGENTS.md invariant 7) must keep catching spatial rendering in the shadcn/ui
// bundle and its authored source, while setting aside tailwind-merge's inert class-group table.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const checker = path.join(__dirname, '..', 'scripts', 'check-source.mjs');

function spatialFailures(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-2d-'));
  try {
    const all = { 'dist/index.html': '<!doctype html><html lang="en"><head><title>t</title></head><body></body></html>', ...files };
    for (const [name, body] of Object.entries(all)) {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      fs.writeFileSync(path.join(root, name), body);
    }
    const run = spawnSync(process.execPath, [checker, '--root', root], { encoding: 'utf8' });
    return (run.stdout + run.stderr).split('\n').filter(line => line.includes('2D-only presentation restriction'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const classTable = 'backface:[{backface:[`hidden`,`visible`]}],perspective:[{perspective:[h,P,N]}],"perspective-origin":[{"perspective-origin":x()}]';

test('tailwind-merge class-group table in the ui bundle is not spatial rendering', () => {
  assert.deepEqual(spatialFailures({ 'dist/ui/kit.js': `const t={${classTable}};` }), []);
});

test('the class-group exemption applies only to generated dist/ui scripts', () => {
  const failures = spatialFailures({ 'dist/other.js': `const t={${classTable}};` });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^- dist\/other\.js: /);
});

test('real spatial rendering in the ui bundle still fails', () => {
  for (const body of [
    'el.style.transform=`translate3d(${x}px, 0, 0)`;',
    'const s={perspective:"600px"};',
    'const s={transformStyle:"flat"};x.style.cssText="transform-style: preserve-3d";',
    'canvas.getContext("webgl2");',
  ]) {
    const failures = spatialFailures({ 'dist/ui/kit.js': `const t={${classTable}};${body}` });
    assert.equal(failures.length, 1, body);
    assert.match(failures[0], /dist\/ui\/kit\.js/);
  }
});

test('spatial rendering in authored ui/src fails before it is ever built', () => {
  const failures = spatialFailures({ 'ui/src/kit/card.tsx': 'export const s = { transform: "rotateX(20deg)" };' });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /ui\/src\/kit\/card\.tsx/);
});
