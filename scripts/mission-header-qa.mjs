// The mission inspector's header (.mission-header in #inspect) as an island: shadcn Buttons and Tabs around the
// page's own title, state and counts.
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

// The second of two missions in a Project: both neighbours of the stepper are exercised from here.
const MISSION = '#/project/coven-cave/mission/m-2?view=agents&detail=side';
const SIZES = [[1440, 900], [390, 844], [844, 390]];
const VIEWS = ['brief', 'council', 'tasks', 'agents'];

async function withPage(width, height, run, path = MISSION) {
  const touch = width < 1000;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL(path, base).href);
    if (path === MISSION) await page.locator('.mission-header').waitFor();
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const box = locator => locator.boundingBox();
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png')}) : null;
const activate = (control, touch) => touch ? control.tap() : control.click();
const focusKey = page => page.evaluate(() => document.activeElement.dataset.focus || document.activeElement.id);
const control = (page, key) => page.locator(`.mission-header [data-focus="${key}"]`);
const tab = (page, view) => page.locator('#mission-tab-' + view);
// A tab is selected once the tab, the section it labels and the address all say so.
async function selected(page, view) {
  await page.locator(`#mission-tab-${view}[aria-selected="true"]`).waitFor();
  assert.deepEqual(await page.locator('.mission-header [role="tab"]').evaluateAll(tabs => tabs.map(node => [node.id, node.getAttribute('aria-selected'), node.getAttribute('aria-pressed'), node.dataset.state])),
    VIEWS.map(name => ['mission-tab-' + name, String(name === view), String(name === view), name === view ? 'active' : 'inactive']));
  assert.deepEqual(await page.locator('#mission-section').evaluate(node => [node.getAttribute('role'), node.getAttribute('aria-labelledby')]), ['tabpanel', 'mission-tab-' + view]);
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('view'), view);
}
// The header and its tabs are the same elements across redraws: a press is never lost with the element under it.
// The camera fits the map beside the panel a few frames after the inspector opens (30 to 90ms after its header
// appears, measured in WebKit). Read the view once it has held still for thirty frames.
// A view that never holds still fails here, by name, instead of hanging the job.
const settledView = page => page.evaluate(() => new Promise((resolve, reject) => {
  const plan = document.getElementById('plan'), started = performance.now();
  let last = plan.getAttribute('viewBox'), still = 0;
  const tick = () => {
    const now = plan.getAttribute('viewBox'); still = now === last ? still + 1 : 0; last = now;
    if (still >= 30) resolve(now);
    else if (performance.now() - started > 5000) reject(new Error('the map did not hold still for thirty frames within 5s'));
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}));
const keep = page => page.evaluate(() => { window.__header = document.querySelector('.mission-header'); window.__tabs = [...window.__header.querySelectorAll('[role="tab"]')]; });
const kept = page => page.evaluate(() => window.__header === document.querySelector('.mission-header') && window.__header.isConnected && window.__tabs.every((node, index) => node === window.__header.querySelectorAll('[role="tab"]')[index]));

for (const [width, height] of SIZES) {
  test('the header draws its controls with the kit around the page\'s own title and counts at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const header = page.locator('.mission-header');
    assert.equal(await header.evaluate(node => node.tagName + ' in ' + node.parentElement.id + ' first:' + (node === node.parentElement.firstElementChild)), 'HEADER in inspect first:true');
    // Three rows: identity, activity, sections.
    assert.deepEqual(await header.locator(':scope > *').evaluateAll(rows => rows.map(row => row.dataset.slot || row.className)), ['mission-identity', 'mission-activity', 'tabs']);

    // The buttons are shadcn Buttons with the names, titles and focus keys the page gave its own.
    const buttons = [['mission-back', 'All missions', 'All missions'], ['show-card', 'Show card', 'Show card'], ['close-details', 'Close details', 'Close details'], ['previous-mission', 'Previous mission', 'Previous mission · Board cards'], ['next-mission', 'Next mission', 'Next mission']];
    assert.deepEqual(await header.locator('button:not([role="tab"])').evaluateAll(nodes => nodes.map(node => [node.dataset.focus, node.getAttribute('aria-label'), node.title, node.dataset.slot, node.type, !!node.closest('.compass-ui.dark'), !!node.querySelector('svg[aria-hidden]')])),
      buttons.map(([key, label, title]) => [key, label, title, 'button', 'button', true, true]));
    for (const [key, label] of buttons) assert.equal(await header.getByRole('button', {name: label, exact: true}).getAttribute('data-focus'), key);
    const side = touch ? 44 : 28, step = touch ? 44 : 26;
    for (const key of ['mission-back', 'show-card', 'close-details']) assert.deepEqual(await box(control(page, key)).then(at => [at.width, at.height]), [side, side], key);
    for (const key of ['previous-mission', 'next-mission']) assert.deepEqual(await box(control(page, key)).then(at => [at.width, at.height]), [step, step], key);

    // The stepper: where this mission is among those in scope, and who its neighbours are.
    const stepper = header.locator('.mission-stepper');
    assert.deepEqual(await stepper.evaluate(node => [node.getAttribute('role'), node.getAttribute('aria-label'), node.querySelector('span').textContent, node.querySelector('span').getAttribute('aria-hidden')]), ['group', 'Mission 2 of 2', '2 / 2', 'true']);
    assert.deepEqual(await control(page, 'previous-mission').evaluate(node => [node.disabled, node.getAttribute('aria-description')]), [false, 'Board cards']);
    assert.deepEqual(await control(page, 'next-mission').evaluate(node => [node.disabled, node.getAttribute('aria-description')]), [true, null]);
    const row = await box(header.locator('.mission-activity')), group = await box(stepper);
    assert.ok(Math.abs(group.x + group.width - row.x - row.width) <= 1, 'the stepper sits at the row\'s end');

    // The tabs are shadcn Tabs with the ids and the relationships the page's own tab buttons had.
    const list = header.getByRole('tablist', {name: 'Mission sections'});
    assert.deepEqual(await list.evaluate(node => [node.dataset.slot, node.dataset.variant, node.classList.contains('i-view'), node.getAttribute('aria-orientation')]), ['tabs-list', 'line', true, 'horizontal']);
    assert.deepEqual(await list.getByRole('tab').evaluateAll(tabs => tabs.map(node => [node.id, node.dataset.focus, node.dataset.slot, node.getAttribute('aria-controls'), node.firstChild.textContent, node.title])),
      [['mission-tab-brief', 'mission-tab-brief', 'tabs-trigger', 'mission-section', 'Brief', ''], ['mission-tab-council', 'mission-tab-council', 'tabs-trigger', 'mission-section', 'Council', 'Council of 2'], ['mission-tab-tasks', 'mission-tab-tasks', 'tabs-trigger', 'mission-section', 'Tasks', ''], ['mission-tab-agents', 'mission-tab-agents', 'tabs-trigger', 'mission-section', 'Agents', '']]);
    assert.equal(await header.locator('.council-count').innerText(), '2');
    assert.equal(await header.locator('.council-count').getAttribute('data-slot'), 'badge');
    await selected(page, 'agents');
    const tabs = await Promise.all(VIEWS.map(view => box(tab(page, view)))), strip = await box(list);
    assert.ok(tabs.every(at => Math.abs(at.width - strip.width / 4) <= 1 && at.height === (touch ? 44 : 32) && at.y === strip.y), 'four equal tabs: ' + JSON.stringify(tabs));
    assert.equal(strip.height, touch ? 45 : 33, 'the tabs and the rule under them');
    assert.equal(await list.evaluate(node => getComputedStyle(node).borderBottomWidth), '1px');
    // The selected tab is underlined in the primary colour on that rule; the others are not.
    const line = view => tab(page, view).evaluate(node => { const after = getComputedStyle(node, '::after'), probe = document.createElement('i'); probe.style.color = 'var(--primary)'; node.append(probe); const primary = getComputedStyle(probe).color; probe.remove(); return [after.opacity, after.height, after.backgroundColor === primary, Math.round(node.getBoundingClientRect().bottom - parseFloat(after.bottom) - node.parentElement.getBoundingClientRect().bottom)]; });
    assert.deepEqual(await line('agents'), ['1', '2px', true, 0]);
    assert.equal((await line('brief'))[0], '0');

    // The title, the state and the counts are the page's, outside the kit's tokens, and written as before.
    assert.deepEqual(await header.evaluate(node => ['.mission-path', '.mission-context', '#missionDetailTitle', '.mission-header-state', '.i-counts'].map(selector => { const part = node.querySelector(selector); return !!part && !part.closest('.compass-ui'); })), [true, true, true, true, true]);
    assert.deepEqual(await header.locator('#missionDetailTitle').evaluate(node => [node.tagName, node.className, node.innerText, node.getAttribute('aria-description'), node.tabIndex, node.parentElement.title]), ['H2', 'mission-title', 'Changelog', 'Mission details', -1, 'Coven / coven-cave / Changelog · Mission details']);
    assert.equal(await header.locator('.mission-context').textContent(), 'Coven / coven-cave');
    assert.equal(await header.locator('.mission-header-state').innerText(), 'Sealed');
    assert.equal(await header.locator('.i-counts dd').allTextContents().then(counts => counts.join('/')), '0/9/3');
    assert.deepEqual(await page.locator('#inspect').evaluate(node => [node.getAttribute('aria-labelledby'), node.getAttribute('aria-label')]), ['missionDetailTitle', 'Changelog mission details']);

    // In place: the back control, the title and the two controls at the end share the first row, and nothing is cut off.
    const identity = await box(header.locator('.mission-identity')), back = await box(control(page, 'mission-back')), path = await box(header.locator('.mission-path')), card = await box(control(page, 'show-card')), close = await box(control(page, 'close-details'));
    assert.ok(back.x === identity.x && back.x + back.width <= path.x && path.x + path.width <= card.x && card.x + card.width <= close.x && Math.abs(close.x + close.width - identity.x - identity.width) <= 1, JSON.stringify({identity, back, path, card, close}));
    for (const part of await header.locator('.mission-path, .i-counts, .i-view').all()) assert.ok(await part.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    const whole = await box(header), panel = await box(page.locator('#inspect'));
    assert.ok(whole.x >= panel.x && whole.x + whole.width <= panel.x + panel.width && whole.height <= (width > 1100 ? 120 : 155), JSON.stringify({whole, panel}));
    await shot(page, `${width}x${height}-mission-header`);
  }));

  test('a press on a tab shows its section, keeps focus on the tab and keeps the header in place at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await keep(page);
    for (const view of ['brief', 'council', 'tasks', 'agents', 'council']) {
      await activate(tab(page, view), touch);
      await selected(page, view);
      assert.equal(await focusKey(page), 'mission-tab-' + view, 'focus is on the pressed tab');
      assert.ok(await kept(page), 'the header was not rebuilt for ' + view);
    }
    // The section belongs to the selected tab: the council lists its seats, the tasks their rows.
    assert.ok(await page.locator('#mission-section [data-focus^="seat-"]').count() > 0);
    await activate(tab(page, 'tasks'), touch);
    await selected(page, 'tasks');
    assert.ok(await page.locator('#mission-section .tname').count() > 0);
    // The choice is remembered for the next mission.
    await activate(control(page, 'previous-mission'), touch);
    await page.locator('#missionDetailTitle').filter({hasText: 'Board cards'}).waitFor();
    await selected(page, 'tasks');
  }));
}

test('arrow keys, Home and End move between the tabs and select as they go, without moving the map', () => withPage(1440, 900, async page => {
  await keep(page);
  const view = () => page.evaluate(() => document.getElementById('plan').getAttribute('viewBox'));
  const map = await settledView(page);
  await tab(page, 'agents').focus();
  for (const [key, to] of [['ArrowRight', 'brief'], ['ArrowRight', 'council'], ['ArrowLeft', 'brief'], ['ArrowLeft', 'agents'], ['Home', 'brief'], ['End', 'agents'], ['ArrowLeft', 'tasks']]) {
    await page.keyboard.press(key);
    await page.locator(`#mission-tab-${to}[aria-selected="true"]:focus`).waitFor();
    await selected(page, to);
  }
  assert.equal(await view(), map, 'the map did not pan');
  // Nor does it a few frames later, which is when the camera would move.
  assert.equal(await settledView(page), map, 'the map did not pan once the last key had settled');
  assert.ok(await kept(page));
  // The tabs are one stop in the Tab order, and it is the selected tab: forward from the stepper, back from the section.
  await control(page, 'previous-mission').focus();
  await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
  assert.equal(await focusKey(page), 'mission-tab-tasks', 'Tab from the stepper reaches the selected tab');
  await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
  assert.ok(await page.evaluate(() => !document.activeElement.matches('[role="tab"]') && !!document.activeElement.closest('#inspect')), 'Tab leaves the tabs for the panel\'s next control');
  await page.keyboard.press(engine === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  assert.equal(await focusKey(page), 'mission-tab-tasks', 'Shift+Tab returns to the selected tab');
  // Enter and Space on a tab keep it selected.
  await page.keyboard.press('Enter');
  await selected(page, 'tasks');
}));

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('the stepper, Show card, Close details and the back control do what the page\'s buttons did at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const header = page.locator('.mission-header'), title = page.locator('#missionDetailTitle');
    await keep(page);
    await activate(control(page, 'previous-mission'), touch);
    await title.filter({hasText: 'Board cards'}).waitFor();
    assert.equal(await header.locator('.mission-stepper').getAttribute('aria-label'), 'Mission 1 of 2');
    assert.deepEqual(await control(page, 'previous-mission').evaluate(node => [node.disabled, node.getAttribute('aria-description'), node.title]), [true, null, 'Previous mission']);
    assert.deepEqual(await control(page, 'next-mission').evaluate(node => [node.disabled, node.getAttribute('aria-description'), node.title]), [false, 'Changelog', 'Next mission · Changelog']);
    assert.match(page.url(), /mission\/m-1\?/);
    assert.equal(await focusKey(page), 'missionDetailTitle', 'the new mission\'s title takes focus');
    await activate(control(page, 'next-mission'), touch);
    await title.filter({hasText: 'Changelog'}).waitFor();
    assert.match(page.url(), /mission\/m-2\?/);
    assert.ok(await kept(page));

    // A familiar's seat: the back control returns to the mission, the tab reads Councils, and there is no mission state.
    await activate(tab(page, 'council'), touch);
    await activate(page.locator('#mission-section [data-focus="seat-m-2-echo"]'), touch);
    await title.filter({hasText: 'Echo'}).waitFor();
    assert.deepEqual(await control(page, 'mission-back').evaluate(node => [node.getAttribute('aria-label'), node.title]), ['Back to mission', 'Back to mission']);
    assert.deepEqual(await header.evaluate(node => [node.querySelector('.mission-context').textContent, node.querySelector('#missionDetailTitle').getAttribute('aria-description'), node.querySelector('.mission-header-state'), node.querySelector('#mission-tab-council').firstChild.textContent, node.querySelector('#mission-tab-council').title, node.querySelector('.council-count').textContent]),
      ['Coven / coven-cave / Changelog', 'Correspondent, Reviewer', null, 'Councils', 'Correspondent, Reviewer · 2 councils', '2']);
    await shot(page, `${width}x${height}-mission-header-familiar`);
    await activate(control(page, 'mission-back'), touch);
    await title.filter({hasText: 'Changelog'}).waitFor();
    assert.equal(await control(page, 'mission-back').getAttribute('aria-label'), 'All missions');
    assert.equal(await header.locator('.mission-header-state').innerText(), 'Sealed');
    assert.ok(await kept(page));

    // Show card puts the mission back on the map as its card; Close details closes the panel.
    await activate(control(page, 'show-card'), touch);
    await page.locator('#inspect').waitFor({state: 'hidden'});
    assert.doesNotMatch(page.url(), /detail=side/);
    await page.goto(new URL(MISSION, base).href);
    await page.reload();
    await header.waitFor();
    await activate(control(page, 'close-details'), touch);
    await page.locator('#inspect').waitFor({state: 'hidden'});
    assert.equal(await page.locator('.mission-header').count(), 0, 'the header leaves the page with the panel\'s contents');

    // The back control of a mission opened from its address leads to All missions.
    await page.goto(new URL(MISSION, base).href);
    await page.reload();
    await header.waitFor();
    await activate(control(page, 'mission-back'), touch);
    await page.locator('#atlasMissionBrowser:not([hidden]) .atlas-mission-row:visible').first().waitFor();
  }));
}

test('a mission opened from a search reads "Results" on its back control, on a row of its own, and returns there', () => withPage(1440, 900, async page => {
  await page.locator('g.ghostfort, .ghostfort').first().waitFor();
  await page.locator('#atlasBrowse').click();
  await page.locator('#atlasSidebar input[type="search"]').fill('readiness');
  const result = page.locator('.atlas-search-mission').first();
  await result.click();
  const header = page.locator('.mission-header'), back = control(page, 'mission-back');
  await header.waitFor();
  assert.deepEqual(await back.evaluate(node => [node.getAttribute('aria-label'), node.title, node.innerText.trim(), node.dataset.slot, !!node.querySelector('svg[aria-hidden]')]), ['Back to search results', 'Back to search results', 'Results', 'button', true]);
  assert.equal(await page.getByRole('button', {name: 'Back to search results', exact: true}).count(), 1);
  assert.ok(await header.locator('.mission-identity').evaluate(node => node.classList.contains('search-return')));
  assert.equal(await header.locator('#missionDetailTitle').getAttribute('aria-description'), 'Mission details. Mission 1 of 1');
  assert.equal(await header.locator('.mission-stepper').count(), 0, 'one result: nothing to step through');
  // The title takes the full width under the controls.
  const identity = await box(header.locator('.mission-identity')), at = await box(back), path = await box(header.locator('.mission-path')), close = await box(control(page, 'close-details'));
  assert.ok(at.x === identity.x && at.height === 28 && path.y >= at.y + at.height && Math.abs(path.width - identity.width) <= 1 && Math.abs(close.y - at.y) <= 1, JSON.stringify({identity, at, path, close}));
  await shot(page, '1440x900-mission-header-results');
  await back.click();
  await page.locator('#inspect').waitFor({state: 'hidden'});
  assert.ok(await result.evaluate(node => node === document.activeElement || node.contains(document.activeElement)), 'focus returns to the result');
}, '#/coven'));

test('the context, the counts, the tabs and the stepper follow the text-size setting, and nothing is cut off', () => withPage(1440, 900, async page => {
  const sizes = () => page.locator('.mission-header').evaluate(node => ['#missionDetailTitle', '.mission-context', '.i-counts .work dd', '.i-counts .work dt', '#mission-tab-brief', '.mission-stepper span'].map(selector => parseFloat(getComputedStyle(node.querySelector(selector)).fontSize)));
  const before = await sizes();
  // The text-size setting writes --fs on the root element (setFs in dist/index.html); 1.3 is six steps up.
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.3'));
  const after = await sizes();
  assert.deepEqual(after.slice(1, 4).map((size, index) => Math.round(size / before[index + 1] * 100)), [130, 130, 130], 'the context and the counts scale');
  // The tabs and the stepper are island text, which follows the setting too (ui/src/islands/islands.css, "Text size").
  assert.deepEqual([after[4], after[5]].map((size, index) => Math.round(size / before[index + 4] * 100)), [130, 130], 'the tabs and the stepper scale');
  for (const part of await page.locator('.mission-header').locator('.mission-path, .i-counts, .i-view').all()) assert.ok(await part.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  const rows = await page.locator('.mission-header > *').evaluateAll(nodes => nodes.map(node => { const at = node.getBoundingClientRect(); return [at.top, at.bottom]; }));
  assert.ok(rows.every((row, index) => index === 0 || row[0] >= rows[index - 1][1] - 1), 'the rows do not overlap: ' + JSON.stringify(rows));
}));

// Review round (2026-12-09): focus that reaches the tabs some other way than the arrow keys must not select.
const tabStops = page => page.locator('.mission-header [role="tab"][tabindex="0"]').evaluateAll(tabs => tabs.map(node => node.id));

test('an inspector that reopens shows the section it was asked for, not the tab that last had the keyboard', () => withPage(1000, 800, async page => {
  await tab(page, 'brief').click();
  await selected(page, 'brief');
  await page.keyboard.press('Escape');
  await page.locator('.mission-header').waitFor({state: 'hidden'});
  await page.evaluate(() => { location.hash = '#/project/coven-cave/mission/m-2?view=tasks&detail=side'; });
  await page.locator('.mission-header').waitFor();
  await selected(page, 'tasks');
  // And it stays so once focus has settled.
  await page.waitForTimeout(400);
  await selected(page, 'tasks');
  assert.notEqual(await page.evaluate(() => document.activeElement.getAttribute('aria-selected')), 'false', 'the keyboard is not left on a tab that is not selected');
}));

test('the selected tab is the row\'s Tab stop even when the page changed the section under another tab', () => withPage(1440, 900, async page => {
  await tab(page, 'agents').focus();
  await page.keyboard.press('ArrowRight');
  await selected(page, 'brief');
  assert.equal(await focusKey(page), 'mission-tab-brief');
  // The page selects Tasks itself; the keyboard is still on the Brief tab.
  await page.evaluate(() => { location.hash = '#/project/coven-cave/mission/m-2?view=tasks&detail=side'; });
  await selected(page, 'tasks');
  await control(page, 'previous-mission').focus();
  await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
  assert.equal(await focusKey(page), 'mission-tab-tasks', 'Tab from the stepper reaches the selected tab');
  await selected(page, 'tasks');
  assert.deepEqual(await tabStops(page), ['mission-tab-tasks']);
  // A scripted focus on another tab does not select it either: the selected tab takes the keyboard.
  await tab(page, 'council').focus();
  await page.waitForFunction(() => document.activeElement.id === 'mission-tab-tasks');
  await selected(page, 'tasks');
}));

test('Page Down on a tab scrolls the panel and leaves the section alone', () => withPage(1440, 900, async page => {
  await tab(page, 'brief').click();
  await selected(page, 'brief');
  const scrolled = () => page.evaluate(() => { let node = document.getElementById('mission-section'); while (node && node.scrollHeight <= node.clientHeight + 1) node = node.parentElement; return node ? node.scrollTop : null; });
  assert.equal(await scrolled(), 0);
  await page.keyboard.press('PageDown');
  await page.waitForFunction(() => { let node = document.getElementById('mission-section'); while (node && node.scrollHeight <= node.clientHeight + 1) node = node.parentElement; return node && node.scrollTop > 0; });
  await selected(page, 'brief');
  await page.keyboard.press('PageUp');
  await page.waitForFunction(() => { let node = document.getElementById('mission-section'); while (node && node.scrollHeight <= node.clientHeight + 1) node = node.parentElement; return node && node.scrollTop === 0; });
  await selected(page, 'brief');
}, '#/project/psyche-build/mission/m-1?view=brief&detail=side'));

// The inspector's sections are shadcn Cards on the page's own nodes (ui/src/islands/card-parts.tsx).
// A redraw the page makes on its own: a step back from the live edge on the timeline's scrub, or back to it, turns
// the inspector's controls read-only or live again and rebuilds the same view. Waits for the old section to go.
async function redraw(page, position) {
  await page.evaluate(value => {
    document.querySelector('#mission-section > *').dataset.stale = '';
    const scrub = document.getElementById('scrub');
    scrub.value = String(value);
    scrub.dispatchEvent(new Event('input', {bubbles: true}));
  }, position);
  await page.waitForFunction(() => document.querySelector('#mission-section > *') && !document.querySelector('#mission-section [data-stale]'));
}
// Every Card has a 1px border on all four sides (a resource limit's section keeps its 3px warning edge), and the
// page's colours inside, not the islands' (review round, 2026-12-11).
async function cardsKeepThePage(page, view) {
  const cards = await page.locator('#inspect [data-card-part="card"]').evaluateAll(nodes => {
    const inspect = document.getElementById('inspect'), panel = getComputedStyle(inspect);
    // The page's colours, resolved in the panel: what each section was drawn with before it was a Card.
    const resolve = (property, value) => { const probe = document.createElement('i'); probe.style[property] = value; inspect.append(probe); const colour = getComputedStyle(probe)[property]; probe.remove(); return colour; };
    const raised = resolve('backgroundColor', 'var(--card-raised)'), rule = resolve('borderTopColor', 'var(--border)');
    const drawn = node => node.matches('section.bp') ? [resolve('backgroundColor', 'var(--card)'), resolve('borderTopColor', 'var(--border-strong)')]
      : node.matches('.i-task-list') ? [resolve('backgroundColor', '#1b1a20'), rule] : [raised, rule];
    return nodes.map(node => {
      const style = getComputedStyle(node), tokens = ['--muted-foreground', '--subtle', '--border', '--foreground', '--primary'];
      return {edges: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].join(' '), limit: node.classList.contains('brief-at-limit'),
        tokens: tokens.filter(token => style.getPropertyValue(token) !== panel.getPropertyValue(token)), color: style.color === panel.color,
        name: ['bp', 'brief-card', 'i-task-list', 'i-task', 'arows'].find(name => node.classList.contains(name)), paint: [style.backgroundColor, style.borderRightColor], was: drawn(node)};
    });
  });
  assert.ok(cards.length > 0, view + ': cards');
  for (const card of cards) {
    assert.equal(card.edges, card.limit ? '1px 1px 1px 3px' : '1px 1px 1px 1px', view + ': a Card\'s border');
    assert.deepEqual(card.tokens, [], view + ': the page\'s tokens in a Card');
    assert.ok(card.color, view + ': the panel\'s text colour');
    // Its fill and border colour as on the page before (the success policy keeps its own, the tasks list its surface).
    assert.deepEqual(card.paint, card.was, view + ': ' + card.name + '\'s fill and border colour');
  }
}
for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('every section of the inspector is a shadcn Card, and a redraw keeps the title, the panel, the policy\'s disclosure and focus, at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const slots = selector => page.locator(selector).evaluateAll(nodes => nodes.map(node => node.dataset.slot));
    // The brief: each section a Card with its heading as the CardTitle in a CardHeader, and its groups in the CardContent.
    await activate(tab(page, 'brief'), touch);
    await selected(page, 'brief');
    const sections = page.locator('#mission-section > .brief-card');
    assert.deepEqual(await sections.evaluateAll(nodes => nodes.map(node => [node.dataset.slot, node.querySelector(':scope > [data-slot="card-header"] > h3.brief-heading[data-slot="card-title"]')?.textContent, node.querySelectorAll(':scope > [data-slot="card-content"] > .bfg').length > 0])),
      [['card', 'Resource limits', true], ['card', 'Mission goalsCustom brief', true], ['card', 'Performance', true]]);
    assert.deepEqual(await slots('#mission-section > section.bp'), ['card']);
    await cardsKeepThePage(page, 'brief');
    // The policy's disclosure (invariant 8) stays open across a redraw.
    const rules = page.locator('#mission-section .bp-rules > summary');
    await activate(rules, touch);
    assert.equal(await page.locator('#mission-section .bp-rules').evaluate(node => node.open), true);
    await redraw(page, 999);
    assert.equal(await page.locator('#mission-section .bp-rules').evaluate(node => node.open), true, 'still open after a redraw');
    await redraw(page, 1000);
    assert.equal(await page.locator('#mission-section .bp-rules').evaluate(node => node.open), true, 'still open back at the live edge');
    // The council: each group a Card. Focus on a seat comes back to it after a redraw.
    await activate(tab(page, 'council'), touch);
    await selected(page, 'council');
    assert.deepEqual(await slots('#mission-section > .i-task'), ['card', 'card']);
    await cardsKeepThePage(page, 'council');
    const seat = page.locator('#mission-section .i-task .rowlink').first();
    await seat.focus();
    const key = await focusKey(page);
    await redraw(page, 999);
    assert.equal(await focusKey(page), key, 'focus came back to the seat');
    await redraw(page, 1000);
    assert.equal(await focusKey(page), key, 'and again back at the live edge');
    // The tasks: one Card, its tasks divided by rules rather than boxed one by one.
    await activate(tab(page, 'tasks'), touch);
    await selected(page, 'tasks');
    assert.deepEqual(await slots('#mission-section > .i-task-list'), ['card']);
    assert.equal(await page.locator('#mission-section > .i-task').count(), 0);
    await cardsKeepThePage(page, 'tasks');
    assert.deepEqual(await page.locator('.i-task-list > .i-task').evaluateAll(rows => rows.map(row => [getComputedStyle(row).borderTopWidth, getComputedStyle(row).backgroundColor])), [['0px', 'rgba(0, 0, 0, 0)'], ['1px', 'rgba(0, 0, 0, 0)']]);
    // The agents: each seat's rows a Card.
    await activate(tab(page, 'agents'), touch);
    await selected(page, 'agents');
    assert.deepEqual(await slots('#mission-section > .arows'), ['card', 'card']);
    await cardsKeepThePage(page, 'agents');
    await page.emulateMedia({contrast: 'more'});
    await cardsKeepThePage(page, 'agents, more contrast');
    await activate(tab(page, 'brief'), touch);
    await selected(page, 'brief');
    await cardsKeepThePage(page, 'brief, more contrast');
    await page.emulateMedia({contrast: 'no-preference'});
    await activate(tab(page, 'agents'), touch);
    await selected(page, 'agents');
    // The title and the panel are the page's, as before.
    assert.deepEqual(await page.evaluate(() => [document.getElementById('missionDetailTitle')?.textContent, document.getElementById('inspect').getAttribute('aria-labelledby'), document.getElementById('mission-section').getAttribute('role')]), ['Changelog', 'missionDetailTitle', 'tabpanel']);
    await shot(page, `${width}x${height}-inspector-cards`);
  }));
}
