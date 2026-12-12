// Responsive and accessibility behaviour that crosses surfaces: the text size setting reaches island text, more
// contrast raises muted text, nothing moves under reduced motion, the phone dock has one item pattern, and an island
// sheet keeps clear of the safe-area inset.
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

const PROJECT = '?display=map#/project/psyche-build';
const MISSION = '#/project/coven-cave/mission/m-2?view=agents&detail=side';
const SIZES = [[1440, 900], [390, 844], [844, 390]];

async function withPage(width, height, path, run, {fs, contrast, motion = 'reduce'} = {}) {
  const touch = width < 1000;
  const context = await browser.newContext({viewport: {width, height}, hasTouch: touch, reducedMotion: motion, ...(contrast ? {contrast} : {})});
  if (fs) await context.addInitScript(value => { try { localStorage.setItem('coven-compass-fs', value); } catch {} }, String(fs));
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL(path, base).href);
    await page.locator(path.includes('scenario=') ? '#projectionTitle' : '#atlasHeader').waitFor();
    await run(page, touch, context);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png')}) : null;
const activate = (control, touch) => touch ? control.tap() : control.click();
const fontSize = (page, selector) => page.locator(selector).first().evaluate(node => parseFloat(getComputedStyle(node).fontSize));
// The text scale in force: the app sets --fs on the root element once the setting leaves 100%.
const scale = page => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs').trim() || '1');
const near = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not within ${tolerance} of ${expected}`);
const openKey = async (page, touch) => { await activate(page.locator('#workspaceTools > summary'), touch); await activate(page.locator('#keyBtn'), touch); await page.locator('#mapKey').waitFor(); };
const openPsyche = async (page, touch) => { await activate(page.getByRole('button', {name: /Psyche/}).first(), touch); await page.locator('#tabChat').waitFor(); };

// Island text on each page, by what opens it. Every one is drawn by an island (ui/src/islands).
const ISLAND_TEXT = [
  [PROJECT, null, ['#atlasProject', '#reader-view-map .reader-view-label', '#stopTxt', '#workspaceTools > summary', '#approvalPriorityStatus', '#approvalPriorityTitle', '#approvalPriorityUser']],
  [PROJECT, openPsyche, ['#tabChat', '#tabNeeds', '#tabNeedsN', '#tabProject', '#tabFams']],
  [PROJECT, openKey, ['#keyTitle', '#mapKey [role="tab"]', '#key-panel-map h3']],
  [PROJECT, (page, touch) => activate(page.locator('#atlasMissions'), touch).then(() => page.locator('#atlasMissionsTitle').waitFor()), ['#atlasMissionsTitle', '#atlasMissionCreate', '#atlasMissionCount']],
  [PROJECT, (page, touch) => activate(page.locator('#viewProjectEvidence'), touch).then(() => page.locator('#projectEvidenceTitle').waitFor()), ['#projectEvidenceTitle', '#projectEvidenceSource']],
  [PROJECT, (page, touch) => activate(page.locator('#approvalPriority'), touch).then(() => page.locator('#approvalHeading').waitFor()), ['#approvalHeading', '#approvalSource', '#approvalFacts dt', '#approvalFacts dd']],
  [MISSION, null, ['#mission-tab-brief', '#mission-tab-council .council-count', '.mission-stepper']],
];

test('island text follows the text size setting', async () => {
  for (const [path, open, selectors] of ISLAND_TEXT) {
    const sizes = {};
    for (const fs of [1, 1.3]) {
      await withPage(1440, 900, path, async (page, touch) => {
        assert.equal(await scale(page), String(fs));
        if (open) await open(page, touch);
        for (const selector of selectors) {
          assert.ok(await page.locator(selector).first().evaluate(node => !!node.closest('.compass-ui, #compassPortals')), selector + ' is island text');
          (sizes[selector] ||= {})[fs] = await fontSize(page, selector);
        }
      }, {fs});
    }
    for (const selector of selectors) near(sizes[selector][1.3] / sizes[selector][1], 1.3, 0.005, `${selector} at 130%`);
  }
});

test('the Map key\'s Larger text step resizes island text around it at once', () => withPage(1440, 900, PROJECT, async (page, touch) => {
  const before = {header: await fontSize(page, '#atlasProject'), bar: await fontSize(page, '#approvalPriorityTitle')};
  await openKey(page, touch);
  await page.locator('#mapKey').getByRole('tab', {name: 'Controls'}).click();
  const title = await fontSize(page, '#keyTitle');
  await page.locator('#fsUp').click();
  assert.equal(await scale(page), '1.05');
  near(await fontSize(page, '#atlasProject') / before.header, 1.05, 0.005, 'the header');
  near(await fontSize(page, '#approvalPriorityTitle') / before.bar, 1.05, 0.005, 'the approval bar');
  near(await fontSize(page, '#keyTitle') / title, 1.05, 0.005, 'the key itself');
  await page.locator('#fsDown').click();
  near(await fontSize(page, '#atlasProject'), before.header, 0.01, 'and back');
}));

// Island text whose box hides part of it without an ellipsis, and controls that reach past the viewport.
const cutOff = page => page.evaluate(() => {
  const name = el => el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].filter(c => !/[:\[\]/!()]/.test(c)).slice(0, 2).join('.');
  const shown = el => el.getClientRects().length && (!el.checkVisibility || el.checkVisibility()) && getComputedStyle(el).visibility === 'visible';
  const problems = [], inked = [];
  // Where an element's own text is drawn: the box of its text nodes, not of the element.
  const ink = el => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      for (const box of range.getClientRects()) { if (box.width < 1 || box.height < 1) continue; left = Math.min(left, box.left); top = Math.min(top, box.top); right = Math.max(right, box.right); bottom = Math.max(bottom, box.bottom); }
    }
    return right > left ? {left, top, right, bottom} : null;
  };
  for (const el of document.querySelectorAll('.compass-ui *, #compassPortals *')) {
    if (!shown(el) || ![...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) continue;
    const style = getComputedStyle(el), size = el.getBoundingClientRect();
    if (el.closest('.sr-only, .sr')) continue; // text kept for screen readers only
    // Shown, with text, and no room at all: squeezed out by its neighbours, which no ellipsis can show.
    if (size.width <= 1 && size.height > 1 && el.scrollWidth > 1 && style.overflowX !== 'visible') problems.push(`${name(el)} has no room for any of its text`);
    if (size.width <= 1 || size.height <= 1) continue;
    const drawn = ink(el);
    // An element that clips its own text draws none of it past its own edge.
    if (drawn && style.overflowX !== 'visible') { drawn.left = Math.max(drawn.left, size.left); drawn.right = Math.min(drawn.right, size.right); }
    if (drawn && drawn.right - drawn.left >= 1 && style.opacity !== '0') {
      // Text that sits outside a box that clips or scrolls sideways is out of sight. A strip that scrolls may hold
      // more than it shows only if it says so (data-more, ui/src/islands/psyche-rail.tsx) or shows a scrollbar; a
      // panel that scrolls down is how long content is meant to be read, so only the sideways axis counts.
      for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
        const at = getComputedStyle(box);
        if (at.overflowX === 'visible' && at.overflowY === 'visible') continue;
        const edge = box.getBoundingClientRect();
        // Text scrolled out of a panel's top or bottom is not drawn there: only what is in view is compared below.
        if (at.overflowY !== 'visible') { drawn.top = Math.max(drawn.top, edge.top); drawn.bottom = Math.min(drawn.bottom, edge.bottom); if (drawn.bottom - drawn.top < 1) { drawn.right = drawn.left; break; } }
        if (at.overflowX === 'visible') continue;
        const told = (box.dataset.more && box.dataset.more !== 'none') || (/auto|scroll/.test(at.overflowX) && at.scrollbarWidth !== 'none' && box.offsetHeight > box.clientHeight + 1);
        const out = Math.max(edge.left - drawn.left, drawn.right - edge.right);
        // An ellipsis is the box's own sign that its line goes on.
        if (out > 1 && !told && at.textOverflow !== 'ellipsis') problems.push(`${name(el)} has ${Math.round(out)}px of its text outside ${name(box)}, which gives no sign of more`);
        drawn.left = Math.max(drawn.left, edge.left); drawn.right = Math.min(drawn.right, edge.right);
        if (drawn.right - drawn.left < 1) break;
      }
      if (drawn.right - drawn.left >= 1) inked.push([el, drawn]);
    }
    if (['hidden', 'clip'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1 && !/\d/.test(style.webkitLineClamp || '')) problems.push(`${name(el)} hides ${el.scrollHeight - el.clientHeight}px of its text`);
    if (['hidden', 'clip'].includes(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) problems.push(`${name(el)} cuts ${el.scrollWidth - el.clientWidth}px off its text`);
  }
  for (const el of document.querySelectorAll('#atlasHeader :is(button, summary, [role="tab"]), .mission-header :is(button, [role="tab"])')) {
    if (!shown(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) problems.push(`${name(el)} reaches off screen (${Math.round(box.left)} to ${Math.round(box.right)})`);
  }
  if (document.documentElement.scrollWidth > innerWidth) problems.push(`the page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);
  // Text drawn over other text: two runs that share more than a sliver of the screen, neither inside the other's
  // element, and neither covered by something opaque in front of it (a dialog over the page behind it).
  const top = (el, box) => { const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2); return !!hit && (hit === el || el.contains(hit) || hit.contains(el)); };
  for (let a = 0; a < inked.length; a++) for (let b = a + 1; b < inked.length; b++) {
    const [one, p] = inked[a], [two, q] = inked[b];
    const across = Math.min(p.right, q.right) - Math.max(p.left, q.left), down = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (across <= 2 || down <= 2 || one.contains(two) || two.contains(one)) continue;
    if (top(one, p) && top(two, q)) problems.push(`${name(one)} and ${name(two)} draw their text over each other (${Math.round(across)}px by ${Math.round(down)}px)`);
  }
  return problems;
});

test('at the largest text size no island text is cut off and no header control leaves the screen', async () => {
  for (const [width, height] of SIZES) {
    for (const [path, open] of [[PROJECT, null], [MISSION, null], [PROJECT, openPsyche], [PROJECT, openKey]]) {
      await withPage(width, height, path, async (page, touch) => {
        assert.equal(await scale(page), '1.35');
        if (open) await open(page, touch);
        // Measure what is drawn: a strip that scrolls says so (data-more) from a ResizeObserver, which runs in the
        // frame after a surface opens, before it is painted. A read in the same task as the open sees the strip's
        // new size with the old sign (the Psyche tabs at 135%: 71px over, data-more="none"; once painted, "end").
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal((await cutOff(page)).join('; '), '', `${width}x${height} ${path}${open ? ' ' + open.name : ''}`);
        if (path === PROJECT && !open) await shot(page, `text-135-${width}x${height}`);
      }, {fs: 1.35});
    }
  }
});

const luminance = colour => { const [r, g, b] = colour.match(/[\d.]+/g).slice(0, 3).map(value => { const v = value / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// The colours text takes from the tokens, as the browser resolves them in the app and inside an island.
const inks = page => page.evaluate(() => {
  const read = (host, token) => { const probe = document.createElement('span'); probe.style.color = `var(${token})`; host.append(probe); const colour = getComputedStyle(probe).color; probe.remove(); return colour; };
  const island = document.querySelector('#atlasHeader .compass-ui, .compass-ui');
  const fill = (host, token) => { const probe = document.createElement('span'); probe.style.backgroundColor = `var(${token})`; host.append(probe); const colour = getComputedStyle(probe).backgroundColor; probe.remove(); return colour; };
  return {
    app: {foreground: read(document.body, '--foreground'), muted: read(document.body, '--muted-foreground'), subtle: read(document.body, '--subtle'), card: fill(document.body, '--card')},
    island: {foreground: read(island, '--foreground'), muted: read(island, '--muted-foreground'), subtle: read(island, '--subtle'), card: fill(island, '--card')},
    enhanced: document.body.classList.contains('atlas-enhanced'),
  };
});

test('more contrast raises muted and subtle text in the app and in the islands, and keeps their order', async () => {
  const seen = {};
  for (const contrast of ['no-preference', 'more']) {
    await withPage(1440, 900, PROJECT, async page => {
      assert.equal(await page.evaluate(() => matchMedia('(prefers-contrast: more)').matches), contrast === 'more', 'the preference is emulated');
      seen[contrast] = await inks(page);
      assert.ok(seen[contrast].enhanced, 'the chrome is loaded');
    }, {contrast});
  }
  for (const scope of ['app', 'island']) {
    const plain = seen['no-preference'][scope], more = seen.more[scope];
    for (const ink of ['muted', 'subtle']) {
      assert.ok(ratio(more[ink], more.card) > ratio(plain[ink], plain.card) + 1, `${scope} ${ink} text gains contrast: ${ratio(plain[ink], plain.card).toFixed(2)} to ${ratio(more[ink], more.card).toFixed(2)}`);
      assert.ok(ratio(more[ink], more.card) >= 7, `${scope} ${ink} text reaches 7:1 on a card with more contrast`);
      assert.ok(ratio(plain[ink], plain.card) >= 4.5, `${scope} ${ink} text reaches 4.5:1 on a card without`);
    }
    for (const mode of [plain, more]) {
      assert.ok(luminance(mode.foreground) > luminance(mode.muted), `${scope}: foreground is brighter than muted`);
      assert.ok(luminance(mode.muted) > luminance(mode.subtle), `${scope}: muted is brighter than subtle`);
    }
  }
  assert.equal(seen.more.app.muted, 'rgb(201, 200, 210)', 'the app\'s muted text takes the value its more-contrast rule names');
  assert.equal(seen.more.island.muted, seen.more.app.muted, 'and the islands agree with it');
});

test('more contrast also applies on the page without the chrome', () => withPage(1440, 900, '?source=fixture&scenario=does-not-exist', async page => {
  const seen = await inks(page);
  assert.equal(seen.enhanced, false, 'this page does not load the chrome');
  assert.equal(seen.app.muted, 'rgb(201, 200, 210)');
  assert.ok(luminance(seen.app.muted) > luminance(seen.app.subtle));
}, {contrast: 'more'}));

// What moves in the 300ms after an action: a running animation, or a transition of place, size or opacity.
// A colour that fades is not movement.
const movement = page => page.evaluate(async () => {
  const seen = new Set(), until = performance.now() + 300;
  const still = /^(?:color|background-color|border-.*color|outline-color|fill|stroke|box-shadow|text-decoration-color|visibility)$/;
  while (performance.now() < until) {
    for (const animation of document.getAnimations()) {
      if (animation.playState !== 'running') continue;
      const duration = Number(animation.effect?.getComputedTiming?.().duration) || 0;
      if (duration <= 20) continue;
      const target = animation.effect?.target, where = target ? (target.id ? '#' + target.id : target.tagName.toLowerCase() + '.' + [...target.classList].slice(0, 2).join('.')) : '?';
      if (animation.transitionProperty) { if (!still.test(animation.transitionProperty)) seen.add(`${where} transitions ${animation.transitionProperty} over ${duration}ms`); }
      else if (animation.effect?.getComputedTiming().iterations === Infinity && !target?.closest('#compassPortals, #empty, #psyche, #inspect, #atlasSidebar, #atlasMissionBrowser')) continue; // the map's own ambient loops are not part of opening a surface
      else seen.add(`${where} animates ${animation.animationName || 'unnamed'} over ${duration}ms`);
    }
    await new Promise(next => requestAnimationFrame(next));
  }
  return [...seen];
});

test('with reduced motion nothing moves when a surface opens', async () => {
  const SURFACES = {
    'New mission': async (page, touch) => { await activate(page.locator(touch ? '#atlasMobileMissions' : '#atlasMissions'), touch); await activate(page.locator('#atlasMissionCreate'), touch); },
    'Missions': (page, touch) => activate(page.locator(touch ? '#atlasMobileMissions' : '#atlasMissions'), touch),
    'Project evidence': (page, touch) => activate(page.locator('#viewProjectEvidence'), touch),
    'Map key': async (page, touch) => { await activate(page.locator('#workspaceTools > summary'), touch); await activate(page.locator('#keyBtn'), touch); },
    'Approval': (page, touch) => activate(page.locator('#approvalPriority'), touch),
    'Psyche': (page, touch) => activate(page.getByRole('button', {name: /Psyche/}).first(), touch),
    'Seal lab': (page, touch) => activate(page.locator('#atlasLab'), touch),
  };
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const [name, open] of Object.entries(SURFACES)) {
      await withPage(width, height, PROJECT, async (page, touch) => {
        assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
        await open(page, touch);
        assert.deepEqual(await movement(page), [], `${name} at ${width}x${height}`);
      });
    }
  }
});

// Every item in the phone dock, as drawn.
const rgb = hex => `rgb(${[1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
const dockItems = page => page.locator('.atlas-mobile-views').evaluate(nav => [...nav.querySelectorAll('button, [role="tab"]')].filter(item => item.getClientRects().length).map(item => {
  const style = getComputedStyle(item), box = item.getBoundingClientRect(), icon = item.querySelector('svg'), label = item.querySelector('.reader-mobile-tool-label, .reader-view-label');
  const labelBox = label && label.getClientRects().length ? label.getBoundingClientRect() : null, iconBox = icon ? icon.getBoundingClientRect() : null;
  return {
    id: item.id, name: item.getAttribute('aria-label') || item.textContent.trim(), on: ['aria-pressed', 'aria-selected', 'aria-expanded'].some(state => item.getAttribute(state) === 'true'),
    left: box.left, right: box.right, top: box.top, height: box.height, width: box.width,
    accent: style.getPropertyValue('--view-accent').trim(), radius: style.borderTopLeftRadius, font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily.split(',')[0]}`, colour: style.color, fill: style.backgroundColor, border: style.borderTopColor, shadow: style.boxShadow,
    icon: iconBox ? [Math.round(iconBox.width), Math.round(iconBox.height)] : null, label: labelBox ? label.textContent.trim() : null,
    iconTop: iconBox?.top,
    verticalFit: [iconBox, labelBox].every(rect => !rect || (rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5)),
    stacked: !!(labelBox && iconBox && labelBox.top >= iconBox.bottom - 1), beside: !!(labelBox && iconBox && labelBox.left >= iconBox.right - 1),
    fits: item.scrollWidth <= item.clientWidth + 1 && (!labelBox || (labelBox.left >= box.left - 0.5 && labelBox.right <= box.right + 0.5)),
    // What is drawn, not only the boxes: the name's own text and the icon both stay inside the item.
    inside: [label && labelBox ? (() => { const range = document.createRange(); range.selectNodeContents(label); return range.getBoundingClientRect(); })() : null, iconBox].every(drawn => !drawn || (drawn.left >= box.left - 0.5 && drawn.right <= box.right + 0.5 && drawn.top >= box.top - 0.5 && drawn.bottom <= box.bottom + 0.5)),
  };
}));

test('every item in the phone dock follows one pattern', async () => {
  for (const [width, height, path, count, form] of [[390, 844, PROJECT, 9, 'stacked'], [390, 844, '?display=table#/project/psyche-build', 8, 'stacked'], [390, 844, '#/coven', 9, 'stacked'], [375, 812, PROJECT, 9, 'stacked'], [360, 780, PROJECT, 9, 'stacked'], [320, 640, PROJECT, 9, 'stacked'], [700, 900, PROJECT, 5, 'beside'], [844, 390, PROJECT, 4, 'beside'],
    // Landscape phones under 760px: five items in a dock that has under half the screen.
    [667, 375, PROJECT, 5, 'stacked'], [667, 375, '#/coven', 5, 'stacked'], [640, 360, PROJECT, 5, 'stacked'], [740, 360, PROJECT, 5, 'stacked'], [600, 340, '#/coven', 5, 'stacked']]) {
    await withPage(width, height, path, async (page, touch) => {
      const nav = page.locator('.atlas-mobile-views');
      await nav.waitFor();
      await page.locator('#atlasMobileMap .reader-mobile-tool-icon').waitFor();
      const items = await dockItems(page), where = `${width}x${height} ${path}`;
      assert.equal(items.length, count, where + ': ' + items.map(item => item.id).join(' '));
      assert.ok((await nav.boundingBox()).height <= 56, where + ': one row');
      const one = (key, list = items) => { const values = [...new Set(list.map(item => JSON.stringify(item[key])))]; assert.equal(values.length, 1, `${where}: one ${key}, found ${values.join(' and ')}`); return JSON.parse(values[0]); };
      // One size of item, one corner, one type, one icon size.
      assert.equal(one('height'), 44);
      assert.equal(one('top'), items[0].top);
      one('radius'); one('font'); assert.deepEqual(one('icon'), [16, 16]);
      // One look for what is off and one for what is on, whether it is pressed, selected or open.
      const on = items.filter(item => item.on), off = items.filter(item => !item.on);
      assert.ok(off.length >= 3, where);
      assert.equal(one('fill', off), 'rgba(0, 0, 0, 0)'); one('colour', off); assert.equal(one('border'), 'rgba(0, 0, 0, 0)'); assert.equal(one('shadow'), 'none');
      // What is on shares one fill. Its ink is the dock's, except that a view wears its own colour (reader-views.css).
      if (on.length) { assert.notEqual(one('fill', on), 'rgba(0, 0, 0, 0)'); const plain = on.filter(item => !item.accent); if (plain.length) assert.notEqual(one('colour', plain), off[0].colour); }
      for (const item of on.filter(item => item.accent)) assert.equal(item.colour, rgb(item.accent), `${where}: ${item.id} wears its view's colour`);
      assert.equal(on.length, path === '#/coven' || width < 760 ? (width < 600 ? 2 : 1) : 0, where + ': the scope and the view that are on');
      // An icon and a name for each. On a phone only the selected view has room for its name; the other views keep theirs as an accessible name.
      for (const item of items) {
        assert.ok(item.name, where + ': ' + item.id + ' has a name');
        const view = item.id.startsWith('reader-view-'), quiet = width < 360 && ['atlasMobileMissions', 'atlasMobileActivity'].includes(item.id);
        if ((view && !item.on) || quiet) assert.equal(item.label, null, where + ': ' + item.id);
        else { assert.ok(item.label, where + ': ' + item.id + ' shows its name'); assert.ok(item[form], `${where}: ${item.id} is ${form}`); }
        assert.ok(item.fits, `${where}: ${item.id} holds its name`);
        assert.ok(item.inside, `${where}: ${item.id} draws its icon and name inside itself`);
      }
      assert.equal(await nav.evaluate(node => node.scrollWidth - node.clientWidth), 0, where + ': the dock holds its items');
      // Side by side, in order, without overlap.
      for (let index = 1; index < items.length; index++) assert.ok(items[index].left >= items[index - 1].right - 0.5, `${where}: ${items[index].id} starts after ${items[index - 1].id}`);
      await shot(page.locator('#atlasMobileChrome'), `dock-${width}x${height}-${path.replace(/[^a-z]+/g, '-')}`);
      // Camera opens in place and takes the same look as the other items that are on.
      const camera = page.locator('#atlasMobileView');
      if (await camera.isVisible()) {
        assert.equal(await camera.innerText(), 'Camera');
        await activate(camera, touch);
        assert.equal(await camera.getAttribute('aria-expanded'), 'true');
        const open = (await dockItems(page)).filter(item => item.on);
        assert.ok(open.some(item => item.id === 'atlasMobileView'));
        assert.equal(new Set(open.map(item => item.fill)).size, 1, where + ': Camera open has the fill of the other items that are on');
        assert.equal(new Set(open.filter(item => !item.accent).map(item => item.colour)).size, 1, where + ': and the ink of the scope that is on');
        assert.ok(await page.locator('#atlasCameraDock').isVisible());
      }
    });
  }
});

test('the dock\'s Coven button is not left looking selected when the window grows past the Project button', () => withPage(390, 844, '#/coven', async page => {
  await page.locator('#atlasMobileMap .reader-mobile-tool-icon').waitFor();
  const scope = page.locator('#atlasMobileMap');
  assert.equal(await scope.getAttribute('aria-pressed'), 'true', 'on a phone Coven is one of a pair with Project');
  // A phone turned on its side: from 760px there is no Project button in the dock.
  await page.setViewportSize({width: 844, height: 390});
  await page.waitForFunction(() => document.body.dataset.mobileLayout === 'landscape' && !document.getElementById('readerMobileProject')?.getClientRects().length);
  await page.waitForFunction(() => !document.getElementById('atlasMobileMap').hasAttribute('aria-pressed'));
  await page.evaluate(() => { location.hash = '#/project/psyche-build'; });
  await page.waitForFunction(() => document.body.dataset.atlasScope === 'project');
  assert.deepEqual((await dockItems(page)).filter(item => item.on).map(item => item.id), [], 'nothing in the dock is on in a Project');
  assert.equal(await scope.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  // Back on its end, the pair is back and says where the page is.
  await page.setViewportSize({width: 390, height: 844});
  await page.waitForFunction(() => document.getElementById('atlasMobileMap').getAttribute('aria-pressed') === 'false' && document.getElementById('readerMobileProject')?.getAttribute('aria-pressed') === 'true');
}));

test('the dock\'s view tabs still choose the view, by touch and by arrow key', () => withPage(390, 844, PROJECT, async page => {
  await page.locator('#reader-view-table').tap();
  await page.locator('#reader-view-table[aria-selected="true"]').waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.readerDisplay), 'table');
  assert.equal(await page.locator('#reader-view-table .reader-view-label').isVisible(), true);
  assert.equal(await page.locator('#reader-view-map .reader-view-label').isVisible(), false);
  assert.equal(await page.locator('#atlasMobileView').isVisible(), false, 'Camera belongs to the Map view');
  await page.locator('#reader-view-table').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('#reader-view-timeline[aria-selected="true"]').waitFor();
  await page.locator('#reader-view-map').tap();
  await page.locator('#reader-view-map[aria-selected="true"]').waitFor();
  assert.equal(await page.locator('#atlasMobileView').isVisible(), true);
}));

test('an island sheet keeps its controls out of the right safe-area inset', () => withPage(844, 390, PROJECT, async (page, touch, context) => {
  await activate(page.locator('#viewProjectEvidence'), touch);
  const sheet = page.locator('#projectEvidence');
  await sheet.waitFor();
  assert.equal(await sheet.getAttribute('data-slot'), 'sheet-content', 'at this width Project evidence is a sheet');
  // The sheet's own padding reads the inset, in both engines.
  assert.ok(await sheet.evaluate(node => [...document.styleSheets].some(sheet => { try { return [...sheet.cssRules].some(function match(rule) { return rule.cssRules?.length && !rule.selectorText ? [...rule.cssRules].some(match) : !!rule.selectorText && /env\(safe-area-inset-right\)/.test(rule.style?.paddingRight || '') && node.matches(rule.selectorText); }); } catch { return false; } })), 'a rule that matches the sheet pads it by the right inset');
  assert.equal(await sheet.evaluate(node => getComputedStyle(node).paddingRight), '0px', 'which is nothing without a notch');
  if (engine !== 'chromium') return; // only Chromium can emulate an inset
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 0, right: 47, bottom: 21, left: 47, topMax: 0, rightMax: 47, bottomMax: 21, leftMax: 47}});
  await page.waitForFunction(() => getComputedStyle(document.getElementById('projectEvidence')).paddingRight === '47px');
  for (const selector of ['#closeProjectEvidence', '#projectEvidenceTitle', '#projectEvidenceBlockers summary']) {
    const box = await page.locator(selector).first().boundingBox();
    assert.ok(box.x + box.width <= 844 - 47 + 0.5, `${selector} ends at ${box.x + box.width}`);
  }
  await shot(page, 'evidence-sheet-right-inset');
}));

test('dock labels follow text size within each item and retain their accessible names', async () => {
  for (const width of [320, 375, 390, 430, 560, 599, 600, 759]) {
    for (const height of [844, Math.min(width - 20, 390)]) {
      await withPage(width, height, PROJECT, async page => {
        const dock = page.locator('.atlas-mobile-views');
        await dock.waitFor();
        await page.evaluate(() => document.fonts.ready);
        const measure = () => dock.evaluate(nav => [...nav.querySelectorAll('button, [role="tab"]')].filter(b => b.offsetWidth).map(b => {
          const label = b.querySelector('.reader-mobile-tool-label, .reader-view-label');
          const style = label && getComputedStyle(label);
          return {id: b.id, width: b.offsetWidth, height: b.offsetHeight,
            size: label?.offsetWidth ? parseFloat(style.fontSize) : 0,
            truncated: !!label && label.scrollWidth > label.clientWidth,
            ellipsis: style?.textOverflow === 'ellipsis' && style.overflow === 'hidden'};
        }));
        const before = await measure(), names = await dock.ariaSnapshot();
        await page.evaluate(() => document.documentElement.style.setProperty('--fs', '0.85'));
        for (const [i, item] of (await measure()).entries()) {
          near(item.size, before[i].size * 0.85, 0.1, item.id + ' at the smallest setting');
        }
        await page.evaluate(() => localStorage.setItem('coven-compass-fs', '1.35'));
        await page.reload();
        await dock.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await scale(page), '1.35');
        assert.equal(await dock.ariaSnapshot(), names);
        const after = await measure(), where = width + 'x' + height;
        assert.deepEqual(after.map(b => b.id), before.map(b => b.id), where);
        assert.ok(after.some((b, i) => b.size > before[i].size), where + ': larger labels');
        for (const [i, item] of after.entries()) {
          const at = where + ' ' + item.id;
          assert.ok(item.height >= 44 && item.width >= Math.min(44, before[i].width), at);
          assert.ok(item.size >= before[i].size, at);
          if (item.size && width > 320) assert.ok(item.size > before[i].size, at + ' scales up');
          if (item.truncated) assert.ok(item.ellipsis, at);
          if (item.size && width >= 430 && height > width) near(item.size, before[i].size * 1.35, 0.1, at);
        }
        const checkAlignment = items => {
          const labeled = items.filter(item => item.label);
          for (const item of items) {
            assert.ok(item.verticalFit, where + ' vertical fit ' + item.id);
            if (item.label) near(item.iconTop, labeled[0].iconTop, 1, where + ' icon alignment ' + item.id);
          }
        };
        const enlarged = await dockItems(page);
        checkAlignment(enlarged);
        for (const item of enlarged) {
          assert.ok(item.name && item.fits, where + ' ' + item.id);
          assert.deepEqual(item.icon, [16, 16]);
        }
        assert.equal(await dock.evaluate(n => n.scrollWidth - n.clientWidth), 0, where);
        if (width >= 560 && width < 600 && height === 390) {
          const stage = await page.locator('#stage').boundingBox();
          assert.ok(stage.y + stage.height <= (await dock.boundingBox()).y, where + ' dock clears the map');
        }
        await shot(dock, 'dock-large-' + where);
        if (width < 600) {
          for (const view of ['timeline', 'compare']) {
            const tab = dock.locator('#reader-view-' + view);
            if (view === 'timeline') await tab.click();
            else await page.keyboard.press('ArrowRight');
            await dock.locator('#reader-view-' + view + '[aria-selected="true"]').waitFor();
            assert.ok(await tab.evaluate(el => document.activeElement === el), where + ' focus ' + view);
            assert.equal(await tab.getAttribute('aria-label'), view === 'timeline' ? 'Timeline' : 'Compare');
            assert.ok(await tab.locator('.reader-view-label').isVisible());
            const items = await dockItems(page);
            checkAlignment(items);
            for (const [i, item] of items.entries()) {
              assert.ok(item.name && item.fits && item.height >= 44, where + ' ' + view + ' ' + item.id);
              assert.equal(item.top, items[0].top);
              if (i) assert.ok(item.left >= items[i - 1].right - 0.5, where + ': separate hit areas');
            }
            assert.equal(await dock.evaluate(n => n.scrollWidth - n.clientWidth), 0, where);
          }
        }
      });
    }
  }
});

test('wrapped mission captions and Project evidence stay reachable above the short dock', async () => {
  for (const [width, height] of [[320, 300], [560, 390], [599, 390]]) {
    await withPage(width, height, PROJECT, async page => {
      await page.evaluate(() => localStorage.setItem('coven-compass-fs', '1.35'));
      await page.reload();
      const evidence = page.locator('#viewProjectEvidence');
      await evidence.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (width < 560) {
        await evidence.evaluate(el => el.scrollIntoView({block: 'start'}));
        await evidence.tap();
        await page.locator('#projectEvidenceTitle').waitFor();
        return;
      }
      const rows = page.locator('#missionCaptions .mission-caption');
      await rows.first().waitFor();
      const bounds = await rows.evaluateAll(nodes => nodes.map(row => ({
        bottom: row.getBoundingClientRect().bottom,
        content: Math.max(...[...row.children].map(child => child.getBoundingClientRect().bottom)),
      })));
      for (const row of bounds) assert.ok(row.content <= row.bottom + 0.5, width + ' caption contains its task count');
      await rows.last().evaluate(el => el.scrollIntoView({block: 'nearest'}));
      const last = await rows.last().boundingBox();
      assert.ok(last.y + last.height <= (await page.locator('#atlasMobileChrome').boundingBox()).y, width + ' last caption above dock');
      await rows.last().tap();
      await page.locator('#missionDetailTitle').waitFor();
    });
  }
});
