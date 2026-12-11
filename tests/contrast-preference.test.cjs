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

// Without the more-contrast preference, subtle text in the islands is the chrome's own subtle ink (Val, 2026-12-11),
// and it reads at 4.5:1 on every island fill. A translucent fill is laid over the card it is used on; the rest are
// laid over the island background. (With the preference each side keeps its own raised value.)
test('island subtle text is the chrome\'s value and reaches 4.5:1 on every island fill', () => {
  const declared = (css, selector) => {
    // Every top-level rule for exactly this selector, in source order, so a later block wins as it does in the page.
    const plain = css.replace(/@media[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    const rules = [...plain.matchAll(new RegExp('(^|\\})\\s*' + selector.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'g'))];
    assert.ok(rules.length, selector + ' is declared');
    return Object.fromEntries(rules.flatMap(rule => [...rule[2].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(match => [match[1], match[2].trim()])));
  };
  const island = declared(strip(read('ui/src/styles/tokens.css')), '.compass-ui');
  const chrome = declared(atlas, 'body.atlas-enhanced');
  const colour = value => {
    let match = value.match(/^#([0-9a-f]{6})$/i);
    if (match) return [0, 2, 4].map(index => parseInt(match[1].slice(index, index + 2), 16)).concat(1);
    match = value.match(/^rgba?\(([^)]+)\)$/);
    assert.ok(match, 'a colour: ' + value);
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  };
  assert.deepEqual(colour(island['--subtle']), colour(chrome['--subtle']), 'the islands and the chrome draw the same subtle ink');
  const over = (top, under) => [0, 1, 2].map(index => top[index] * top[3] + under[index] * (1 - top[3])).concat(1);
  const luminance = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const background = colour(island['--background']);
  const fills = ['--background', '--card', '--popover', '--secondary', '--muted', '--accent', '--sidebar', '--sidebar-accent', '--primary-soft'];
  const low = fills.map(fill => {
    const under = fill === '--primary-soft' ? over(colour(island['--card']), background) : background;
    const shown = over(colour(island[fill]), under);
    return {fill, ratio: ratio(over(colour(island['--subtle']), shown), shown)};
  }).filter(pair => pair.ratio < 4.5);
  assert.deepEqual(low.map(pair => `${pair.fill} ${pair.ratio.toFixed(2)}`), [], 'subtle text below 4.5:1');
});
