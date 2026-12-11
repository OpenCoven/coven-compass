// The page a projection source other than the simulation shows, as a shadcn island (Card, Alert, Empty, Table).
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

async function withPage(width, height, query, run, prepare) {
  const touch = width < 1000;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (prepare) await prepare(page);
    await page.goto(new URL(query, base).href);
    await page.locator('.pv-status .pv-badge').filter({hasNotText: 'Loading'}).waitFor();
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png'), fullPage: true}) : null;
const SOURCES = ['simulation', 'observation', 'fixture: fresh', 'fixture: stale', 'fixture: empty', 'fixture: partial', 'fixture: disconnected', 'fixture: unsupported-version', 'fixture: brief-rubric-pass'];
// One page: a card, labelled by its heading, with the status as a polite live region and the source links in its footer.
async function frame(page, {state, label, current}) {
  const main = page.getByRole('main', {name: await page.locator('#projectionTitle').innerText()});
  assert.equal(await main.count(), 1);
  assert.ok(await main.evaluate(node => node.classList.contains('projection-view')));
  assert.equal(await main.locator('[data-slot="card"]').count(), 1);
  assert.equal(await page.getByRole('heading', {level: 1}).count(), 1);
  const status = main.locator('[data-slot="alert"]');
  assert.equal(await status.count(), 1);
  assert.deepEqual(await status.evaluate(node => [node.className.includes('pv-status'), node.getAttribute('role'), node.getAttribute('aria-live'), node.dataset.state]), [true, 'status', 'polite', state]);
  assert.equal(await status.locator('.pv-badge').innerText().then(text => text.toLowerCase()), label.toLowerCase());
  assert.equal(await status.locator('.pv-badge').textContent(), label);
  const links = page.getByRole('navigation', {name: 'Projection sources'}).getByRole('link');
  assert.deepEqual(await links.allInnerTexts(), SOURCES);
  assert.deepEqual(await links.evaluateAll(all => all.filter(link => link.getAttribute('aria-current') === 'page').map(link => link.textContent)), current ? [current] : []);
  assert.ok(await links.evaluateAll(all => all.every(link => link.dataset.slot === 'button' && getComputedStyle(link).textDecorationLine === 'none')), 'the source links are buttons, not bare links');
  assert.equal(await page.getByRole('link', {name: 'Return to simulation'}).count(), 1, 'one way back');
  assert.ok(await page.evaluate(() => document.getElementById('app').hidden && !document.getElementById('atlasHeader')), 'the simulation never boots');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways page scroll');
  return {main, status, links};
}

for (const [query, name, message] of [
  ['?source=fixture&scenario=does-not-exist', 'an unknown fixture scenario', /That fixture scenario does not exist\. Known scenarios: fresh, empty, stale, partial, disconnected, unsupported-version\./],
  ['?source=live', 'an unknown source', /Unknown projection source\. Choose simulation, fixture, observation or coven\. Requested "live"\./],
  ['?source=fixture&scenario=disconnected', 'a disconnected source', /The projection source is disconnected\. No Projects are shown, and no sample data is substituted\./],
]) {
  test(name + ' says what is wrong, shows no Projects, and offers the way back', async () => {
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
      await withPage(width, height, query, async (page, touch) => {
        const {main, status} = await frame(page, {state: 'unavailable', label: 'Unavailable', current: query.includes('disconnected') ? 'fixture: disconnected' : null});
        assert.match(await status.innerText(), message);
        assert.match(await status.innerText(), /\(not authoritative\)/);
        assert.equal(await status.locator('svg').count(), 1, 'the alert has its icon');
        const empty = main.locator('[data-slot="empty"]');
        assert.equal(await empty.count(), 1);
        assert.equal(await empty.locator('[data-slot="empty-title"]').innerText(), 'No Projects shown');
        const back = empty.getByRole('link', {name: 'Return to simulation'});
        assert.equal(await back.getAttribute('data-slot'), 'button');
        const reach = await back.boundingBox();
        assert.ok(reach.y >= 0 && reach.y + reach.height <= height, 'the way back is on the first screen: ' + JSON.stringify(reach));
        assert.ok(await main.locator('.pv-table').evaluate(node => node.hasAttribute('hidden') && !node.querySelector('tr')), 'no table');
        assert.equal(await main.locator('.pv-scroll').isVisible(), false);
        // Top to bottom: the heading, the status, the empty state, the sources.
        const tops = await page.evaluate(() => ['#projectionTitle', '.pv-status', '[data-slot="empty"]', 'nav[aria-label="Projection sources"]'].map(selector => document.querySelector(selector).getBoundingClientRect().top));
        assert.deepEqual([...tops].sort((a, b) => a - b), tops);
        if (touch) {
          for (const link of await main.getByRole('link').all()) assert.ok((await link.boundingBox()).height >= 44, await link.innerText() + ' is a 44px target');
        }
        if (width === 1440) {
          const card = await main.locator('[data-slot="card"]').boundingBox();
          assert.ok(Math.abs(card.x + card.width / 2 - 720) <= 1 && card.width <= 736, 'a centred column: ' + JSON.stringify(card));
        }
        await shot(page, `${width}x${height}-${query.replace(/[^a-z-]+/g, '-').replace(/^-/, '')}`);
        if (touch) await back.tap(); else await back.click();
        await page.waitForURL(url => url.searchParams.get('source') === 'simulation');
        await page.locator('#atlasHeader').waitFor();
        assert.equal(await page.evaluate(() => document.getElementById('app').hidden), false, 'the simulation is back');
        assert.equal(await page.locator('.projection-view').count(), 0);
      });
    }
  });
}

test('a fixture with Projects lists them in a table, with the way back in the header', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await withPage(width, height, '?source=fixture&scenario=fresh', async (page, touch) => {
      const {main, status} = await frame(page, {state: 'fresh', label: 'Fixture · fresh', current: 'fixture: fresh'});
      assert.match(await status.innerText(), /This is static fixture data, not live Coven data\./);
      assert.ok(Number.isFinite(Date.parse(await status.locator('time').getAttribute('datetime'))));
      assert.equal(await main.locator('[data-slot="empty"]').count(), 0);
      assert.equal(await main.locator('[data-slot="card-header"]').getByRole('link', {name: 'Return to simulation'}).count(), 1);
      const table = main.locator('.pv-scroll table.pv-table[data-slot="table"]');
      assert.equal(await table.count(), 1);
      assert.equal(await table.locator('caption').innerText(), 'Projects');
      assert.deepEqual(await table.locator('th').evaluateAll(all => all.map(th => [th.textContent, th.scope])), ['Name', 'Root', 'Cave id', 'Missions', 'Agents', 'Needs you'].map(name => [name, 'col']));
      assert.equal(await table.locator('tbody tr').count(), 3);
      assert.deepEqual(await table.locator('tbody tr').first().locator('td').evaluateAll(all => all.map(td => [td.dataset.label, td.textContent])),
        [['Name', 'Compass'], ['Root', '/fixture/workspace/coven-compass'], ['Cave id', 'fxtA1b2C3d4'], ['Missions', 'unknown'], ['Agents', 'unknown'], ['Needs you', 'unknown']]);
      assert.ok(await main.locator('.pv-scroll').evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'the table fits');
      if (touch) {
        // On a phone each Project is a block of labelled lines; the column headings are not shown.
        assert.equal(await table.locator('thead').isVisible(), false);
        assert.equal(await table.locator('tbody td').first().evaluate(td => getComputedStyle(td, '::before').content), '"Name"');
      } else {
        assert.ok(await table.locator('thead').isVisible());
      }
      await shot(page, `${width}x${height}-fixture-fresh`);
    });
  }
});

test('a complete observation with no Projects says so in the status and still offers the way back', () => withPage(1440, 900, '?source=fixture&scenario=empty', async page => {
  const {main, status} = await frame(page, {state: 'fresh', label: 'Fixture · fresh', current: 'fixture: empty'});
  assert.match(await status.innerText(), /No Projects in this complete observation\./);
  assert.equal(await main.locator('[data-slot="empty"]').getByRole('link', {name: 'Return to simulation'}).count(), 1);
  assert.ok(await main.locator('.pv-table').evaluate(node => node.hasAttribute('hidden')));
}));

test('a Brief policy case keeps its own view inside the card', () => withPage(1440, 900, '?source=fixture&scenario=brief-rubric-pass', async page => {
  const {main} = await frame(page, {state: 'synthetic', label: 'Fixture · synthetic', current: 'fixture: brief-rubric-pass'});
  assert.equal(await page.locator('#projectionTitle').innerText(), 'Coven Compass · Brief policy case');
  assert.equal(await main.locator('[data-slot="card"] .pv-brief .bp').count(), 1);
  assert.equal(await main.locator('.pv-brief').count(), 1);
  assert.ok(await main.locator('.pv-brief nav a[aria-current="page"]').isVisible());
  assert.equal(await main.locator('[data-slot="empty"]').count(), 0);
  assert.equal(await main.locator('[data-slot="card-header"]').getByRole('link', {name: 'Return to simulation'}).count(), 1);
}));

test('a Brief policy case that does not exist says so, and is not a page with no Projects', async () => {
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
    await withPage(width, height, '?source=fixture&scenario=brief-does-not-exist', async page => {
      const {main, status} = await frame(page, {state: 'unavailable', label: 'Unavailable', current: null});
      assert.equal(await page.locator('#projectionTitle').innerText(), 'Coven Compass · Brief policy case');
      assert.match(await status.innerText(), /does not exist/);
      assert.equal(await main.locator('[data-slot="empty"]').count(), 0, 'no empty Projects state');
      assert.doesNotMatch(await main.innerText(), /No Projects/);
      const back = main.locator('[data-slot="card-header"]').getByRole('link', {name: 'Return to simulation'});
      assert.equal(await back.count(), 1, 'the way back is in the header');
      const reach = await back.boundingBox();
      assert.ok(reach.y >= 0 && reach.y + reach.height <= height, 'and on the first screen: ' + JSON.stringify(reach));
    });
  }
});

test('a source line too long for the page wraps', () => withPage(390, 844, '?source=' + 'x'.repeat(240), async page => {
  await page.locator('#projectionTitle').waitFor();
  const [page_, line] = await page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('.pv-source').getBoundingClientRect().right]);
  assert.ok(page_ <= 390 && line <= 390, 'no sideways page scroll: ' + JSON.stringify([page_, line]));
}));

test('without the island bundle the page still shows the state and never the simulation', () => withPage(1440, 900, '?source=fixture&scenario=does-not-exist', async page => {
  assert.equal(await page.locator('[data-slot="card"]').count(), 0, 'the plain page');
  assert.deepEqual(await page.locator('.pv-status').evaluate(node => [node.getAttribute('role'), node.dataset.state, node.querySelector('.pv-badge').textContent]), ['status', 'unavailable', 'Unavailable']);
  assert.match(await page.locator('.pv-status').innerText(), /That fixture scenario does not exist/);
  assert.ok(await page.evaluate(() => document.getElementById('app').hidden));
  assert.equal(await page.getByRole('navigation', {name: 'Projection sources'}).getByRole('link').count(), SOURCES.length);
}, page => page.route('**/ui/islands.js', route => route.abort())));
