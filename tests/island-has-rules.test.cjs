'use strict';
// Check the generated island stylesheet against the compositions in ui/src/islands (#192, #219).
// A selector inventory establishes CSS coverage. Interaction timings require separate browser runs.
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

// Match complete Tailwind classes. The same :has(>svg) argument styles both
// used and unused button sizes, and px-2 is a prefix of the required px-2.5.
const utilities = new Set(Array.from(built.matchAll(/\.((?:\\.|[\w-])+)/g), m => m[1].replace(/\\(.)/g, '$1')));

test('the islands omit unrendered rail, table, button and input group variants', () => {
  const unused = [
    'has-data-[variant=inset]:bg-sidebar', 'group-has-data-[sidebar=menu-action]/menu-item:pr-8',
    'has-aria-expanded:bg-muted/50', '[&:has([role=checkbox])]:pr-0',
    'has-[>[data-slot=button-group]]:gap-2',
    'has-[select[aria-hidden=true]:last-child]:[&>[data-slot=select-trigger]:last-of-type]:rounded-r-md',
    'has-[>svg]:px-1.5', 'has-[>svg]:px-2', 'has-[>svg]:px-4',
    'has-[>textarea]:h-auto', 'has-[>[data-align=inline-end]]:[&>input]:pr-2',
    'has-[>[data-align=block-start]]:[&>input]:pb-3', 'has-[>[data-align=block-end]]:[&>input]:pt-3',
    'has-[>[data-align=block-end]]:h-auto', 'has-[>[data-align=block-end]]:flex-col',
    'group-has-[>input]/input-group:pt-2.5', 'group-has-[>input]/input-group:pb-2.5',
    'has-[>button]:ml-[-0.45rem]', 'has-[>button]:mr-[-0.45rem]',
    'has-[>kbd]:ml-[-0.35rem]', 'has-[>kbd]:mr-[-0.35rem]',
  ];
  assert.deepEqual(unused.filter(name => utilities.has(name)), []);
});

test('the islands retain icon sizing, composer layout, search focus and conditional controls', () => {
  const required = [
    'has-[>svg]:px-2.5', 'has-[>svg]:px-3', 'has-[>svg]:p-0',
    'has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr]', 'has-[>svg]:gap-x-3',
    'has-[>[data-align=inline-start]]:[&>input]:pl-2',
    'has-[>[data-align=block-start]]:h-auto', 'has-[>[data-align=block-start]]:flex-col',
    'has-data-[slot=card-action]:grid-cols-[1fr_auto]', 'has-[select:disabled]:opacity-50',
    'has-[[data-slot][aria-invalid=true]]:border-destructive',
    'has-[[data-slot][aria-invalid=true]]:ring-destructive/20', 'dark:has-[[data-slot][aria-invalid=true]]:ring-destructive/40',
    ...['border-ring', 'ring-[3px]', 'ring-ring/50', 'outline-2', '-outline-offset-2', 'outline-solid',
      'outline-[color:var(--primary-hi,var(--primary))]'].map(rule => 'has-[[data-slot=input-group-control]:focus-visible]:' + rule),
  ];
  assert.deepEqual(required.filter(name => !utilities.has(name)), []);
  assert.ok(hasArguments.includes('#needBtn:not([hidden]),#stopBtn[data-stopped=true]'), 'narrow header collision rule');
});
