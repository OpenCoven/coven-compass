// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's rails (ui/src/kit/kit-app.tsx): each rail's header row is its collapse button, a closed rail leaves a
// full-height thin tab with a vertical label, and focus follows every toggle on desktop and in the phone sheets.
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

test('desktop rails collapse to full-height tabs and focus follows each toggle', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    assert.equal(await page.locator('header').getByRole('button', {name: /Psyche|sidebar|Projects/i}).count(), 0, 'the header carries neither rail trigger');
    for (const name of ['Coven Compass, collapse Projects', 'Collapse Psyche']) {
      assert.equal(await page.getByRole('button', {name, exact: true}).getAttribute('aria-expanded'), 'true', name);
    }
    assert.equal(await page.locator('#compass-projects-tab, #compass-psyche-tab').count(), 0, 'open rails show no tabs');
    // Each rail's header row is its collapse button: as tall as the workspace header with its bottom border on the
    // same line, the mark and name on the outer side, the collapse icon on the inner side, beside the map.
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
          mark: mark ? mark.complete && mark.naturalWidth > 0 && new URL(mark.src).pathname : null,
          tabs: tabs && {below: tabs.getBoundingClientRect().top >= box.bottom, fits: tabs.scrollWidth <= tabs.clientWidth},
          railText: panel.innerText};
      });
    });
    assert.deepEqual(headers.map(header => header.text), ['Coven Compass', 'Psyche']);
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
    assert.equal(/Local simulation/.test(headers[0].railText), false, 'the Projects rail does not say Local simulation');
    assert.deepEqual(headers[1].tabs, {below: true, fits: true}, 'the Psyche tabs sit below the header and fit');

    await page.locator('#compass-projects-collapse [data-rail-title]').click();
    await page.locator('#compass-projects-tab').waitFor();
    await expectFocus(page, 'compass-projects-tab');
    assert.equal(await page.locator('#compass-projects').evaluate(node => node.inert), true, 'the off-canvas rail leaves the tab order');
    await page.getByRole('button', {name: 'Collapse Psyche', exact: true}).click();
    await page.locator('#compass-psyche-tab').waitFor();
    await expectFocus(page, 'compass-psyche-tab');

    const tabs = await page.evaluate(() => ['compass-projects-tab', 'compass-psyche-tab'].map(id => {
      const tab = document.getElementById(id), box = tab.getBoundingClientRect(), label = tab.querySelector('[class*="writing-mode"]');
      return {left: box.left, right: innerWidth - box.right, width: box.width, height: box.height, name: tab.getAttribute('aria-label'),
        expanded: tab.getAttribute('aria-expanded'), controls: tab.getAttribute('aria-controls'), vertical: getComputedStyle(label).writingMode};
    }));
    assert.deepEqual(tabs.map(tab => [tab.name, tab.expanded, tab.controls]), [
      ['Open Projects', 'false', 'compass-projects'], ['Open Psyche, 3 pending requests', 'false', 'compass-psyche']]);
    assert.equal(tabs[0].left, 0); assert.equal(tabs[1].right, 0);
    for (const tab of tabs) {
      assert.ok(tab.width <= 32, 'ultra-thin: ' + tab.width + 'px');
      assert.equal(tab.height, 900, 'full height');
    }
    assert.deepEqual(tabs.map(tab => tab.vertical), ['vertical-rl', 'sideways-lr'], 'the labels mirror: Projects reads down, Psyche reads up');

    await page.keyboard.press('Enter');
    await page.locator('#compass-psyche').waitFor();
    await expectFocus(page, 'compass-psyche', 'opening focuses the rail');
    await page.locator('#compass-projects-tab').click();
    await page.locator('#compass-projects-tab').waitFor({state: 'detached'});
    await expectFocus(page, 'compass-projects');
    assert.equal(await page.locator('#compass-projects').evaluate(node => node.inert), false);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b');
    await page.locator('#compass-projects-tab').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}]) {
  test(`phone rails open as sheets from their tabs and hand focus back at ${viewport.width}×${viewport.height}`, async () => {
    const {page, errors} = await open(viewport);
    try {
      for (const [tab, collapse] of [['#compass-projects-tab', 'Coven Compass, collapse Projects'], ['#compass-psyche-tab', 'Collapse Psyche']]) {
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
        await expectFocus(page, tab.slice(1), 'focus returns to the tab');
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
