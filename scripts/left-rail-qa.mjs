// The left rail islands: the Project directory and the mission browser, as a rail with a pointer and a sheet on touch.
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());
const project = 'psyche-build';

async function withPage(width, height, run, route = '#/project/' + project) {
  const touch = width <= 1100 || height < 500;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL('?display=map' + route, base).href);
    await page.locator('#atlasBrowse').waitFor();
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const box = locator => locator.boundingBox();
const focused = page => page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.dataset.mission || document.activeElement.dataset.project));
const press = (locator, touch) => touch ? locator.tap() : locator.click();
async function targets(panel, floor) {
  for (const control of await panel.locator(':is(button, input, select):visible').all()) {
    const size = await box(control), name = await control.evaluate(el => el.id || el.dataset.mission || el.dataset.project || el.dataset.total || el.textContent);
    assert.ok(size.height >= floor, name + ' is ' + size.height + 'px tall, under ' + floor);
  }
}

for (const [width, height] of [[1440, 900], [1180, 760], [390, 844], [844, 390]]) {
  test('the Project rail keeps its place, names and targets at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const rail = page.locator('#atlasSidebar'), browse = page.locator('#atlasBrowse');
    await press(browse, touch);
    await rail.waitFor();
    assert.equal(await browse.getAttribute('aria-expanded'), 'true');
    assert.equal(await rail.getAttribute('aria-labelledby'), 'atlasProjectsTitle');
    assert.equal(await page.locator('#atlasProjectsTitle').innerText(), 'Projects');
    assert.equal(await page.locator('#atlasProjectBadge').innerText(), '4');
    const at = await box(rail), stage = await box(page.locator('#stage'));
    if (touch) {
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.width <= width && at.y + at.height <= height, 'the sheet fits the viewport');
    } else {
      // A rail: flush with the map's left edge and as tall as the map.
      assert.ok(Math.abs(at.x - stage.x) <= 1 && Math.abs(at.y - stage.y) <= 1, 'the rail starts at the map\'s corner');
      assert.ok(Math.abs(at.height - stage.height) <= 2, 'the rail is ' + at.height + 'px tall, the map ' + stage.height);
      assert.equal(at.width, 288);
    }
    await targets(rail, touch ? 44 : 28);
    const current = rail.locator('.atlas-project[aria-current="true"]');
    assert.equal(await current.getAttribute('data-project'), project);
    assert.match(await current.getAttribute('aria-label'), /^psyche-build, 4 missions, \d+ agents, 3 requests need you\. Missions: /);
    assert.equal(await current.evaluate(el => getComputedStyle(el).borderInlineStartWidth), '3px', 'the current Project is marked without colour alone');
    assert.equal(await rail.locator('li:has(> [data-project="psyche-build"]) .atlas-project-state').innerText(), '3 requests');
    assert.equal(await rail.locator('li:has(> [data-project="brand"]) .atlas-project-state').innerText(), 'Dormant');
    assert.equal(await rail.locator('li:has(> [data-project="ui"]) .atlas-project-state').count(), 0);
    // Rows are a list, each a button; nothing overflows sideways.
    assert.equal(await rail.locator('ul#atlasProjects > li > button.atlas-project').count(), 4);
    assert.ok(await rail.evaluate(el => [el, ...el.querySelectorAll('.atlas-directory-results, #atlasProjects, #atlasProjectTools')].every(node => node.scrollWidth <= node.clientWidth + 1)), 'no part scrolls sideways');
    for (const name of ['Open Project capture', 'Sample layout', 'Map key']) assert.ok(await rail.getByRole('button', {name, exact: true}).isVisible(), name);
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-projects.png')});
    await page.keyboard.press('Escape');
    await rail.waitFor({state: 'hidden'});
    assert.equal(await focused(page), 'atlasBrowse');
    assert.equal(await browse.getAttribute('aria-expanded'), 'false');
  }));

  test('the mission rail keeps its place, filters and rows at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const rail = page.locator('#atlasMissionBrowser');
    const opener = page.locator(await page.locator('#atlasMissions').isVisible() ? '#atlasMissions' : '#atlasMobileMissions');
    await press(opener, touch);
    await rail.waitFor();
    assert.equal(await focused(page), 'atlasMissionSearch');
    assert.equal(await page.getByRole('searchbox', {name: 'Find a mission'}).getAttribute('id'), 'atlasMissionSearch');
    assert.equal(await page.locator('#atlasMissionCount').innerText(), '4 missions in psyche-build');
    const at = await box(rail), stage = await box(page.locator('#stage'));
    if (touch) assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.width <= width && at.y + at.height <= height, 'the sheet fits the viewport');
    else {
      assert.ok(Math.abs(at.x - stage.x) <= 1 && Math.abs(at.y - stage.y) <= 1 && Math.abs(at.height - stage.height) <= 2, 'the rail runs down the map\'s left edge');
      assert.equal(at.width, 352);
    }
    await targets(rail, touch ? 44 : 28);
    const rows = rail.locator('.atlas-mission-row:visible');
    assert.equal(await rows.count(), 4);
    const first = rows.first();
    assert.match(await first.getAttribute('aria-label'), /^Review readiness, psyche-build, Needs you, \d+ agents, 2 pending requests\. .+\. Open mission details$/);
    assert.equal(await first.locator('.atlas-pending').innerText(), '2 pending requests');
    assert.equal(await first.locator('.atlas-mission-meta').isVisible(), false, 'the pending count stands in for the state');
    assert.equal(await first.locator('.atlas-mission-project').isVisible(), false, 'one Project is chosen');
    assert.ok(await first.locator('.atlas-mission-seal svg').isVisible());
    assert.equal(await rows.nth(2).locator('.atlas-mission-meta').innerText(), 'Active');
    // The filters are native selects, each named by its visible label.
    await rail.getByRole('combobox', {name: 'Project', exact: true}).selectOption('');
    assert.equal(await page.locator('#atlasMissionCount').innerText(), '7 missions across all Projects');
    assert.equal(await rows.first().locator('.atlas-mission-project').innerText(), project);
    await rail.getByRole('combobox', {name: 'State', exact: true}).selectOption('sealed');
    assert.match(await page.locator('#atlasMissionCount').innerText(), /^\d of 7 missions across all Projects$/);
    assert.ok(await page.locator('#atlasMissionReset').isVisible());
    await page.locator('#atlasMissionSearch').fill('no such mission');
    assert.equal(await rows.count(), 0);
    assert.equal(await page.locator('#atlasMissionEmpty').innerText(), 'No matching missions. Try another search or clear the filters.');
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-missions-empty.png')});
    await press(page.locator('#atlasMissionReset'), touch);
    assert.equal(await rows.count(), 7);
    assert.equal(await focused(page), 'atlasMissionSearch');
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-missions.png')});
    // Arrow keys walk the rows; a row opens its mission and closes the rail.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.querySelector('.atlas-mission-title').title), 'Source survey');
    await page.keyboard.press('Enter');
    await rail.waitFor({state: 'hidden'});
    await page.locator('#inspect').waitFor();
  }));
}

test('search narrows Projects, lists matching missions after them and keeps the keyboard\'s place', () => withPage(1440, 900, async page => {
  const rail = page.locator('#atlasSidebar'), search = page.locator('#atlasProjectSearch');
  await page.locator('#atlasBrowse').focus();
  await page.keyboard.press('Enter');
  await rail.waitFor();
  assert.equal(await focused(page), 'atlasProjectSearch', 'opening from the keyboard starts in search');
  assert.equal(await page.locator('#atlasProjectClear').isVisible(), false);
  await search.fill('re');
  assert.equal(await page.locator('#atlasProjectsTitle').innerText(), 'Search results');
  assert.deepEqual(await rail.locator('.atlas-project:visible').evaluateAll(rows => rows.map(row => row.dataset.mission ? 'mission' : 'project')).then(kinds => kinds.join(' ').replace(/(mission ?)+$/, 'missions')), 'missions');
  const count = await rail.locator('.atlas-search-mission').count();
  assert.ok(count >= 2);
  assert.equal(await page.locator('#atlasProjectCount').innerText(), '0 Projects · ' + count + ' missions');
  assert.equal(await page.locator('#atlasProjectBadge').innerText(), String(count));
  if (shots) await page.screenshot({path: join(shots, '1440x900-search.png')});
  // A focused result that the next query drops hands focus back to the search field.
  await page.keyboard.press('ArrowDown');
  const held = await page.evaluate(() => document.activeElement.querySelector('.atlas-search-title').title);
  await page.evaluate(() => { const input = document.getElementById('atlasProjectSearch'); input.value = 'psyche'; input.dispatchEvent(new Event('input', {bubbles: true})); });
  assert.equal(await rail.locator('.atlas-search-mission').filter({hasText: held}).count(), 0);
  assert.equal(await focused(page), 'atlasProjectSearch');
  assert.deepEqual(await rail.locator('.atlas-project:visible').evaluateAll(rows => rows.map(row => row.dataset.project + (row.dataset.mission ? ' mission' : ''))), ['psyche-build']);
  await search.fill('zzz');
  assert.ok(await page.locator('#atlasProjectEmpty').isVisible());
  await page.locator('#atlasProjectClear').click();
  assert.equal(await focused(page), 'atlasProjectSearch');
  assert.equal(await rail.locator('.atlas-project:visible').count(), 4);
  assert.equal(await page.locator('#atlasProjectsTitle').innerText(), 'Projects');
}));

test('the sample layout page shares the rail and returns to the directory', () => withPage(1440, 900, async page => {
  const rail = page.locator('#atlasSidebar');
  await page.locator('#atlasBrowse').click();
  await page.locator('#atlasOpenLayout').click();
  assert.equal(await page.locator('#atlasProjectsTitle').innerText(), 'Sample layout');
  assert.equal(await focused(page), 'atlasLayoutBack');
  assert.equal(await page.locator('#atlasLayoutSize').innerText(), '4 projects on the map');
  assert.equal(await rail.locator('#atlasLayoutPresets button').count(), 5);
  assert.equal(await page.getByLabel('Custom total').getAttribute('id'), 'atlasCustomCount');
  for (const id of ['atlasProjectDirectory', 'atlasProjectTools', 'atlasNewProject', 'atlasProjectBadge']) assert.equal(await page.locator('#' + id).isVisible(), false, id);
  if (shots) await page.screenshot({path: join(shots, '1440x900-layout.png')});
  await page.locator('#atlasLayoutBack').click();
  assert.equal(await focused(page), 'atlasOpenLayout');
  assert.ok(await page.locator('#atlasProjectDirectory').isVisible());
}));

test('the rail shortcut opens and closes the Project rail, and a dialog keeps it shut', () => withPage(1440, 900, async page => {
  const rail = page.locator('#atlasSidebar');
  await page.locator('#atlasProject').focus();
  await page.keyboard.press('ControlOrMeta+b');
  await rail.waitFor();
  assert.equal(await focused(page), 'atlasProjectSearch');
  // From inside the rail too, where the rail keeps its other keys to itself.
  await page.keyboard.press('ControlOrMeta+b');
  await rail.waitFor({state: 'hidden'});
  assert.equal(await focused(page), 'atlasBrowse');
  await page.keyboard.press('b');
  assert.equal(await rail.isVisible(), false, 'a bare b is not the shortcut');
  await page.locator('#atlasLab').click();
  // The Seal lab's frame is a shadcn Dialog now, not a native <dialog>.
  await page.getByRole('dialog', {name: 'Seal lab'}).waitFor();
  await page.keyboard.press('ControlOrMeta+b');
  assert.equal(await rail.isVisible(), false);
}));

test('the colour wheel keeps the rail shut too', () => withPage(1440, 900, async page => {
  // The wheel is one of the page's own modals, not a <dialog>.
  if (!(await page.locator('#psyche').isVisible())) await page.locator('#atlasPsyche:visible, #launcher:visible').first().click();
  await page.locator('#tabFams').click();
  await page.locator('#fams button, #fams summary').first().click();
  await page.locator('#fams').getByText('Color', {exact: true}).first().click();
  await page.locator('#fams [aria-label^="Open the color wheel"]').first().click();
  await page.locator('#cpModal').waitFor();
  await page.keyboard.press('ControlOrMeta+b');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#atlasSidebar').isVisible(), false, 'the rail stays shut behind the wheel');
  assert.equal(await page.evaluate(() => document.getElementById('cpModal').contains(document.activeElement)), true, 'focus stays in the wheel');
  await page.keyboard.press('Escape');
  await page.locator('#cpModal').waitFor({state: 'hidden'});
  await page.keyboard.press('ControlOrMeta+b');
  await page.locator('#atlasSidebar').waitFor();
}));

test('with the inspector open the rail takes the map\'s other edge', () => withPage(1440, 900, async page => {
  await page.locator('#atlasMissions').click();
  await page.locator('.atlas-mission-row:visible').first().click();
  await page.locator('#inspect').waitFor();
  await page.locator('#atlasBrowse').click();
  const rail = page.locator('#atlasSidebar');
  await rail.waitFor();
  const at = await box(rail), stage = await box(page.locator('#stage')), inspector = await box(page.locator('#inspect')), launcher = await box(page.locator('#launcher'));
  assert.ok(at.x > stage.x + stage.width / 2 && at.x + at.width <= launcher.x, 'the rail stands at the map\'s right edge, clear of the Psyche launcher');
  assert.ok(at.x >= inspector.x + inspector.width, 'the rail does not cover the inspector');
  assert.ok(Math.abs(at.height - stage.height) <= 2);
  await page.locator('#atlasBrowseClose').click();
  await rail.waitFor({state: 'hidden'});
  if (shots) await page.screenshot({path: join(shots, '1440x900-inspector.png')});
}));

test('the mission filters open the picker the page styles wherever the browser has one', () => withPage(1440, 900, async page => {
  // mission-journey-qa walks the open picker only when the filter is base-select, so this must not lapse unseen.
  await page.locator('#atlasMissions').click();
  const state = page.locator('#atlasMissionState');
  await state.waitFor();
  const supported = await page.evaluate(() => CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))'));
  assert.deepEqual(await page.locator('#atlasMissionProject, #atlasMissionState').evaluateAll(all => all.map(el => getComputedStyle(el).appearance)), supported ? ['base-select', 'base-select'] : ['none', 'none']);
  if (!supported) return;
  await state.focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('#atlasMissionState').matches(':open'));
  const [field, option] = await state.evaluate(el => [el.getBoundingClientRect(), el.querySelector('option[value="active"]').getBoundingClientRect()].map(r => [r.left, r.right, r.height]));
  assert.ok(option[0] >= field[0] - 1 && option[1] <= field[1] + 1 && option[2] >= 32, 'the list is as wide as its field: ' + JSON.stringify([field, option]));
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#atlasMissionBrowser').isVisible(), 'Escape closes the list, not the browser');
}));
