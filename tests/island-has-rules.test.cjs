'use strict';
// Every :has() rule in the page is checked again on the DOM mutations that might change its match, so the islands'
// stylesheet carries only the :has() rules a rendered island needs. Field's :has() states match no form part, and
// generating them made opening a mission at 128 Projects about 30–50 ms slower (#192; ui/src/islands/islands.css).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const built = fs.readFileSync(path.join(__dirname, '..', 'dist/ui/islands.css'), 'utf8');
// Each :has() argument up to its own closing parenthesis, nested ones included.
function hasArgumentsOf(css) {
  const out = [];
  for (let at = css.indexOf(':has('); at >= 0; at = css.indexOf(':has(', at + 1)) {
    let depth = 0, end = at + 4;
    for (; end < css.length; end++) {
      if (css[end] === '(') depth++;
      else if (css[end] === ')' && --depth === 0) break;
    }
    out.push(css.slice(at + 5, end));
  }
  return out;
}
const hasArguments = hasArgumentsOf(built);

test('the islands\' stylesheet has its :has() rules', () => {
  assert.ok(hasArguments.length >= 20, 'the :has() rules were read: ' + hasArguments.length);
});

test('no :has() rule in the islands\' stylesheet is one of Field\'s states', () => {
  const field = /data-slot=(?:field|field-content|checkbox-group|radio-group)\]|data-state=checked|data-orientation=horizontal/;
  assert.deepEqual(hasArguments.filter(argument => field.test(argument)), [],
    'a Field state came back; if a part really needs it, drop its @source not inline line in ui/src/islands/islands.css and this check with it');
});

test('a :has() argument is read to its own closing parenthesis', () => {
  assert.deepEqual(hasArgumentsOf('.a:has(:not(.x),[data-state=checked]){}.b:has(>[data-slot=field]){}'), [':not(.x),[data-state=checked]', '>[data-slot=field]']);
});
