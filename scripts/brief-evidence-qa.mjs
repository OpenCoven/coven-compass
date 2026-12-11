// Run through browser-qa-matrix with the external pinned Playwright installation.
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const [url, engine] = process.argv.slice(2);
const base = new URL(url);
const loopback = base.hostname === '127.0.0.1' ? base : new URL(base.pathname, 'http://127.0.0.1:18749/');
const fixtureSource = '?source=fixture&scenario=brief-retention-shortfall';
const retainedSource = '?source=retained#access=' + 'a'.repeat(43);
const browser = await ({chromium, webkit})[engine].launch();
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width, height:844}});
    if (base !== loopback) {
      let publicReads = 0;
      await page.route(base.origin + '/api/**', route => {
        publicReads++;
        return route.abort();
      });
      await page.goto(new URL(retainedSource, base).href);
      await page.getByText('Retained mission unavailable.', {exact:true}).waitFor();
      assert.equal(publicReads, 0, 'the public origin must reject the grant before reading the API');

      // Use the same served assets at the origin required by the owner-local guard.
      // Playwright fulfills the loopback requests without opening a listener.
      await page.route(loopback.origin + '/**', async route => {
        const request = new URL(route.request().url());
        if (request.pathname.startsWith('/api/')) return route.abort();
        const target = new URL(base);
        target.pathname = request.pathname;
        target.search = request.search;
        await route.fulfill({response:await route.fetch({url:target.href})});
      });
    }
    const mission = {principalId:'fixture-owner', missionId:'fixture-mission', statement:'Retention check', state:'completed', submittedAt:'2026-12-01T01:00:00Z', attempts:['fixture-attempt-1']};
    let configured = 21;
    const methods = [];
    await page.route(loopback.origin + '/api/retained-mission', route => route.fulfill({json:mission}));
    await page.route(loopback.origin + '/api/mission-attempt?**', route => {
      methods.push(route.request().method());
      if (configured === null) return route.fulfill({status:403});
      return route.fulfill({json:{...mission, attemptId:mission.attempts[0], verdict:'verified', reportSource:'mission-report',
        receiptDigest:'sha256:' + (configured === 21 ? 'a' : 'b').repeat(64),
        report:'Required retention: 30 days\nConfigured retention: ' + configured + ' days\nRetention shortfall: ' + (30-configured) + ' days'}});
    });
    for (const source of [fixtureSource, retainedSource]) {
      await page.goto(new URL(source, source === fixtureSource ? base : loopback).href);
      const card = page.locator('.retention-evidence');
      const summary = card.locator('summary');
      for (const value of source.includes('fixture') ? [21] : [21, 21, 30, null]) {
        configured = value;
        await summary.focus();
        // Measure after fonts settle so late layout changes cannot look like a scroll jump.
        await page.evaluate(async () => { await document.fonts.ready; });
        const top = await summary.evaluate(el => el.getBoundingClientRect().top);
        await summary.press('Enter');
        await card.getByText(value === null ? /Retention shortfall unknown/ : new RegExp((30-value) + ' days short')).waitFor();
        await card.getByText('Coven acceptance receipt not supplied').waitFor();
        await summary.press('Enter');
        await page.waitForFunction(() => !document.querySelector('.retention-evidence details').open);
        // The card empties when it closes. Wait for that: until it has, the next opening finds the last reading still
        // there, and the script closes the card again before a new reading is taken.
        await page.waitForFunction(() => !document.querySelector('.retention-evidence [role="status"]').hasChildNodes());
        assert.ok(await summary.evaluate(el => document.activeElement === el));
        assert.ok(Math.abs(top - await summary.evaluate(el => el.getBoundingClientRect().top)) < 2);
      }
    }
    assert.deepEqual(methods, ['GET','GET','GET','GET']);
    await page.close();
    console.log(engine, width, 'fixture and retained reader journeys passed');
  }
} finally { await browser.close(); }
