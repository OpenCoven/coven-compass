// The Map key (#mapKey), Project evidence (#projectEvidence) and the Seal lab's frame (#covenSealLab) as shadcn islands.
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

async function withPage(width, height, path, run, prepare) {
  const touch = width < 1000;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (prepare) await prepare(page);
    await page.goto(new URL(path, base).href);
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const box = locator => locator.boundingBox();
const isFocused = locator => locator.evaluate(node => node === document.activeElement);
const focusedId = page => page.evaluate(() => document.activeElement.id);
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png')}) : null;
const activate = (control, touch) => touch ? control.tap() : control.click();
// What a press outside an overlay must not reach: the page's address and its panels.
const behind = page => page.evaluate(() => [location.hash, ...['#atlasSidebar', '#atlasMissionBrowser', '#psyche', '#inspect'].map(id => document.querySelector(id)?.hidden)]);
// Radix hides the page around an open dialog (aria-hidden on everything but live regions' containers) and turns its pointer events off.
const shielded = (page, behindIt) => behindIt.evaluate(node => [!!node.closest('[aria-hidden="true"]'), document.body.style.pointerEvents]);

const PROJECT = '?display=map#/project/psyche-build';
// How long the first-frame tests hold every 0ms timer back, in ms.
const HELD = 3000;
const OVERLAYS = {
  'Map key': {id: 'mapKey', heading: 'keyTitle', described: null, close: 'Close', shell: 'dialog', width: 608, above: 48,
    // Its button is in the Tools menu, which closes as the key opens; focus goes back to the menu.
    open: async (page, touch) => { await activate(page.locator('#workspaceTools > summary'), touch); await activate(page.locator('#keyBtn'), touch); },
    openWithKeys: async page => { await page.locator('#workspaceTools > summary').press('Enter'); await page.locator('#keyBtn').press('Enter'); },
    returnsTo: page => page.locator('#workspaceTools > summary')},
  'Project evidence': {id: 'projectEvidence', heading: 'projectEvidenceTitle', described: 'projectEvidenceSource', close: 'Close', shell: 'sheet', width: 512, above: 48,
    open: (page, touch) => activate(page.locator('#viewProjectEvidence'), touch),
    openWithKeys: page => page.locator('#viewProjectEvidence').press('Enter'),
    returnsTo: page => page.locator('#viewProjectEvidence')},
  'Seal lab': {id: 'covenSealLab', heading: 'cslTitle', described: null, close: 'Close Seal lab', shell: 'dialog', width: 760, above: 16,
    open: (page, touch) => activate(page.locator('#atlasLab'), touch),
    openWithKeys: page => page.locator('#atlasLab').press('Enter'),
    returnsTo: page => page.locator('#atlasLab')},
};

for (const [name, d] of Object.entries(OVERLAYS)) {
  const slug = d.id;
  test('the ' + name + ' is a ' + (d.shell === 'sheet' ? 'sheet on the right edge' : 'centred dialog') + ' with a pointer and a bottom drawer on a phone', async () => {
    await withPage(1440, 900, PROJECT, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await d.returnsTo(page).waitFor();
      await d.open(page, touch);
      await dialog.waitFor();
      assert.equal(await dialog.getAttribute('role'), 'dialog');
      assert.equal(await dialog.getAttribute('data-slot'), d.shell + '-content');
      assert.equal(await dialog.getAttribute('aria-labelledby'), d.heading);
      assert.equal(await dialog.getAttribute('aria-describedby'), d.described);
      const title = await page.locator('#' + d.heading).innerText();
      assert.ok(title.trim());
      assert.equal(await page.getByRole('dialog', {name: title, exact: true}).count(), 1, 'one dialog, named by its heading');
      const at = await box(dialog), close = await box(dialog.getByRole('button', {name: d.close, exact: true}));
      assert.equal(Math.round(at.width), d.width);
      if (d.shell === 'sheet') {
        assert.deepEqual([at.x + at.width, at.y, at.height], [1440, 0, 900], 'docked to the right edge, full height: ' + JSON.stringify(at));
      } else {
        assert.ok(Math.abs(at.x + at.width / 2 - 720) <= 1 && Math.abs(at.y + at.height / 2 - 450) <= 1, 'centred: ' + JSON.stringify(at));
        assert.ok(at.y >= 16 && at.y + at.height <= 884, 'a margin above and below');
      }
      assert.ok(close.width >= 28 && close.height >= 28 && close.x + close.width <= at.x + at.width - 8 && close.y - at.y <= 24, 'the close control is in the top right corner');
      // The page behind is covered and out of reach.
      assert.ok(await page.evaluate(() => [[6, 6], [400, 8], [6, 894]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('#compassPortals'))));
      assert.deepEqual(await shielded(page, d.returnsTo(page)), [true, 'none'], 'the opener is hidden from assistive technology and from the pointer');
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'nothing overflows sideways');
      await shot(page, '1440x900-' + slug);
    });
    await withPage(390, 844, PROJECT, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await d.returnsTo(page).waitFor();
      await d.open(page, touch);
      await dialog.waitFor();
      assert.equal(await dialog.getAttribute('role'), 'dialog');
      assert.equal(await dialog.getAttribute('data-slot'), 'drawer-content');
      assert.equal(await dialog.getAttribute('aria-labelledby'), d.heading);
      const at = await box(dialog);
      assert.ok(at.x === 0 && at.width === 390 && Math.abs(at.y + at.height - 844) <= 0.5, 'docked to the bottom edge: ' + JSON.stringify(at));
      assert.ok(at.y >= d.above, 'the page shows above the drawer');
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'nothing overflows sideways');
      for (const control of await dialog.locator('button:visible, summary:visible, input:visible').all()) {
        const b = await box(control), label = await control.evaluate(node => node.getAttribute('aria-label') || node.textContent.trim().slice(0, 40) || node.id);
        assert.ok(b.height >= 44 || (await control.evaluate(node => node.closest('[data-slot="input-group"]')?.getBoundingClientRect().height ?? 0)) >= 44, label + ' is ' + b.height + 'px tall');
      }
      await shot(page, '390x844-' + slug);
    });
  });

  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test('the ' + name + ' closes on a backdrop press and on Escape, not on a drag from inside, and hands focus back at ' + width + '×' + height, () => withPage(width, height, PROJECT, async (page, touch) => {
      const back = d.returnsTo(page), dialog = page.locator('#' + d.id), heading = page.locator('#' + d.heading);
      await back.waitFor();
      const before = await behind(page);
      const open = async () => { await d.open(page, touch); await dialog.waitFor(); };

      await open();
      const at = await box(dialog), outside = touch ? [195, Math.min(24, at.y / 2)] : [6, 6];
      assert.ok(outside[1] < at.y || outside[0] < at.x, 'the press is outside the overlay');
      if (touch) await page.touchscreen.tap(...outside); else await page.mouse.click(...outside);
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(back), 'focus goes back after a backdrop press');
      assert.deepEqual(await shielded(page, back), [false, ''], 'the page is back in reach');
      assert.deepEqual(await behind(page), before, 'the press reached nothing behind the overlay');

      await open();
      const from = await box(heading);
      await page.mouse.click(from.x + 10, from.y + 5);
      assert.ok(await dialog.isVisible(), 'a press inside leaves it open');
      await page.mouse.move(from.x + 10, from.y + 5);
      await page.mouse.down();
      await page.mouse.move(...outside, {steps: 5});
      await page.mouse.up();
      assert.ok(await dialog.isVisible(), 'a drag that starts inside and ends on the backdrop leaves it open');

      await page.keyboard.press('Escape');
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(back), 'focus goes back after Escape');
      assert.deepEqual(await shielded(page, back), [false, '']);
      assert.deepEqual(await behind(page), before);

      await open();
      await activate(dialog.getByRole('button', {name: d.close, exact: true}), touch);
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(back), 'focus goes back after the close control');
      assert.equal(await page.locator('#compassPortals [role="dialog"]').count(), 0, 'a closed overlay leaves the page');
    }));

    // Radix starts listening for a press outside one timer tick after an overlay mounts. With every 0ms timer held
    // back, that listener is not there yet, as in the first moments of a slow open: the backdrop must still answer.
    test('the ' + name + ' answers a backdrop press from its first frame at ' + width + '×' + height, () => withPage(width, height, PROJECT, async (page, touch) => {
      const back = d.returnsTo(page), dialog = page.locator('#' + d.id), heading = page.locator('#' + d.heading);
      await back.waitFor();
      const before = await behind(page);
      await page.evaluate(id => {
        window.__life = {};
        new MutationObserver(() => {
          const there = !!document.getElementById(id);
          if (there && !window.__life.from) window.__life.from = performance.now();
          if (!there && window.__life.from && !window.__life.to) window.__life.to = performance.now();
        }).observe(document.getElementById('compassPortals'), {childList: true, subtree: true});
      }, d.id);
      await d.open(page, touch);
      await dialog.waitFor();
      const at = await box(dialog), outside = touch ? [195, Math.min(24, at.y / 2)] : [6, 6];
      if (!touch) {
        const from = await box(heading);
        await page.mouse.move(from.x + 10, from.y + 5);
        await page.mouse.down();
        await page.mouse.move(...outside, {steps: 5});
        await page.mouse.up();
        assert.ok(await dialog.isVisible(), 'a drag that starts inside and ends on the backdrop leaves it open');
        // Review round (2026-12-11): a plain click inside is not a backdrop press either.
        await page.mouse.click(from.x + 10, from.y + 5);
        assert.ok(await dialog.isVisible(), 'a click inside leaves it open');
      }
      if (touch) await page.touchscreen.tap(...outside); else await page.mouse.click(...outside);
      await dialog.waitFor({state: 'hidden'});
      const life = await page.evaluate(() => window.__life.to - window.__life.from);
      assert.ok(life < HELD, 'it closed before the held timers could run: ' + life);
      assert.ok(await isFocused(back), 'focus goes back');
      assert.deepEqual(await shielded(page, back), [false, ''], 'the page is back in reach');
      assert.deepEqual(await behind(page), before, 'the press reached nothing behind the overlay');
      await d.open(page, touch);
      await dialog.waitFor();
    }, page => page.addInitScript(held => {
      const original = window.setTimeout;
      window.setTimeout = (run, delay, ...rest) => original(run, delay ? delay : held, ...rest);
    }, HELD)));
  }

  test('the ' + name + '\'s drawer follows a drag on its handle', () => withPage(390, 844, PROJECT, async (page, touch) => {
    const back = d.returnsTo(page), dialog = page.locator('#' + d.id), handle = dialog.locator('[data-slot="drawer-handle"]');
    await back.waitFor();
    await d.open(page, touch);
    await dialog.waitFor();
    const grip = await box(handle), x = grip.x + grip.width / 2, y = grip.y + grip.height / 2, top = (await box(dialog)).y;
    assert.ok(grip.y - top <= 1 && grip.width === 390, 'the handle spans the drawer\'s top edge');
    // A short, slow pull settles back.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, {steps: 8});
    assert.equal(Math.round((await box(dialog)).y - top), 40, 'the drawer follows the pointer');
    await page.waitForTimeout(250);
    await page.mouse.up();
    assert.ok(await dialog.isVisible());
    assert.equal(await dialog.evaluate(node => node.style.translate), '');
    // A long pull dismisses, like a backdrop press.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 160, {steps: 8});
    await page.mouse.up();
    await dialog.waitFor({state: 'hidden'});
    assert.ok(await isFocused(back));
  }));

  test('the ' + name + ' stays within reach on a phone on its side and at double scale', async () => {
    await withPage(844, 390, PROJECT, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await d.returnsTo(page).waitFor();
      await d.open(page, touch);
      await dialog.waitFor();
      const at = await box(dialog);
      assert.ok(at.x >= 0 && at.x + at.width <= 845 && at.y >= 0 && at.y + at.height <= 391, 'inside the viewport: ' + JSON.stringify(at));
      for (const control of [dialog.getByRole('button', {name: d.close, exact: true}), dialog.locator('button:enabled:visible, summary:visible').last()]) {
        await control.scrollIntoViewIfNeeded();
        const b = await box(control);
        assert.ok(b.y >= at.y - 0.5 && b.y + b.height <= at.y + at.height + 0.5 && b.x >= at.x && b.x + b.width <= at.x + at.width, JSON.stringify(b));
        assert.ok(await control.evaluate(node => { const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return node.contains(hit); }), 'nothing covers it');
      }
      await shot(page, '844x390-' + slug);
    });
    await withPage(1440, 840, PROJECT, async page => {
      await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
      const back = d.returnsTo(page), dialog = page.locator('#' + d.id);
      await d.openWithKeys(page);
      await dialog.waitFor();
      await page.setViewportSize({width: 1440, height: 520});
      for (const control of [dialog.getByRole('button', {name: d.close, exact: true}), dialog.locator('button:enabled:visible, summary:visible').last()]) {
        await control.scrollIntoViewIfNeeded();
        const b = await box(control);
        assert.ok(b && b.y >= 0 && b.y + b.height <= 521 && b.x >= 0 && b.x + b.width <= 1441, JSON.stringify(b));
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(back));
    });
  });

  test('keys pressed in the ' + name + ' do not reach the page, and Tab stays inside', () => withPage(1440, 900, PROJECT, async (page, touch) => {
    const dialog = page.locator('#' + d.id), rail = page.locator('#atlasSidebar');
    await d.returnsTo(page).waitFor();
    await d.open(page, touch);
    await dialog.waitFor();
    assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'focus starts inside');
    const camera = () => page.evaluate(() => document.querySelector('#plan')?.getAttribute('viewBox'));
    const view = await camera(), hash = await page.evaluate(() => location.hash);
    // The page's own shortcuts: the Project rail, the map's reset and zoom.
    for (const key of ['ControlOrMeta+b', '0', '+', '-']) await page.keyboard.press(key);
    assert.equal(await rail.isVisible(), false, 'the rail shortcut stays off');
    assert.equal(await camera(), view, 'the map did not move');
    assert.equal(await page.evaluate(() => location.hash), hash);
    assert.ok(await dialog.isVisible());
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'Tab ' + (i + 1) + ' left the overlay');
      seen.add(await page.evaluate(() => document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 30)));
    }
    assert.ok(seen.size >= 2, 'Tab moves between controls: ' + [...seen].join(', '));
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Shift+Tab');
      assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'Shift+Tab left the overlay');
    }
  }));
}

test('the Map key has five topics as tabs, one panel at a time, and arrow keys choose in the same task', () => withPage(1440, 900, PROJECT, async (page, touch) => {
  const d = OVERLAYS['Map key'], dialog = page.locator('#mapKey');
  await d.returnsTo(page).waitFor();
  await d.open(page, touch);
  await dialog.waitFor();
  assert.equal(await page.locator('#keyBtn').getAttribute('aria-controls'), 'mapKey');
  const list = dialog.getByRole('tablist', {name: 'Map key topics'}), tabs = list.getByRole('tab');
  assert.deepEqual(await tabs.allInnerTexts(), ['Map', 'Teams', 'Seals', 'Signals', 'Controls']);
  assert.equal(await focusedId(page), 'key-tab-map', 'focus starts on the first topic');
  const selected = () => page.evaluate(() => {
    const on = [...document.querySelectorAll('#mapKey [role="tab"][aria-selected="true"]')], panels = [...document.querySelectorAll('#mapKey [role="tabpanel"]:not([hidden])')];
    return {tabs: on.map(tab => tab.id), tabStops: [...document.querySelectorAll('#mapKey [role="tab"]')].filter(tab => tab.tabIndex === 0).map(tab => tab.id),
      panels: panels.map(panel => [panel.id, panel.getAttribute('aria-labelledby')]), controls: on[0]?.getAttribute('aria-controls'), focus: document.activeElement.id};
  });
  const expectTopic = async (topic, why) => assert.deepEqual(await selected(), {tabs: ['key-tab-' + topic], tabStops: ['key-tab-' + topic],
    panels: [['key-panel-' + topic, 'key-tab-' + topic]], controls: 'key-panel-' + topic, focus: 'key-tab-' + topic}, why);
  await expectTopic('map', 'open');
  // No waiting between the key and the read: the tab is chosen in the task that handles the key.
  for (const [key, topic] of [['ArrowRight', 'teams'], ['ArrowRight', 'seals'], ['End', 'controls'], ['ArrowRight', 'map'], ['ArrowLeft', 'controls'], ['Home', 'map'], ['ArrowLeft', 'controls'], ['ArrowLeft', 'signals']]) {
    await page.keyboard.press(key);
    await expectTopic(topic, key);
  }
  for (const [topic, entries] of [['map', 4], ['teams', 3], ['seals', 3], ['signals', 3]]) {
    await tabs.filter({hasText: new RegExp('^' + topic + '$', 'i')}).click();
    await expectTopic(topic, 'click');
    assert.equal(await dialog.locator('.kz-r').count(), entries, topic + ' entries');
    assert.ok(await dialog.locator('#key-panel-' + topic + ' h3').isVisible());
  }
  // The drawings come from the app: a sample seal, the familiars with their avatars, one seal per mission state.
  await tabs.nth(0).click();
  assert.equal(await dialog.locator('#key-panel-map .kz-r svg').count(), 4);
  await tabs.nth(1).click();
  const familiars = await page.evaluate(() => Object.values(window.FAM || {}).length) || 4;
  assert.equal(await dialog.locator('#key-panel-teams [data-slot="card"]').count(), familiars);
  assert.equal(await dialog.locator('#key-panel-teams [data-slot="card"] svg').count(), familiars);
  await tabs.nth(2).click();
  assert.deepEqual(await dialog.locator('#key-panel-seals [data-slot="card"] b').allInnerTexts(), ['Planned', 'Active', 'Needs you', 'Stalled', 'Sealed', 'Broken']);
  assert.equal(await dialog.locator('#key-panel-seals [data-slot="card"] svg').count(), 6);
  // A topic starts at its top.
  const reader = dialog.locator('.key-reader');
  await reader.evaluate(node => { node.scrollTop = 400; });
  assert.ok(await reader.evaluate(node => node.scrollTop) > 0, 'the Seals topic scrolls');
  await tabs.nth(1).click();
  assert.equal(await reader.evaluate(node => node.scrollTop), 0);
  assert.match(await dialog.locator('.key-context').innerText(), /^Local simulation · Chat and decisions affect sample data only\.$/);
  await shot(page, '1440x900-mapKey-teams');
}));

test('the Map key\'s text size steps change the whole interface and stop at their limits', () => withPage(1440, 900, PROJECT, async (page, touch) => {
  const d = OVERLAYS['Map key'], dialog = page.locator('#mapKey');
  await d.returnsTo(page).waitFor();
  await d.open(page, touch);
  await dialog.getByRole('tab', {name: 'Controls'}).click();
  assert.equal(await dialog.locator('.kz-k').count(), 6);
  assert.equal(await dialog.locator('.kz-k kbd').count(), 10);
  const group = dialog.getByRole('group', {name: 'Text size'}), smaller = dialog.locator('#fsDown'), larger = dialog.locator('#fsUp');
  assert.equal(await group.getByRole('button').count(), 2);
  const scale = () => page.evaluate(() => Number(document.documentElement.style.getPropertyValue('--fs')));
  const size = () => dialog.locator('#key-panel-controls h3').evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  assert.equal(await scale(), 1);
  assert.equal(await smaller.getAttribute('aria-label'), 'Smaller text (now 100%)');
  assert.equal(await larger.getAttribute('aria-label'), 'Larger text (now 100%)');
  const before = await size();
  await larger.click();
  assert.equal(await scale(), 1.05);
  assert.equal(await larger.getAttribute('aria-label'), 'Larger text (now 105%)');
  assert.ok(await size() > before, 'the key\'s own text grows');
  assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'focus stays in the key');
  for (let i = 0; i < 6; i++) await larger.click();
  assert.equal(await scale(), 1.35);
  assert.ok(await larger.isDisabled(), 'no step past 135%');
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'nothing overflows at the largest size');
  for (let i = 0; i < 10; i++) if (await smaller.isEnabled()) await smaller.click();
  assert.equal(await scale(), 0.85);
  assert.ok(await smaller.isDisabled(), 'no step below 85%');
  assert.equal(await smaller.getAttribute('aria-label'), 'Smaller text (now 85%)');
  // The size is remembered, and the key shows it when it opens again.
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  await page.reload();
  await d.returnsTo(page).waitFor();
  await d.open(page, touch);
  await dialog.getByRole('tab', {name: 'Controls'}).click();
  assert.equal(await scale(), 0.85);
  assert.ok(await smaller.isDisabled());
}));

test('with real input, Project evidence cannot be opened over the Map key, nor the Map key over Project evidence', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await withPage(width, height, PROJECT, async (page, touch) => {
      const key = page.locator('#mapKey'), evidence = page.locator('#projectEvidence');
      const pressAt = async selector => {
        const at = await page.locator(selector).evaluate(node => { const r = node.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
        if (touch) await page.touchscreen.tap(...at); else await page.mouse.click(...at);
      };
      await page.locator('#viewProjectEvidence').waitFor();
      await OVERLAYS['Map key'].open(page, touch);
      await key.waitFor();
      // A press where "View evidence" is lands on the key's backdrop: it closes the key and opens nothing.
      await pressAt('#viewProjectEvidence');
      await key.waitFor({state: 'hidden'});
      assert.equal(await evidence.count(), 0);
      await OVERLAYS['Project evidence'].open(page, touch);
      await evidence.waitFor();
      const inside = await page.locator('#workspaceTools > summary').evaluate(node => { const r = node.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#projectEvidence'); });
      // A press where Tools is lands on the sheet or on its backdrop: Tools does not open, so the key cannot.
      await pressAt('#workspaceTools > summary');
      assert.equal(await page.locator('#workspaceTools').evaluate(node => node.open), false);
      assert.equal(await key.count(), 0);
      assert.equal(await evidence.count(), inside ? 1 : 0, inside ? 'a press on the sheet leaves it open' : 'a press on the backdrop closes it');
    });
  }
});

test('Project evidence keeps its parts, finds agents, and opens fresh each time', () => withPage(1440, 900, PROJECT, async (page, touch) => {
  const d = OVERLAYS['Project evidence'], dialog = page.locator('#projectEvidence');
  await d.returnsTo(page).waitFor();
  await d.open(page, touch);
  await dialog.waitFor();
  assert.ok(await isFocused(dialog.locator('#closeProjectEvidence')), 'focus starts on Close');
  for (const id of ['projectEvidenceTitle', 'projectEvidenceSource', 'closeProjectEvidence', 'projectEvidenceCounts', 'projectEvidenceMissions', 'projectEvidenceAgents', 'projectEvidencePending',
    'projectEvidenceBlockers', 'projectEvidenceBrowser', 'projectEvidenceBrowseCount', 'projectEvidenceResult', 'projectEvidenceSearch', 'projectEvidenceNoMarks', 'projectEvidenceMarks']) {
    assert.equal(await dialog.locator('#' + id).count(), 1, id);
  }
  assert.equal(await page.locator('#projectEvidenceTitle').innerText(), 'psyche-build evidence');
  assert.match(await page.locator('#projectEvidenceSource').innerText(), /^Local simulation · Event \d+ of \d+$/);
  assert.match(await page.locator('#projectEvidenceMissions').innerText(), /^\d+$/);
  const agents = Number(await page.locator('#projectEvidenceAgents').innerText());
  assert.ok(agents > 0);
  assert.equal(await dialog.locator('#projectEvidenceCounts [data-slot="card"]').count(), 2);
  assert.deepEqual(await dialog.locator('#projectEvidenceCounts dt').allInnerTexts().then(all => all.map(text => text.toLowerCase())), ['missions', 'delegated agents']);
  assert.equal(await dialog.locator('#projectEvidenceResult').getAttribute('role'), 'status');
  assert.equal(Number(await dialog.locator('#projectEvidencePending').innerText()), await dialog.locator('#projectEvidenceBlockers details').count());

  const browser = dialog.locator('#projectEvidenceBrowser'), search = dialog.getByRole('searchbox', {name: 'Find agents'}), rows = dialog.locator('#projectEvidenceMarks details');
  assert.equal(await browser.evaluate(node => node.open), false, 'the agent list starts closed');
  await browser.locator('> summary').click();
  assert.equal(await rows.count(), agents);
  assert.equal(await search.getAttribute('id'), 'projectEvidenceSearch');
  const first = await rows.first().locator('summary strong').innerText();
  await search.fill(first);
  assert.match(await dialog.locator('#projectEvidenceResult').innerText(), /^\d+ matching$/);
  assert.ok(await rows.filter({visible: true}).count() < agents);
  assert.ok(await rows.first().isVisible());
  await search.fill('no agent has this name');
  assert.equal(await rows.filter({visible: true}).count(), 0);
  assert.equal(await dialog.locator('#projectEvidenceNoMarks').innerText(), 'No agents match your search.');
  await search.fill('');
  assert.equal(await rows.filter({visible: true}).count(), agents);
  await dialog.locator('.project-evidence-body').evaluate(node => { node.scrollTop = 300; });
  await search.fill(first);
  await shot(page, '1440x900-projectEvidence-agents');

  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  await d.open(page, touch);
  await dialog.waitFor();
  assert.equal(await search.inputValue().catch(() => ''), '');
  assert.equal(await browser.evaluate(node => node.open), false);
  assert.equal(await dialog.locator('.project-evidence-body').evaluate(node => node.scrollTop), 0);
  assert.equal(await page.locator('#projectEvidenceTitle').innerText(), 'psyche-build evidence');
}));

test('the Seal lab\'s frame holds the lab\'s own panel, and its two previews are tabs', () => withPage(1440, 900, PROJECT, async (page, touch) => {
  const d = OVERLAYS['Seal lab'], dialog = page.locator('#covenSealLab');
  await d.returnsTo(page).waitFor();
  await d.open(page, touch);
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(node => node.classList.contains('csl-dialog')));
  const list = dialog.getByRole('tablist', {name: 'Lab preview'}), tabs = list.getByRole('tab'), panel = dialog.getByRole('tabpanel');
  assert.deepEqual(await tabs.allInnerTexts(), ['Mission seal', 'Familiar badge']);
  assert.equal(await panel.count(), 1);
  assert.equal(await panel.getAttribute('id'), 'cslPanel');
  const state = () => page.evaluate(() => ({selected: [...document.querySelectorAll('#covenSealLab [role="tab"]')].map(tab => tab.getAttribute('aria-selected')),
    controls: [...document.querySelectorAll('#covenSealLab [role="tab"]')].map(tab => tab.getAttribute('aria-controls')),
    labelled: document.getElementById('cslPanel').getAttribute('aria-labelledby'), focus: document.activeElement.id}));
  assert.deepEqual(await state(), {selected: ['true', 'false'], controls: ['cslPanel', 'cslPanel'], labelled: 'csl-tab-mission', focus: 'csl-tab-mission'});
  // No waiting between the key and the read.
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await state(), {selected: ['false', 'true'], controls: ['cslPanel', 'cslPanel'], labelled: 'csl-tab-familiar', focus: 'csl-tab-familiar'});
  assert.ok(await dialog.locator('.csl-face').isVisible());
  await page.keyboard.press('ArrowRight');
  assert.equal((await state()).focus, 'csl-tab-mission');
  await page.keyboard.press('End');
  assert.equal((await state()).focus, 'csl-tab-familiar');
  await page.keyboard.press('Home');
  assert.deepEqual(await state(), {selected: ['true', 'false'], controls: ['cslPanel', 'cslPanel'], labelled: 'csl-tab-mission', focus: 'csl-tab-mission'});
  assert.equal(await dialog.locator('.csl-face').isVisible(), false);
  assert.equal(await dialog.getByRole('img').filter({visible: true}).count(), 1);
  // The lab keeps its preview while it is closed, and focus opens on the preview that shows.
  await tabs.nth(1).click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await page.locator('#cslPanel').count(), 0, 'the panel leaves the page with its frame');
  await d.open(page, touch);
  await dialog.waitFor();
  assert.deepEqual(await state(), {selected: ['false', 'true'], controls: ['cslPanel', 'cslPanel'], labelled: 'csl-tab-familiar', focus: 'csl-tab-familiar'});
  assert.ok(await dialog.locator('.csl-face').isVisible());
  await shot(page, '1440x900-covenSealLab-badge');
}));

// Review round (2026-12-09).
test('"Find agents" shows keyboard focus on its field', () => withPage(1440, 900, PROJECT, async page => {
  await page.locator('#viewProjectEvidence').click();
  await page.getByText('Browse agents').first().click();
  const input = page.locator('#projectEvidenceSearch'), group = page.locator('[data-slot="input-group"]:has(#projectEvidenceSearch)');
  await input.waitFor();
  const read = () => group.evaluate(node => { const s = getComputedStyle(node); return [s.outlineStyle, s.outlineWidth, s.outlineOffset]; });
  await page.locator('#projectEvidenceTitle').evaluate(node => { node.tabIndex = -1; node.focus(); });
  assert.equal((await read())[0], 'none', 'no ring while the field is not focused');
  await input.focus();
  assert.ok(await input.evaluate(node => node.matches(':focus-visible')));
  assert.deepEqual(await read(), ['solid', '2px', '-2px'], 'the dialog\'s focus outline, on the field\'s edge');
}));

test('in forced colours the selected tab keeps a cue the system draws', () => withPage(1440, 900, PROJECT, async page => {
  await page.emulateMedia({forcedColors: 'active'});
  assert.ok(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
  // Fills are forced to one colour, so only an edge or an underline in a system colour can mark the selected tab.
  const cue = list => list.locator('[role="tab"]').evaluateAll(all => all.map(tab => {
    const s = getComputedStyle(tab), after = getComputedStyle(tab, '::after');
    return [tab.getAttribute('aria-selected'), s.borderTopColor, Number(after.opacity) > 0 && parseFloat(after.height) > 0 ? after.backgroundColor : 'no underline'];
  }));
  await page.locator('#atlasLab').click();
  await page.locator('#cslTitle').waitFor();
  // Keyboard focus draws its own edge on a tab; the cue must be there without it.
  await page.evaluate(() => document.activeElement.blur());
  const lab = await cue(page.getByRole('tablist', {name: 'Lab preview'}));
  const [on] = lab.filter(tab => tab[0] === 'true'), [off] = lab.filter(tab => tab[0] !== 'true');
  assert.ok(on && off && on[1] !== off[1], 'the Seal lab\'s selected tab has its own edge colour: ' + JSON.stringify(lab));
  await page.keyboard.press('Escape');
  await page.locator('#cslTitle').waitFor({state: 'detached'});
  await page.locator('#workspaceTools > summary').click();
  await page.locator('#keyBtn').click();
  await page.locator('[role="dialog"] [role="tablist"]').waitFor();
  await page.evaluate(() => document.activeElement.blur());
  const key = await cue(page.locator('[role="dialog"] [role="tablist"]'));
  const [selected] = key.filter(tab => tab[0] === 'true');
  assert.ok(selected && selected[2] !== 'no underline', 'the Map key\'s selected tab keeps its underline: ' + JSON.stringify(key));
  assert.equal(selected[2], selected[1], 'drawn in the highlight colour, like its edge');
  assert.ok(key.filter(tab => tab[0] !== 'true').every(tab => tab[2] === 'no underline' && tab[1] !== selected[1]), 'and no other tab does');
}));
