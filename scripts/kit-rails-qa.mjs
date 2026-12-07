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
    for (const name of ['Coven Compass, collapse Projects', 'Collapse Psyche']) {
      assert.equal(await page.getByRole('button', {name, exact: true}).getAttribute('aria-expanded'), 'true', name);
    }
    assert.equal(await page.locator('#compass-projects-tab, #compass-psyche-tab').count(), 0, 'open rails show no tabs');
    // Projects: the whole title row is the collapse button, with the Compass mark outside and the icon on the inner
    // edge. Psyche: no title row; its tabs are the top row, led by the collapse button on the inner edge.
    const rails = await page.evaluate(() => {
      const inner = document.querySelector('#compass-projects [data-slot="sidebar-inner"]').getBoundingClientRect();
      const row = document.getElementById('compass-projects-collapse'), rowBox = row.getBoundingClientRect();
      const mark = row.querySelector('img'), icon = row.querySelector('[data-collapse-icon]').getBoundingClientRect();
      const psyche = document.getElementById('compass-psyche').getBoundingClientRect();
      const collapse = document.getElementById('compass-psyche-collapse').getBoundingClientRect();
      const tabs = document.querySelector('#compass-psyche [role="tablist"]'), tabsBox = tabs.getBoundingClientRect();
      const last = tabs.lastElementChild.getBoundingClientRect();
      return {
        projects: {text: row.innerText.trim(), width: inner.width - rowBox.width, height: rowBox.height, top: rowBox.top - inner.top,
          lines: row.querySelector('[data-rail-title]').getClientRects().length, inner: inner.right - icon.right,
          mark: mark && mark.complete && mark.naturalWidth > 0 && new URL(mark.src).pathname, text2: document.getElementById('compass-projects').innerText},
        psyche: {top: Math.min(collapse.top, tabsBox.top) - psyche.top, height: tabsBox.height, inner: collapse.left - psyche.left,
          sameRow: Math.abs((collapse.top + collapse.bottom) / 2 - (tabsBox.top + tabsBox.bottom) / 2) <= 2, end: psyche.right - last.right,
          fits: tabs.scrollWidth <= tabs.clientWidth, titled: [...document.querySelectorAll('#compass-psyche *')].some(node => node.children.length === 0 && node.textContent.trim() === 'Psyche' && node.getBoundingClientRect().top < tabsBox.bottom)},
      };
    });
    assert.equal(rails.projects.text, 'Coven Compass');
    assert.ok(rails.projects.width <= 1 && rails.projects.top <= 1, 'the title row spans the top of the rail');
    assert.ok(rails.projects.height <= 48, 'the title is a single row: ' + rails.projects.height + 'px');
    assert.equal(rails.projects.lines, 1, 'the name sits on one line');
    assert.ok(rails.projects.inner >= 0 && rails.projects.inner <= 12, 'the collapse icon is on the inner edge: ' + rails.projects.inner + 'px');
    assert.equal(rails.projects.mark, '/icons/compass.png', 'the Projects rail shows the Compass mark');
    assert.equal(/Local simulation/.test(rails.projects.text2), false, 'the Projects rail does not say Local simulation');
    assert.ok(rails.psyche.top <= 8 && rails.psyche.height <= 48, 'the Psyche tabs are the top row');
    assert.ok(rails.psyche.sameRow, 'the collapse button shares the tab row');
    assert.ok(rails.psyche.inner >= 0 && rails.psyche.inner <= 12, 'the collapse button is on the inner edge: ' + rails.psyche.inner + 'px');
    assert.ok(rails.psyche.end >= 0 && rails.psyche.end <= 12, 'the tabs end at the outer edge: ' + rails.psyche.end + 'px');
    assert.ok(rails.psyche.fits, 'the tabs fit their row');
    assert.equal(rails.psyche.titled, false, 'the Psyche rail has no title row');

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
          return {row: box.height <= 48 && box.top - sheet.top <= 8, wide: sheet.width - box.width <= 1, tabsFit: !tabs || tabs.scrollWidth <= tabs.clientWidth};
        });
        assert.ok(layout.row, collapse + ' sits in the sheet\'s top row');
        if (tab.includes('projects')) assert.ok(layout.wide, 'the whole title row toggles the Projects sheet');
        assert.ok(layout.tabsFit, 'the Psyche tabs fit the sheet');
        await sheet.getByRole('button', {name: collapse, exact: true}).tap(tab.includes('projects') ? {position: {x: 40, y: 20}} : {});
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
