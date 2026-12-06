// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's rails (ui/src/kit/kit-app.tsx): each rail carries its own collapse button, a closed rail leaves a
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
    for (const name of ['Collapse Projects', 'Collapse Psyche']) {
      const button = page.getByRole('button', {name, exact: true});
      assert.equal(await button.innerText(), '', name + ' is icon only');
      assert.equal(await button.getAttribute('aria-expanded'), 'true');
    }
    assert.equal(await page.locator('#compass-projects-tab, #compass-psyche-tab').count(), 0, 'open rails show no tabs');
    // Each rail's title is one row, and its collapse button sits on the rail's inner edge, facing the map.
    const titles = await page.evaluate(() => [['compass-projects', 'compass-projects-collapse'], ['compass-psyche', 'compass-psyche-collapse']].map(([rail, id]) => {
      const button = document.getElementById(id), row = button.parentElement, panel = document.getElementById(rail);
      const visible = [...panel.querySelectorAll('[data-slot="sidebar-inner"], aside')].find(node => node.getBoundingClientRect().width) || panel;
      const edge = visible.getBoundingClientRect(), box = button.getBoundingClientRect(), title = row.querySelector('[data-rail-title]');
      return {text: row.innerText.trim(), row: row.getBoundingClientRect().height, line: title.lastElementChild.getClientRects().length,
        inner: rail === 'compass-projects' ? edge.right - box.right : box.left - edge.left,
        order: rail === 'compass-projects' ? row.lastElementChild === button : row.firstElementChild === button,
        railText: panel.innerText};
    }));
    assert.deepEqual(titles.map(title => title.text), ['Coven Compass', 'Psyche']);
    for (const title of titles) {
      assert.ok(title.row <= 48, 'the title is a single row: ' + title.row + 'px');
      assert.equal(title.line, 1, 'the name sits on one line');
      assert.ok(title.inner >= 0 && title.inner <= 12, 'the collapse button is on the inner edge: ' + title.inner + 'px');
      assert.equal(title.order, true, 'the collapse button ends the row on the inner side');
    }
    assert.equal(/Local simulation/.test(titles[0].railText), false, 'the Projects rail does not say Local simulation');

    await page.getByRole('button', {name: 'Collapse Projects', exact: true}).click();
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
      assert.equal(tab.vertical, 'vertical-rl');
    }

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
      for (const [tab, collapse] of [['#compass-projects-tab', 'Collapse Projects'], ['#compass-psyche-tab', 'Collapse Psyche']]) {
        await page.locator(tab).tap();
        const sheet = page.getByRole('dialog');
        await sheet.waitFor();
        assert.equal(await page.getByRole('tooltip').count(), 0, 'no tooltip pops when the sheet opens');
        assert.ok(await sheet.evaluate(node => node.contains(document.activeElement)), 'the sheet takes focus');
        const inner = await sheet.getByRole('button', {name: collapse, exact: true}).evaluate((button, left) => {
          const row = button.parentElement;
          return (left ? row.lastElementChild : row.firstElementChild) === button && row.getBoundingClientRect().height <= 48;
        }, tab.includes('projects'));
        assert.equal(inner, true, collapse + ' ends a single-row title on the inner side');
        await sheet.getByRole('button', {name: collapse, exact: true}).tap();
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
