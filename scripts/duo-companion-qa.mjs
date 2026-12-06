// Run beside Playwright: node duo-companion-qa.mjs URL chromium|webkit <screenshots-directory>
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [url, engine, shots] = process.argv.slice(2);
const route = '#/project/psyche-build/mission/m-2?view=brief&detail=side';
const folded = {width: 461, height: 678};
const unfolded = {width: 951, height: 539};
const browser = await ({chromium, webkit})[engine].launch();
after(() => browser.close());

for (const [action, filename] of [
  ['Close details', 'close-details'],
  ['All missions', 'all-missions'],
]) {
  test('resize with Psyche open, then return through ' + action, async () => {
    const page = await browser.newPage({viewport: folded, isMobile: true, hasTouch: true, reducedMotion: 'reduce'});
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      const inspector = page.locator('#inspect');
      const title = inspector.getByRole('heading', {name: 'Source survey', exact: true});
      const brief = inspector.getByRole('tab', {name: 'Brief', exact: true, selected: true});
      await page.goto(new URL(route, url).href);
      await title.waitFor();
      await brief.waitFor();
      const initialRoute = page.url();
      await inspector.locator('[data-focus="ask-psyche"]').tap();
      const minimize = page.getByRole('button', {name: 'Minimize to corner', exact: true});
      await minimize.waitFor();
      await page.setViewportSize(unfolded);
      await page.waitForFunction(({width, height}) => innerWidth === width && innerHeight === height, unfolded);
      await minimize.tap();
      await title.waitFor();
      await brief.waitFor();
      assert.equal(page.url(), initialRoute, 'resizing and dismissing Psyche preserves the Brief route');

      await inspector.getByRole('button', {name: action, exact: true}).tap();
      const target = action === 'Close details'
        ? page.getByRole('button', {name: 'Open details', exact: true}).and(page.locator(':focus'))
        : page.locator('#atlasMissionBrowser .atlas-mission-row:focus').filter({hasText: 'Source survey'});
      await target.waitFor();
      if (action === 'Close details') {
        assert.equal(await page.locator('#missionSummaryTitle').innerText(), 'Source survey');
      } else {
        assert.equal(await target.getAttribute('aria-current'), 'true');
      }
      assert.ok(await target.evaluate(el => el === document.activeElement));
      assert.deepEqual(errors, []);
      if (shots) await page.screenshot({path: join(shots, filename + '.png')});
    } finally { await page.close(); }
  });
}
