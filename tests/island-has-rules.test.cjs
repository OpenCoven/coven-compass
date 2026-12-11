'use strict';
// Every :has() rule in the page is checked again on the DOM mutations that might change its match, so the islands'
// stylesheet carries only the :has() rules a rendered island needs. Field's :has() states match no form part, and
// generating them made opening a mission at 128 Projects about 30–50 ms slower (#192; ui/src/islands/islands.css).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const built = fs.readFileSync(path.join(__dirname, '..', 'dist/ui/islands.css'), 'utf8');
const hasArguments = [...built.matchAll(/:has\(([^{]*?)\)(?=[^)]*\{|[ >:,.])/g)].map(match => match[1]);

test('the islands\' stylesheet has its :has() rules', () => {
  assert.ok(hasArguments.length >= 20, 'the :has() rules were read: ' + hasArguments.length);
});

test('no :has() rule in the islands\' stylesheet is one of Field\'s states', () => {
  const field = /data-slot=(?:field|field-content|checkbox-group|radio-group)\b|data-state=checked|data-orientation=horizontal/;
  assert.deepEqual(hasArguments.filter(argument => field.test(argument)), []);
});
