// Run through browser-qa-matrix with the external pinned Playwright installation.
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const [url, engine] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width, height:844}});
    const mission = {principalId:'fixture-owner', missionId:'fixture-mission', statement:'Retention check', state:'completed', submittedAt:'2026-12-01T01:00:00Z', attempts:['fixture-attempt-1']};
    let configured = 21;
    const methods = [];
    await page.route('**/api/retained-mission', route => route.fulfill({json:mission}));
    await page.route('**/api/mission-attempt?**', route => {
      methods.push(route.request().method());
      if (configured === null) return route.fulfill({status:403});
      return route.fulfill({json:{...mission, attemptId:mission.attempts[0], verdict:'verified', reportSource:'mission-report',
        receiptDigest:'sha256:' + (configured === 21 ? 'a' : 'b').repeat(64),
        report:'Required retention: 30 days\nConfigured retention: ' + configured + ' days\nRetention shortfall: ' + (30-configured) + ' days'}});
    });
    for (const source of ['?source=fixture&scenario=brief-retention-shortfall', '?source=retained#access=' + 'a'.repeat(43)]) {
      await page.goto(new URL(source, url).href);
      const card = page.locator('.retention-evidence');
      const summary = card.locator('summary');
      for (const value of source.includes('fixture') ? [21] : [21, 21, 30, null]) {
        configured = value;
        await summary.focus();
        const top = await summary.evaluate(el => el.getBoundingClientRect().top);
        await summary.press('Enter');
        await card.getByText(value === null ? /Retention shortfall unknown/ : new RegExp((30-value) + ' days short')).waitFor();
        await card.getByText('Coven acceptance receipt not supplied').waitFor();
        await summary.press('Enter');
        await page.waitForFunction(() => !document.querySelector('.retention-evidence details').open);
        assert.ok(await summary.evaluate(el => document.activeElement === el));
        assert.ok(Math.abs(top - await summary.evaluate(el => el.getBoundingClientRect().top)) < 2);
      }
    }
    assert.deepEqual(methods, ['GET','GET','GET','GET']);
    await page.close();
    console.log(engine, width, 'fixture and retained reader journeys passed');
  }
} finally { await browser.close(); }
