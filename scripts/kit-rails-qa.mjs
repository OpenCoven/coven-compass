// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's rails (ui/src/kit/kit-app.tsx): each rail's header row is its collapse button, a closed rail leaves
// no column and reopens from an icon trigger in the workspace header, and focus follows every toggle on desktop
// and in the phone sheets.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine] = process.argv.slice(2);
const url = new URL('ui/kit.html', base).href;
const browser = await {chromium, webkit}[engine].launch();
after(() => browser.close());
const focused = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
// Focus moves one animation frame after the render that follows a toggle, so wait for it to arrive.
async function expectFocus(page, id, message) {
  await page.waitForFunction(id => document.activeElement?.id === id, id, {timeout: 2000})
    .catch(async () => assert.equal(await focused(page), id, message));
}

async function open(viewport) {
  const page = await browser.newPage({viewport, hasTouch: viewport.width < 768, reducedMotion: 'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.locator('header').waitFor();
  return {page, errors};
}

test('desktop rails collapse to header triggers and focus follows each toggle', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    assert.equal(await page.locator('header').getByRole('button', {name: /Psyche|sidebar|Projects/i}).count(), 0, 'the header carries neither rail trigger');
    for (const name of ['Coven Compass, collapse Projects', 'Psyche Orchestration, collapse Psyche']) {
      assert.equal(await page.getByRole('button', {name, exact: true}).getAttribute('aria-expanded'), 'true', name);
    }
    assert.equal(await page.locator('#compass-projects-trigger, #compass-psyche-trigger').count(), 0, 'open rails have no header triggers');
    // Each rail's header row is its collapse button: as tall as the workspace header with its bottom border on the
    // same line, the mark and name on the outer side, the collapse icon on the inner side, beside the map.
    // The Compass mark is an image: let it finish loading before reading it.
    await page.locator('#compass-projects-collapse img').evaluate(img => img.complete ? null : new Promise(resolve => img.addEventListener('load', resolve, {once: true})));
    const headers = await page.evaluate(() => {
      const header = document.querySelector('header').getBoundingClientRect();
      return [['compass-projects', 'compass-projects-collapse', 'left'], ['compass-psyche', 'compass-psyche-collapse', 'right']].map(([rail, id, side]) => {
        const panel = document.getElementById(rail);
        const edge = (panel.querySelector('[data-slot="sidebar-inner"]') || panel).getBoundingClientRect();
        const row = document.getElementById(id), box = row.getBoundingClientRect(), style = getComputedStyle(row);
        const icon = row.querySelector('[data-collapse-icon]').getBoundingClientRect(), title = row.querySelector('[data-rail-title]');
        const titleBox = title.getBoundingClientRect(), mark = row.querySelector('img');
        const tabs = panel.querySelector('[role="tablist"]');
        return {text: row.innerText.trim(), width: edge.width - box.width, top: box.top - edge.top, height: box.height,
          bottom: box.bottom - header.bottom, border: style.borderBottomWidth, lines: title.lastElementChild.getClientRects().length,
          inner: side === 'left' ? edge.right - icon.right : icon.left - edge.left,
          outer: side === 'left' ? titleBox.left - edge.left : edge.right - titleBox.right,
          mark: mark ? mark.complete && mark.naturalWidth > 0 && new URL(mark.src).pathname : title.children.length > 1 ? 'icon' : null,
          tabs: tabs && {below: tabs.getBoundingClientRect().top >= box.bottom, fits: tabs.scrollWidth <= tabs.clientWidth},
          railText: panel.innerText};
      });
    });
    assert.deepEqual(headers.map(header => header.text), ['Coven Compass', 'Psyche Orchestration']);
    for (const header of headers) {
      assert.ok(header.width <= 1 && header.top <= 1, header.text + ': the header row spans the top of the rail');
      assert.equal(header.height, 48, header.text + ': the header is one 48px row');
      assert.equal(header.bottom, 0, header.text + ': its bottom border lines up with the workspace header');
      assert.equal(header.border, '1px', header.text + ': it has a bottom border');
      assert.equal(header.lines, 1, header.text + ': the name sits on one line');
      assert.ok(header.inner >= 0 && header.inner <= 12, header.text + ': the collapse icon is on the inner edge: ' + header.inner + 'px');
      assert.ok(header.outer >= 0 && header.outer <= 16, header.text + ': the name is on the outer side: ' + header.outer + 'px');
    }
    assert.equal(headers[0].mark, '/icons/compass.png', 'the Projects rail shows the Compass mark');
    assert.equal(headers[1].mark, null, 'the Psyche header is its title alone');
    assert.equal(/Local simulation/.test(headers[0].railText), false, 'the Projects rail does not say Local simulation');
    assert.deepEqual(headers[1].tabs, {below: true, fits: true}, 'the Psyche tabs sit below the header and fit');

    await page.locator('#compass-projects-collapse [data-rail-title]').click();
    await page.locator('#compass-projects-trigger').waitFor();
    await expectFocus(page, 'compass-projects-trigger');
    assert.equal(await page.locator('#compass-projects').evaluate(node => node.inert), true, 'the off-canvas rail leaves the tab order');
    await page.getByRole('button', {name: 'Psyche Orchestration, collapse Psyche', exact: true}).click();
    await page.locator('#compass-psyche-trigger').waitFor();
    await expectFocus(page, 'compass-psyche-trigger');
    assert.equal(await page.getByRole('tooltip').count(), 0, 'focus moved after a click opens no tooltip');

    // Closed rails leave no column: the map runs edge to edge and the triggers sit at the ends of the header.
    const closed = await page.evaluate(() => {
      const header = document.querySelector('header'), box = header.getBoundingClientRect();
      const buttons = [...header.querySelectorAll('button')].filter(button => button.getBoundingClientRect().width);
      return {inset: document.querySelector('[data-slot="sidebar-inset"]').getBoundingClientRect().width, aside: document.getElementById('compass-psyche'),
        triggers: ['compass-projects-trigger', 'compass-psyche-trigger'].map(id => {
          const trigger = document.getElementById(id), rect = trigger.getBoundingClientRect();
          return {inHeader: header.contains(trigger), name: trigger.getAttribute('aria-label'), text: trigger.innerText.replace(/\d/g, '').trim(),
            expanded: trigger.getAttribute('aria-expanded'), controls: trigger.getAttribute('aria-controls'),
            first: buttons[0] === trigger, last: buttons.at(-1) === trigger, middle: Math.abs((rect.top + rect.bottom) / 2 - (box.top + box.bottom) / 2)};
        })};
    });
    assert.equal(closed.inset, 1440, 'the workspace takes the full width');
    assert.equal(closed.aside, null, 'the closed Psyche rail leaves nothing behind');
    assert.deepEqual(closed.triggers.map(t => [t.inHeader, t.name, t.text, t.expanded, t.controls]), [
      [true, 'Open Projects', '', 'false', 'compass-projects'], [true, 'Open Psyche, 3 pending requests', '', 'false', 'compass-psyche']],
      'icon-only header triggers');
    assert.ok(closed.triggers[0].first && closed.triggers[1].last, 'Projects opens from the left end of the header, Psyche from the right');
    for (const trigger of closed.triggers) assert.ok(trigger.middle <= 1, 'the trigger is centred in the header');

    await page.keyboard.press('Enter');
    await page.locator('#compass-psyche').waitFor();
    await expectFocus(page, 'compass-psyche', 'opening focuses the rail');
    assert.equal(await page.locator('#compass-psyche-trigger').count(), 0, 'an open rail drops its header trigger');
    await page.locator('#compass-projects-trigger').click();
    await page.locator('#compass-projects-trigger').waitFor({state: 'detached'});
    await expectFocus(page, 'compass-projects');
    assert.equal(await page.locator('#compass-projects').evaluate(node => node.inert), false);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b');
    await page.locator('#compass-projects-trigger').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}]) {
  test(`phone rails open as sheets from header triggers and hand focus back at ${viewport.width}×${viewport.height}`, async () => {
    const {page, errors} = await open(viewport);
    try {
      for (const [tab, collapse] of [['#compass-projects-trigger', 'Coven Compass, collapse Projects'], ['#compass-psyche-trigger', 'Psyche Orchestration, collapse Psyche']]) {
        assert.ok(await page.locator('header ' + tab).isVisible(), tab + ' is in the header');
        await page.locator(tab).tap();
        const sheet = page.getByRole('dialog');
        await sheet.waitFor();
        assert.equal(await page.getByRole('tooltip').count(), 0, 'no tooltip pops when the sheet opens');
        assert.ok(await sheet.evaluate(node => node.contains(document.activeElement)), 'the sheet takes focus');
        const layout = await sheet.getByRole('button', {name: collapse, exact: true}).evaluate(button => {
          const sheet = button.closest('[role="dialog"]').getBoundingClientRect(), box = button.getBoundingClientRect();
          const tabs = button.closest('[role="dialog"]').querySelector('[role="tablist"]');
          return {row: box.height === 48 && box.top - sheet.top <= 1, wide: sheet.width - box.width <= 1, tabsFit: !tabs || tabs.scrollWidth <= tabs.clientWidth};
        });
        assert.ok(layout.row, collapse + ' is the sheet\'s 48px top row');
        assert.ok(layout.wide, 'the whole header row toggles the sheet');
        assert.ok(layout.tabsFit, 'the Psyche tabs fit the sheet');
        await sheet.getByRole('button', {name: collapse, exact: true}).tap({position: {x: 120, y: 20}});
        await sheet.waitFor({state: 'detached'});
        await expectFocus(page, tab.slice(1), 'focus returns to the trigger');
      }
      const overlap = await page.evaluate(() => {
        const key = document.querySelector('[aria-label$="delegated agents"]').parentElement.getBoundingClientRect();
        const camera = document.querySelector('[aria-label="Camera"]').getBoundingClientRect();
        return key.left < camera.right && key.right > camera.left && key.top < camera.bottom && key.bottom > camera.top;
      });
      assert.equal(overlap, false, 'the familiar key and the camera do not overlap');
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
}
