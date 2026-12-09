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

// Review round (2026-12-09).
// psyche-build has requests waiting, so its header has no Inbox button; coven-cave has none, so it has one.
for (const [name, inbox] of [['psyche-build', false], ['coven-cave', true]]) {
  test('every header control stays inside the bar on a phone, stopped or not, ' + (inbox ? 'with' : 'without') + ' the Inbox button', async () => {
    for (const width of [320, 360, 390]) {
      await withPage(width, 800, async page => {
        await page.evaluate(key => { location.hash = '#/project/' + key; }, name);
        await page.locator('#needBtn').waitFor({state: inbox ? 'visible' : 'hidden'});
        const fit = () => page.evaluate(() => {
          const bar = document.getElementById('workspaceBar').getBoundingClientRect();
          const controls = [...document.querySelectorAll('#atlasHeader :is(a, button, summary)')].filter(node => node.getClientRects().length && !node.closest('#workspaceUtilities'));
          const rects = controls.map(node => [node.id || node.textContent.trim(), node.getBoundingClientRect()]);
          return {
            outside: rects.filter(([, r]) => r.left < bar.left - 0.5 || r.right > bar.right + 0.5).map(([id, r]) => [id, Math.round(r.left), Math.round(r.right)]),
            overlapping: rects.flatMap(([a, r], i) => rects.slice(i + 1).filter(([, s]) => r.left < s.right - 0.5 && s.left < r.right - 0.5).map(([b]) => a + ' over ' + b)),
            small: rects.filter(([id, r]) => id !== 'stopBtn' && (r.width < 40 || r.height < 44)).map(([id]) => id),
            stop: Math.round(document.getElementById('stopBtn').getBoundingClientRect().width),
            label: (() => { const text = document.getElementById('stopTxt'); return [text.textContent, text.scrollWidth - text.clientWidth]; })(),
          };
        });
        const before = await fit();
        assert.deepEqual([before.outside, before.overlapping, before.small], [[], [], []], width + ': ' + JSON.stringify(before));
        assert.deepEqual(before.label, ['Stop', 0]);
        await page.locator('#stopBtn').tap();
        await page.locator('#stopYes').tap();
        await page.locator('#stopBtn[data-stopped="true"]').waitFor();
        // The button's padding and colours change in a transition; measure it at rest.
        await page.locator('#stopBtn').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
        const stopped = await fit();
        assert.deepEqual([stopped.outside, stopped.overlapping, stopped.small], [[], [], []], width + ' stopped: ' + JSON.stringify(stopped));
        assert.equal(stopped.label[0], 'Stopped · Resume');
        assert.ok(stopped.stop >= 80, 'the stopped button keeps a readable width: ' + stopped.stop);
        // The label is whole wherever it can be; only the narrowest phone with the Inbox button shortens it.
        if (!(width === 320 && inbox)) assert.ok(stopped.label[1] <= 0, width + ': the stopped label is whole: ' + stopped.label[1]);
        assert.equal(await page.locator('#stopBtn').getAttribute('aria-label'), 'Stopped. Resume ' + name, 'the name is whole either way');
      });
    }
  });
}

test('Escape closes what is open under a header tooltip, not just the tooltip', () => withPage(1440, 900, async page => {
  await page.evaluate(() => { location.hash = '#/project/coven-cave/mission/m-2?view=brief&detail=side'; });
  const inspector = page.locator('#inspect');
  await inspector.waitFor();
  await page.locator('#atlasMissions').hover();
  await page.locator('[data-slot="tooltip-content"]').first().waitFor();
  await page.keyboard.press('Escape');
  await inspector.waitFor({state: 'hidden'});
  await page.locator('[data-slot="tooltip-content"]').first().waitFor({state: 'detached'});
}));

test('beside the approval alert, a long blocker shortens and the Project bar keeps its name and View evidence', () => withPage(1280, 800, async page => {
  await page.locator('#atlasOverview').click();
  await page.locator('#approvalPriority').waitFor();
  const read = () => page.evaluate(() => {
    const row = document.getElementById('workspaceStatus').getBoundingClientRect(), bar = document.getElementById('projectHealthSummary').getBoundingClientRect();
    const name = document.getElementById('projectHealthName').getBoundingClientRect(), evidence = document.getElementById('viewProjectEvidence').getBoundingClientRect();
    return {shared: Math.abs(bar.top - document.getElementById('approvalPriority').getBoundingClientRect().top) < 2, name: Math.round(name.width), inside: evidence.right <= row.right + 0.5 && bar.right <= row.right + 0.5, share: bar.width / row.width};
  });
  const before = await read();
  assert.ok(before.shared && before.inside && before.name > 0, JSON.stringify(before));
  // The sample has one Project with requests, so its blocker repeats the alert and is hidden. A second Project's
  // blocker would show here; the row is given one to hold.
  await page.evaluate(() => {
    const blocker = document.getElementById('projectHealthBlocker');
    blocker.className = ''; blocker.hidden = false; blocker.textContent = 'Awaiting approval · A reviewer whose name is longer than the bar can hold';
  });
  const after = await read();
  assert.ok(after.inside, 'View evidence stays inside the row: ' + JSON.stringify(after));
  assert.equal(after.name, before.name, 'the Project keeps its name');
  assert.ok(after.share <= 0.4 + 0.001, 'the bar keeps to its share: ' + after.share);
}));

// Review round (2026-12-09): WebKit drops a click whose pressed node is replaced before the release. The page
// rewrote the Trace button's label every tick, so about one press in thirty on Trace was lost (browser-qa's compact
// map check failed on it, on main too).
test('a slow press on Trace in Tools opens it, and nothing inside the Trace and Ward buttons is replaced while the map runs', () => withPage(1440, 900, async page => {
  await page.locator('#workspaceTools > summary').click();
  const summary = page.locator('#traceBox > summary');
  await summary.waitFor();
  const replaced = await page.evaluate(() => new Promise(resolve => {
    const seen = [];
    const watch = new MutationObserver(list => { for (const m of list) if (m.removedNodes.length) seen.push((m.target.id || m.target.nodeName) + ' lost ' + m.removedNodes.length); });
    for (const node of document.querySelectorAll('#traceBox > summary, #ward > summary')) watch.observe(node, {subtree: true, childList: true});
    setTimeout(() => { watch.disconnect(); resolve(seen); }, 2500);
  }));
  assert.deepEqual(replaced, [], 'the buttons keep their nodes across ticks');
  // A press held across at least one tick, then released on the same spot, is one click.
  const at = await summary.locator('#traceKind').evaluate(node => { const box = node.parentElement.getBoundingClientRect(); return {x: box.left + box.width / 2, y: box.top + box.height / 2}; });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  await page.waitForFunction(() => document.getElementById('traceBox').open);
  await page.locator('#traceImport').waitFor();
}));
