'use strict';
// prefers-contrast: more has to reach the text tokens wherever they are set. Two rules once left it dead: a later,
// equally specific :root block set the same tokens again, and body.atlas-enhanced (nearer to every element than :root)
// set them again with a more-contrast rule that left one out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, match => ' '.repeat(match.length));
const page = strip([...read('dist/index.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n'));
const atlas = strip(read('dist/atlas.css'));
const names = block => [...block.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(match => match[1]);
const more = /@media\s*\(prefers-contrast:\s*more\)\s*\{/g;
// The body of the rule for `selector` inside the first more-contrast block of `css`, and where that block starts.
function moreRule(css, selector) {
  for (const match of css.matchAll(more)) {
    const rule = css.slice(match.index + match[0].length).match(new RegExp('^\\s*' + selector.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}'));
    if (rule) return {at: match.index, tokens: names(rule[1])};
  }
  return null;
}

test('the page\'s more-contrast rule comes after every :root block that sets one of its tokens', () => {
  const rule = moreRule(page, ':root');
  assert.ok(rule, 'the rule is there');
  assert.deepEqual(rule.tokens.sort(), ['--border', '--border-strong', '--muted-foreground', '--subtle']);
  const blocks = [...page.matchAll(/(^|\})\s*:root\s*\{([^}]*)\}/g)].map(match => ({at: match.index, tokens: names(match[2])})).filter(block => block.at !== rule.at);
  assert.ok(blocks.length >= 3, 'the :root blocks were read: ' + blocks.length);
  const later = blocks.filter(block => block.at > rule.at && block.tokens.some(token => rule.tokens.includes(token)));
  assert.deepEqual(later.map(block => block.tokens.filter(token => rule.tokens.includes(token))), [], 'a later :root block sets these again and wins');
});

test('the chrome\'s more-contrast rule raises every token the chrome sets that the page\'s rule raises', () => {
  const base = atlas.match(/(^|\})\s*body\.atlas-enhanced\s*\{([^}]*)\}/);
  assert.ok(base, 'body.atlas-enhanced sets its tokens');
  const rule = moreRule(atlas, 'body.atlas-enhanced');
  assert.ok(rule, 'and has a more-contrast rule');
  const raised = moreRule(page, ':root').tokens.filter(token => names(base[2]).includes(token));
  assert.deepEqual(raised.sort(), ['--border', '--border-strong', '--muted-foreground', '--subtle'], 'the chrome sets all four again');
  assert.deepEqual(raised.filter(token => !rule.tokens.includes(token)), [], 'left at its everyday value under more contrast');
});

test('the islands raise the same text tokens', () => {
  const tokens = strip(read('ui/src/styles/tokens.css'));
  const rule = moreRule(tokens, '.compass-ui');
  assert.ok(rule, 'the island tokens have a more-contrast rule');
  for (const token of ['--border', '--muted-foreground', '--subtle']) assert.ok(rule.tokens.includes(token), token);
});
