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
  const problems = [];
  for (const el of document.querySelectorAll('.compass-ui *, #compassPortals *')) {
    if (!shown(el) || ![...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) continue;
    const style = getComputedStyle(el), size = el.getBoundingClientRect();
    if (size.width <= 1 || size.height <= 1 || el.closest('.sr-only, .sr')) continue; // text kept for screen readers only
    if (['hidden', 'clip'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1 && !/\d/.test(style.webkitLineClamp || '')) problems.push(`${name(el)} hides ${el.scrollHeight - el.clientHeight}px of its text`);
    if (['hidden', 'clip'].includes(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) problems.push(`${name(el)} cuts ${el.scrollWidth - el.clientWidth}px off its text`);
  }
  for (const el of document.querySelectorAll('#atlasHeader :is(button, summary, [role="tab"]), .mission-header :is(button, [role="tab"])')) {
    if (!shown(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) problems.push(`${name(el)} reaches off screen (${Math.round(box.left)} to ${Math.round(box.right)})`);
  }
  if (document.documentElement.scrollWidth > innerWidth) problems.push(`the page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);
  return problems;
});

test('at the largest text size no island text is cut off and no header control leaves the screen', async () => {
  for (const [width, height] of SIZES) {
    for (const [path, open] of [[PROJECT, null], [MISSION, null], [PROJECT, openPsyche], [PROJECT, openKey]]) {
      await withPage(width, height, path, async (page, touch) => {
        assert.equal(await scale(page), '1.35');
        if (open) await open(page, touch);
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
    stacked: !!(labelBox && iconBox && labelBox.top >= iconBox.bottom - 1), beside: !!(labelBox && iconBox && labelBox.left >= iconBox.right - 1),
    fits: item.scrollWidth <= item.clientWidth + 1 && (!labelBox || (labelBox.left >= box.left - 0.5 && labelBox.right <= box.right + 0.5)),
  };
}));

test('every item in the phone dock follows one pattern', async () => {
  for (const [width, height, path, count, form] of [[390, 844, PROJECT, 9, 'stacked'], [390, 844, '?display=table#/project/psyche-build', 8, 'stacked'], [390, 844, '#/coven', 9, 'stacked'], [375, 812, PROJECT, 9, 'stacked'], [360, 780, PROJECT, 9, 'stacked'], [320, 640, PROJECT, 9, 'stacked'], [700, 900, PROJECT, 5, 'beside'], [844, 390, PROJECT, 4, 'beside']]) {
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
      }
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
