// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
after(() => browser.close());

async function inPage(viewport, path, run) {
  const page = await browser.newPage({viewport, hasTouch: viewport.width < 1000, reducedMotion: 'reduce'});
  page.setDefaultTimeout(5000);
  try {
    await page.goto(new URL(path, base).href);
    await run(page);
  } finally {
    await page.close();
  }
}

async function assertDisclosures(page) {
  const problems = await page.locator('details > summary:visible, .disclosure-control[aria-expanded]:visible').evaluateAll(controls =>
    controls.flatMap(control => {
      const native = control.tagName === 'SUMMARY';
      const style = getComputedStyle(control);
      const expanded = native ? control.parentElement.open : control.getAttribute('aria-expanded') === 'true';
      const marker = getComputedStyle(control, '::after').content;
      const expected = expanded ? '−' : '+';
      const hasVisibleLabel = Array.from(control.childNodes).some(node => {
        if (node.nodeType !== Node.TEXT_NODE && node.nodeType !== Node.ELEMENT_NODE) return false;
        if (node.nodeType === Node.ELEMENT_NODE && node.matches('svg, .sr, [hidden], [aria-hidden="true"]')) return false;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        return rect.width > 2 && rect.height > 2 && /[\p{L}\p{N}]/u.test(node.textContent);
      });
      if (!hasVisibleLabel || !marker.includes(expected) || control.querySelector('.chev') ||
          (native && (style.listStyleType !== 'none' || style.display === 'list-item'))) {
        return [control.outerHTML.slice(0, 260)];
      }
      return [];
    }));
  assert.deepEqual(problems, [], 'each visible disclosure has a label, shared state marker and no native marker');
}

async function toggleWithKeyboard(control) {
  await control.focus();
  await control.press('Space');
  assert.equal(await control.evaluate(el => el.tagName === 'SUMMARY' ? el.parentElement.open : el.getAttribute('aria-expanded') === 'true'), true);
  assert.equal(await control.evaluate(el => el === document.activeElement && el.matches(':focus-visible') &&
    getComputedStyle(el).outlineStyle !== 'none' && parseFloat(getComputedStyle(el).outlineWidth) >= 2), true);
}

for (const viewport of [{width: 1440, height: 900}, {width: 320, height: 640}, {width: 667, height: 375}]) {
  test('disclosures stay labeled and keyboard operable at ' + viewport.width, async () => {
    await inPage(viewport, '?display=compare#/project/psyche-build', async page => {
      const format = page.getByRole('group', {name:'Comparison format'});
      const table = format.getByRole('button', {name:'Table'});
      await table.press('Space');
      assert.equal(await table.getAttribute('aria-pressed'), 'true');
      assert.ok(await page.locator('#readerEquivalent table').isVisible());
      await assertDisclosures(page);
      await format.getByRole('button', {name:'Chart'}).click();
      assert.ok(await page.locator('.reader-chart').isVisible());
      assert.equal(await page.locator('#readerEquivalent table').count(), 0);

      await page.goto(new URL('#/project/psyche-build', base).href);
      if (viewport.width < 1000) {
        const nav = page.locator('.atlas-mobile-views');
        await nav.waitFor();
        const camera = page.locator('#atlasMobileView');
        assert.equal(await camera.innerText(), 'Camera');
        assert.ok((await nav.boundingBox()).height <= 56, 'the camera disclosure preserves a single compact navigation row');
        await assertDisclosures(page);
      }
      const tools = page.locator('#workspaceTools > summary');
      await toggleWithKeyboard(tools);
      await assertDisclosures(page);
      await page.locator('#traceBox > summary').click();
      await page.getByRole('button', {name: 'Events', exact: true}).click();
      await page.locator('#traceEv summary').first().waitFor();
      await assertDisclosures(page);
    });
  });
}

test('modal backdrop uses cancel behavior, while a drag or inside click leaves it open', async () => {
  await inPage({width: 1440, height: 900}, '?display=table#/coven', async page => {
    const opener = page.locator('#approvalPriority');
    const modal = page.locator('#approvalDialog');
    await opener.click();
    await modal.waitFor();
    const evidence = modal.locator('.approval-evidence > summary');
    await toggleWithKeyboard(evidence);
    await assertDisclosures(page);
    const card = await modal.locator('.approval-evidence > .cf-r').evaluate(el => ({
      fill: getComputedStyle(el).backgroundColor,
      surface: getComputedStyle(el.closest('[role="dialog"]')).backgroundColor,
      edge: getComputedStyle(el).borderBottomWidth,
    }));
    assert.notEqual(card.fill, card.surface, 'evidence body has its own card surface');
    assert.notEqual(card.fill, 'rgba(0, 0, 0, 0)');
    assert.equal(card.edge, '1px');

    const heading = modal.locator('#approvalHeading');
    const from = await heading.boundingBox();
    await page.mouse.click(from.x + 10, from.y + 5);
    assert.ok(await modal.isVisible());
    await page.mouse.move(from.x + 10, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(6, 6, {steps: 5});
    await page.mouse.up();
    assert.ok(await modal.isVisible(), 'dragging out from the content does not dismiss');
    await page.mouse.click(6, 6);
    await modal.waitFor({state: 'hidden'});
    assert.ok(await opener.evaluate(el => el === document.activeElement));
    assert.ok(await opener.isVisible(), 'no decision was made by dismissal');

    const labButton = page.locator('#atlasLab');
    await labButton.click();
    const lab = page.locator('.csl-dialog');
    await lab.waitFor();
    await assertDisclosures(page);
    await page.mouse.click(6, 6);
    await lab.waitFor({state: 'hidden'});
    await page.waitForFunction(() => document.activeElement?.id === 'atlasLab');
  });
});

test('a backdrop tap dismisses the Project evidence modal at phone width', async () => {
  await inPage({width: 390, height: 844}, '#/project/psyche-build', async page => {
    const opener = page.locator('#viewProjectEvidence');
    await opener.tap();
    const dialog = page.locator('#projectEvidence');
    await dialog.waitFor();
    await dialog.locator('#projectEvidenceBrowser > summary').press('Enter');
    const mark = dialog.locator('#projectEvidenceMarks summary').first();
    await mark.waitFor();
    await toggleWithKeyboard(mark);
    await assertDisclosures(page);
    await page.touchscreen.tap(2, 2);
    await dialog.waitFor({state: 'hidden'});
    assert.ok(await opener.evaluate(el => el === document.activeElement));
  });
});

for (const width of [390, 1440]) {
  for (const [view, openerSelector, dialogSelector] of [
    ['table', 'tr[data-mission="m-2"] .reader-request', '#reviewQueue'],
    ['map', '#viewProjectEvidence', '#projectEvidence'],
  ]) {
    test(view + ' dialog remains reachable after height changes at double scale, width ' + width, async () => {
      await inPage({width, height:840}, '?display=' + view + '#/project/psyche-build', async page => {
        await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
        const opener = page.locator(openerSelector);
        await opener.press('Enter');
        const dialog = page.locator(dialogSelector);
        await dialog.waitFor();
        await page.setViewportSize({width, height:520});
        if (view === 'map') {
          await dialog.locator('#projectEvidenceBrowser > summary').press('Enter');
          await dialog.getByRole('searchbox').fill('astra');
          await dialog.locator('#projectEvidenceMarks details:visible summary').last().focus();
        }
        const close = dialog.getByRole('button', {name:/close/i}).first();
        await close.scrollIntoViewIfNeeded();
        const rect = await close.boundingBox();
        assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= 521 && rect.x >= 0 && rect.x + rect.width <= width + 1, JSON.stringify(rect));
        await close.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.ok(await opener.evaluate(el => el === document.activeElement));
      });
    });
  }
}
