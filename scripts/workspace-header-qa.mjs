// The workspace header island: its controls, the view switcher's names, Stop's confirmation and the status row.
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());
const project = 'psyche-build';

async function withPage(width, height, run) {
  const touch = width < 1000 || height < 500;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL('?display=map#/project/' + project, base).href);
    await page.locator('#stopBtn').waitFor();
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const tip = (page, text) => page.locator('[data-slot="tooltip-content"]').filter({hasText: text});
const focused = page => page.evaluate(() => document.activeElement && document.activeElement.id);

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [844, 390]]) {
  test('header controls keep their names and target sizes at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const compact = touch || width <= 1100, bar = await page.locator('#workspaceBar').boundingBox();
    assert.equal(bar.height, compact ? 49 : 48);
    assert.equal(await page.locator('#atlasHeader').evaluate(el => el.parentElement.id), 'workspaceBar');
    const browse = page.getByRole('button', {name: 'Browse Projects', exact: true});
    assert.equal(await browse.getAttribute('id'), 'atlasBrowse');
    assert.equal(await browse.getAttribute('aria-controls'), 'atlasSidebar');
    assert.equal(await browse.evaluate(el => el === el.closest('#atlasHeader').querySelector('button')), true, 'the rail toggle is the first control');
    for (const control of await page.locator('#atlasHeader :is(button, summary):visible').all()) {
      const box = await control.boundingBox(), id = await control.evaluate(el => el.id || el.tagName);
      assert.ok(box.height >= (compact ? 44 : 36), id + ' is ' + box.height + 'px tall');
      assert.ok(box.x >= bar.x && box.x + box.width <= bar.x + bar.width + 1 && box.y >= bar.y && box.y + box.height <= bar.y + bar.height, id + ' sits inside the bar');
      assert.ok((await control.getAttribute('aria-label') || await control.innerText()).trim(), id + ' has a name');
    }
    assert.equal(await page.locator('#workspaceTools > .workspace-utilities').count(), 1, 'the Tools panel sits in its disclosure');
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-header.png')});
  }));
}

test('every view names itself: a label where there is room, a tooltip otherwise', async () => {
  await withPage(1440, 900, async page => {
    const tabs = page.getByRole('tablist', {name: 'Workspace view'}).getByRole('tab');
    assert.deepEqual(await tabs.evaluateAll(list => list.map(tab => tab.getAttribute('aria-label'))), ['Map', 'Table', 'Timeline', 'Compare']);
    for (const tab of await tabs.all()) assert.ok(await tab.locator('.reader-view-label').isVisible(), 'wide headers show every label');
  });
  await withPage(1024, 768, async page => {
    const group = page.getByRole('tablist', {name: 'Workspace view'});
    assert.ok(await group.getByRole('tab', {name: 'Map', selected: true}).locator('.reader-view-label').isVisible());
    const table = group.getByRole('tab', {name: 'Table'});
    assert.equal(await table.locator('.reader-view-label').isVisible(), false);
    await table.hover();
    await tip(page, 'Table').waitFor();
    await page.mouse.move(2, 400, {steps: 4});      // the tip closes once the pointer has left its grace area
    await tip(page, 'Table').waitFor({state: 'hidden'});
    // Keyboard focus names the tab as well; focus that follows a click does not open the tip.
    await group.getByRole('tab', {name: 'Map'}).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await focused(page), 'reader-view-table');
    assert.ok(await group.getByRole('tab', {name: 'Table', selected: true}).locator('.reader-view-label').isVisible());
    // Still in keyboard use, focus that reaches another control shows its tip.
    await page.getByRole('button', {name: 'Browse Projects', exact: true}).focus();
    await tip(page, 'Browse Projects').waitFor();
  });
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('Stop asks first, closes from Cancel, Escape and an outside press, and resumes at ' + width + '×' + height, () => withPage(width, height, async page => {
    const stop = page.locator('#stopBtn'), ask = page.locator('#stopPop');
    assert.equal(await stop.getAttribute('aria-label'), 'Stop every agent in ' + project);
    assert.equal(await stop.getAttribute('aria-expanded'), 'false');
    assert.equal(await stop.getAttribute('aria-controls'), 'stopPop');
    assert.equal(await ask.count(), 0);
    await stop.click();
    await ask.waitFor();
    assert.equal(await stop.getAttribute('aria-expanded'), 'true');
    assert.equal(await ask.getAttribute('role'), 'dialog');
    assert.equal(await ask.getAttribute('aria-label'), 'Stop this project');
    assert.equal(await focused(page), 'stopYes');
    assert.equal((await page.locator('#stopName').innerText()).trim(), project);
    await page.waitForFunction(() => document.getElementById('stopPop').getBoundingClientRect().y > 0);
    const box = await ask.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height, 'the confirmation fits the viewport');
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-stop.png')});
    await page.locator('#stopNo').click();
    await ask.waitFor({state: 'detached'});
    assert.equal(await focused(page), 'stopBtn');
    assert.equal(await stop.getAttribute('aria-expanded'), 'false');
    await stop.focus();
    await page.keyboard.press('Enter');
    await ask.waitFor();
    await page.keyboard.press('Escape');
    await ask.waitFor({state: 'detached'});
    assert.equal(await focused(page), 'stopBtn');
    await stop.click();
    await ask.waitFor();
    const stage = await page.locator('#stage').boundingBox();
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height - 20);
    await ask.waitFor({state: 'detached'});
    await stop.click();
    await ask.waitFor();
    await page.getByRole('button', {name: 'Browse Projects', exact: true}).click();
    await ask.waitFor({state: 'detached'});
    await page.keyboard.press('Escape');
    await page.locator('#atlasSidebar').waitFor({state: 'hidden'});
    await stop.click();
    await ask.waitFor();
    await page.locator('#stopYes').click();
    await ask.waitFor({state: 'detached'});
    await page.locator('#stopTxt').filter({hasText: 'Stopped · Resume'}).waitFor();
    assert.equal(await stop.getAttribute('aria-label'), 'Stopped. Resume ' + project);
    assert.equal(await stop.getAttribute('aria-expanded'), null, 'a stopped Project resumes at once, with nothing to expand');
    assert.equal(await stop.evaluate(el => getComputedStyle(el, '::after').content), 'none');
    assert.equal(await page.locator('#plan').evaluate(el => el.classList.contains('halted')), true);
    await stop.click();
    await page.locator('#stopTxt').filter({hasText: /^Stop$/}).waitFor();
    assert.equal(await stop.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#plan').evaluate(el => el.classList.contains('halted')), false);
    await page.locator(width < 760 ? '#atlasMobileMap' : '#atlasOverview').click();
    await stop.waitFor({state: 'hidden'});
    assert.equal(await page.locator('#workspaceTools').isVisible(), false, 'the Coven scope has no Project tools');
  }));

  test('the status row names a pending approval once at ' + width + '×' + height, () => withPage(width, height, async page => {
    const alert = page.locator('#approvalPriority'), bar = page.locator('#projectHealthSummary'), line = page.locator('#projectHealthBlocker');
    await alert.waitFor();
    assert.equal(await page.locator('#approvalPriorityStatus').innerText(), 'Awaiting approval · Sample reviewer');
    assert.equal(await alert.getAttribute('data-project'), project);
    assert.equal(await bar.getAttribute('data-project'), project);
    // The bar's own line stays in its live region for assistive technology, clipped to a point.
    assert.match(await page.locator('#summary[role="status"]').evaluate(el => el.textContent), /Awaiting approval · Sample reviewer/);
    const clipped = await line.boundingBox();
    assert.ok(clipped.width <= 1 && clipped.height <= 1, 'the repeated line takes no room');
    const a = await alert.boundingBox(), b = await bar.boundingBox(), head = await page.locator('#workspaceBar').boundingBox(), stage = await page.locator('#stage').boundingBox();
    if (width > 1100) {
      assert.equal(a.y, b.y, 'the alert and the status bar share one row');
      assert.equal(a.height, b.height);
      assert.ok(Math.abs(a.x + a.width - b.x) <= 1);
      assert.ok(stage.y - head.y <= 48 + 36 + 1, 'header and status row take ' + (stage.y - head.y) + 'px');
    } else {
      assert.ok(b.y >= a.y + a.height - 1, 'the status bar follows the alert');
      assert.ok(b.height <= 45, 'the status bar is one touch row, ' + b.height + 'px');
    }
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-status.png')});
    if (width > 1100) {
      // Pointing at another Project from the Coven shows that Project's status; the alert is not about it.
      await page.locator('#atlasOverview').click();
      await page.locator('body[data-atlas-scope="coven"]').waitFor();
      await page.locator('.ghostfort[data-project="brand"]').hover();
      await page.locator('#projectHealthSummary[data-project="brand"]').waitFor();
      assert.equal(await alert.getAttribute('data-project'), project);
      assert.equal(await line.evaluate(el => el.classList.contains('repeated')), false);
    }
  }));
}
