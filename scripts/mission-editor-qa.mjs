// The expanded mission editor (#missionEditor) as a shadcn Dialog around the page's own form (#empty).
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

const PROJECT = '?display=map#/project/psyche-build';
const NAME = 'Check the release evidence';
// How long the first-frame test holds every 0ms timer back, in ms.
const HELD = 3000;
const SIZES = [[1440, 900], [390, 844], [844, 390]];

async function withPage(width, height, run, prepare) {
  const touch = width < 1000;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (prepare) await prepare(page);
    await page.goto(new URL(PROJECT, base).href);
    await page.locator('g.lead-node').first().waitFor();
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const box = locator => locator.boundingBox();
const focusedId = page => page.evaluate(() => document.activeElement.id);
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png')}) : null;
const activate = (control, touch) => touch ? control.tap() : control.click();
// Where the form is: in the dialog, or on the map (the phone layer may hold it at the end of body there).
const formPlace = page => page.evaluate(() => { const form = document.getElementById('empty'); return form.closest('#missionEditor') ? 'editor' : form.hidden ? 'hidden' : 'map'; });
// Radix hides the page around an open dialog (aria-hidden on everything but live regions' containers) and turns its pointer events off.
const shielded = page => page.evaluate(() => [!!document.getElementById('plan').closest('[aria-hidden="true"]'), document.body.style.pointerEvents]);
// A press outside the editor: the gutter is a few pixels wide on a phone and wider on a desk.
const outside = async (page, dialog) => { const at = await box(dialog); assert.ok(at.x >= 3 && at.y >= 3, 'there is a backdrop to press: ' + JSON.stringify(at)); return [Math.floor(at.x / 2), Math.floor(at.y / 2)]; };
const press = (page, touch, point) => touch ? page.touchscreen.tap(...point) : page.mouse.click(...point);

// New mission from the Missions rail, with a name typed into the summary card.
async function newMission(page, touch) {
  await activate(page.locator(touch ? '#atlasMobileMissions' : '#atlasMissions'), touch);
  await activate(page.locator('#atlasMissionCreate'), touch);
  await page.locator('#nmName:focus').waitFor();
  await page.keyboard.type(NAME);
  assert.equal(await formPlace(page), 'map');
}
const expand = async (page, touch) => { await activate(page.locator('#nmCustomize'), touch); await page.locator('#missionEditor').waitFor(); };
// Edit brief from a mission's details.
async function editBrief(page, touch) {
  // The map eases into place after load; press the mission once it has stopped moving.
  const node = page.locator('g.lead-node').first();
  for (let last = null, at = await box(node); JSON.stringify(at) !== last; at = await box(node)) { last = JSON.stringify(at); await page.waitForTimeout(150); }
  await activate(node, touch);
  const details = page.getByRole('button', {name: 'Open details', exact: true});
  // With a pointer the mission's plate offers its details; on touch layouts the details open at once.
  await page.locator('#mission-tab-brief').or(details).first().waitFor();
  if (!await page.locator('#mission-tab-brief').isVisible()) await activate(details.first(), touch);
  await activate(page.locator('#mission-tab-brief'), touch);
  await activate(page.locator('#inspect [data-focus="edit-brief"]'), touch);
  await page.locator('#missionEditor').waitFor();
}

for (const [width, height] of SIZES) {
  test('the expanded editor is a modal Dialog that fills the screen and holds the page\'s own form at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await newMission(page, touch);
    const card = await box(page.locator('#empty'));
    await expand(page, touch);
    const dialog = page.locator('#missionEditor');
    assert.deepEqual(await dialog.evaluate(node => [node.getAttribute('role'), node.dataset.slot, node.dataset.state, node.getAttribute('aria-labelledby'), node.closest('#compassPortals') !== null]), ['dialog', 'dialog-content', 'open', 'nmTitle', true]);
    assert.equal(await page.getByRole('dialog', {name: 'New mission'}).count(), 1);
    assert.equal(await page.locator('[data-slot="dialog-overlay"]').count(), 1, 'the kit\'s backdrop');
    assert.equal(await page.locator('#compassPortals [role="dialog"]').count(), 1);
    assert.equal(await formPlace(page), 'editor', 'one form, moved in');
    assert.equal(await page.locator('form#empty').count(), 1);
    assert.equal(await page.locator('#nmName').inputValue(), NAME, 'the draft came with it');
    assert.deepEqual(await shielded(page), [true, 'none']);
    assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'focus is inside');
    assert.deepEqual(await page.locator('#nmCustomize').evaluate(node => [node.textContent, node.getAttribute('aria-expanded')]), ['Show summary', 'true']);
    // The place and size the native dialog had: a gutter of 1vmin (4px to 12px) on every side, up to 1280 by 940.
    const gutter = Math.min(12, Math.max(4, Math.min(width, height) / 100)), at = await box(dialog);
    const expected = {width: Math.min(1280, width - 2 * gutter), height: Math.min(940, height - 2 * gutter)};
    assert.ok(Math.abs(at.width - expected.width) <= 1 && Math.abs(at.height - expected.height) <= 1, JSON.stringify({at, expected}));
    assert.ok(Math.abs(at.x + at.width / 2 - width / 2) <= 1 && Math.abs(at.y + at.height / 2 - height / 2) <= 1, 'centred: ' + JSON.stringify(at));
    const form = await box(page.locator('#empty'));
    assert.deepEqual([form.x, form.y, form.width, form.height].map(Math.round), [at.x + 1, at.y + 1, at.width - 2, at.height - 2].map(Math.round), 'the form fills the dialog inside its border');
    assert.ok(form.width > card.width || form.height > card.height, 'larger than the summary card');
    assert.equal(await dialog.evaluate(node => getComputedStyle(node).borderTopLeftRadius), '16px');
    // The header and the footer stay in view; the sections between them scroll.
    const head = await box(page.locator('#empty > .hd')), foot = await box(page.locator('#empty > .em-act')), raise = await box(page.locator('#raise'));
    assert.ok(Math.abs(head.y - form.y) <= 1 && Math.abs(foot.y + foot.height - form.y - form.height) <= 1, JSON.stringify({head, foot, form}));
    assert.ok(raise.y >= foot.y && raise.y + raise.height <= foot.y + foot.height);
    if (touch) for (const id of ['emptyX', 'nmCustomize', 'raise']) assert.ok((await box(page.locator('#' + id))).height >= 44, id + ' is a 44px target');
    // The form keeps the page's text size and line height, so it follows the text-size setting.
    assert.deepEqual(await page.locator('#empty').evaluate(node => { const style = getComputedStyle(node), body = getComputedStyle(document.body); return [style.fontSize === body.fontSize, style.lineHeight === body.lineHeight, style.fontFamily === body.fontFamily]; }), [true, true, true]);
    await shot(page, `${width}x${height}-mission-editor`);
  }));

  test('the name and the lead are shadcn Fields and the names are shadcn Inputs, on the map and in the editor, at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await newMission(page, touch);
    // The page's own nodes, with the parts' markup (ui/src/islands/form-fields.tsx): same IDs, names and roles.
    const parts = () => page.evaluate(() => {
      const name = document.getElementById('nmName'), field = name.closest('[data-slot="field"]'), lead = document.getElementById('nmLeadL');
      return {name: name.dataset.slot, label: field && field.querySelector('label[for="nmName"]')?.dataset.slot, tokens: !!field && field.classList.contains('compass-ui'),
        lead: lead.dataset.slot, leadField: !!lead.closest('[data-slot="field"]')?.contains(document.getElementById('nmLeads')), height: Math.round(name.getBoundingClientRect().height)};
    });
    const expected = {name: 'input', label: 'field-label', tokens: true, lead: 'field-label', leadField: true, height: 44};
    assert.deepEqual(await parts(), expected, 'on the map');
    // Review round (2026-12-11): a Field's root keeps the colours of where the form is, the page's on the map and
    // the editor's inside it, for every token the page also defines.
    const keepsColours = () => page.evaluate(() => [...document.querySelectorAll('#empty :is([data-form-part^="field"], [data-form-part="set"])[class~="compass-ui"]')].flatMap(root => {
      const own = getComputedStyle(root), around = getComputedStyle(root.parentElement);
      return ['--background', '--foreground', '--card', '--border', '--muted-foreground', '--subtle', '--primary', '--primary-soft', '--attention']
        .filter(token => own.getPropertyValue(token) !== around.getPropertyValue(token)).map(token => root.className.split(' ')[0] + ' ' + token);
    }));
    assert.deepEqual(await keepsColours(), [], 'the page\'s colours on the map');
    assert.equal(await page.getByRole('textbox', {name: 'Mission name Required'}).evaluate(node => node.id), 'nmName');
    assert.equal(await page.getByRole('radiogroup', {name: 'Mission lead'}).evaluate(node => node.id), 'nmLeads');
    await expand(page, touch);
    assert.deepEqual(await parts(), expected, 'in the editor');
    assert.deepEqual(await keepsColours(), [], 'the editor\'s colours inside it');
    const template = page.locator('#nmBrief .dr > summary').first();
    await activate(template, touch);
    await activate(page.locator('.tp-save-copy > summary'), touch);
    const copy = page.getByRole('textbox', {name: 'Template name'});
    assert.deepEqual(await copy.evaluate(node => [node.dataset.id, node.dataset.slot, node.closest('.tp-save') !== null]), ['tp-name', 'input', true]);
    await copy.fill('Release checks');
    assert.equal(await copy.inputValue(), 'Release checks');
    const save = page.getByRole('button', {name: 'Save as template'});
    assert.equal(await save.isEnabled(), true, 'the name still reaches Save');
    // The name and its Save button share a corner, as they did.
    const corner = locator => locator.evaluate(node => getComputedStyle(node).borderTopLeftRadius);
    assert.equal(await corner(copy), await corner(save));
  }));

  // Review round (2026-12-11).
  test('a full template list is explained in full-strength text in the disabled template name at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await newMission(page, touch);
    await expand(page, touch);
    await activate(page.locator('#nmBrief .dr > summary').first(), touch);
    await activate(page.locator('.tp-save-copy > summary'), touch);
    const copy = page.locator('[data-id="tp-name"]');
    assert.deepEqual(await copy.evaluate(node => [node.disabled, node.placeholder, getComputedStyle(node).opacity]), [true, 'You have 8 templates. Delete one first.', '1']);
  }, page => page.addInitScript(() => localStorage.setItem('coven-compass-templates', JSON.stringify(Array.from({length: 8}, (_, i) => ({name: 'Template ' + (i + 1), brief: {}})))))));

  test('the editor collapses to the summary on a backdrop press and on Escape, not on a drag from inside, and keeps the draft at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await newMission(page, touch);
    const dialog = page.locator('#missionEditor');
    const collapsed = async how => {
      await dialog.waitFor({state: 'hidden'});
      assert.equal(await page.locator('#compassPortals [role="dialog"]').count(), 0, 'the dialog leaves the page after ' + how);
      assert.equal(await formPlace(page), 'map', 'the form is back on the map after ' + how);
      assert.equal(await page.locator('form#empty').count(), 1);
      assert.equal(await page.locator('#nmName').inputValue(), NAME, 'the draft is kept after ' + how);
      assert.equal(await focusedId(page), 'nmCustomize', 'focus goes to Customize after ' + how);
      assert.deepEqual(await page.locator('#nmCustomize').evaluate(node => [node.textContent, node.getAttribute('aria-expanded')]), ['Customize', 'false']);
      assert.deepEqual(await shielded(page), [false, ''], 'the page is back in reach after ' + how);
    };

    await expand(page, touch);
    const point = await outside(page, dialog);
    await press(page, touch, point);
    await collapsed('a backdrop press');

    await expand(page, touch);
    const from = await box(page.locator('#nmTitle'));
    await page.mouse.click(from.x + 4, from.y + 4);
    assert.ok(await dialog.isVisible(), 'a press inside leaves it open');
    await page.mouse.move(from.x + 4, from.y + 4);
    await page.mouse.down();
    await page.mouse.move(...point, {steps: 5});
    await page.mouse.up();
    assert.ok(await dialog.isVisible(), 'a drag that starts inside and ends on the backdrop leaves it open');
    await page.locator('#nmCustomize').focus();
    await page.keyboard.press('Escape');
    await collapsed('Escape');

    await expand(page, touch);
    await activate(page.locator('#nmCustomize'), touch);
    await collapsed('Show summary');

    // Close on the form itself closes the whole form, wherever it is.
    await expand(page, touch);
    await activate(page.locator('#emptyX'), touch);
    await dialog.waitFor({state: 'hidden'});
    assert.equal(await formPlace(page), 'hidden');
    assert.equal(await page.locator('#compassPortals [role="dialog"]').count(), 0);
    assert.deepEqual(await shielded(page), [false, '']);
  }));
}

// Radix starts listening for a press outside one timer tick after a dialog mounts. With every 0ms timer held back,
// that listener is not there yet: the backdrop must still answer, as the native dialog's did.
// Review round (2026-12-11).
test('a focused name shows one focus indicator, the page\'s outline, and the name grows with the text size', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  const name = page.locator('#nmName');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await focusedId(page), 'nmName');
  // The page's 2px outline (it also shows in forced colours), not the Input's translucent ring as well.
  assert.deepEqual(await name.evaluate(node => { const style = getComputedStyle(node); return [node.matches(':focus-visible'), style.outlineStyle, style.outlineWidth, style.boxShadow]; }), [true, 'solid', '2px', 'none']);
  await page.emulateMedia({forcedColors: 'active'});
  assert.deepEqual(await name.evaluate(node => [getComputedStyle(node).outlineStyle, getComputedStyle(node).outlineWidth]), ['solid', '2px'], 'in forced colours too');
  await page.emulateMedia({forcedColors: 'none'});
  assert.equal(await page.locator('label[for="nmName"]').evaluate(node => { const style = getComputedStyle(node); return style.userSelect || style.webkitUserSelect; }), 'text', 'the label can be selected');
  // The page's field grew with the text size (43.3, 44.7 and 50.5px tall at 1, 1.2 and 1.35); the Input is
  // 36px × text size and its border, and never under 44px.
  for (const fs of [1, 1.2, 1.35]) {
    await page.evaluate(value => document.documentElement.style.setProperty('--fs', String(value)), fs);
    const height = (await box(name)).height;
    assert.ok(Math.abs(height - Math.max(44, 36 * fs + 2)) <= 0.5, 'at ' + fs + ': ' + height);
  }
}));

test('a form part keeps the page\'s own class names, even ones that read as utilities', () => withPage(1440, 900, async page => {
  assert.deepEqual(await page.evaluate(() => {
    const node = document.createElement('div');
    node.className = 'hidden grid nm-x';
    window.CompassUI.formPart(node, 'field');
    return ['hidden', 'grid', 'nm-x', 'compass-ui', 'flex'].map(name => node.classList.contains(name));
  }), [true, true, true, true, true]);
}));

test('the editor answers a backdrop press from its first frame', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  await page.evaluate(() => {
    window.__life = {};
    new MutationObserver(() => {
      const there = !!document.getElementById('missionEditor');
      if (there && !window.__life.from) window.__life.from = performance.now();
      if (!there && window.__life.from && !window.__life.to) window.__life.to = performance.now();
    }).observe(document.getElementById('compassPortals'), {childList: true, subtree: true});
  });
  await expand(page, touch);
  const dialog = page.locator('#missionEditor');
  await press(page, touch, await outside(page, dialog));
  await dialog.waitFor({state: 'hidden'});
  const life = await page.evaluate(() => window.__life.to - window.__life.from);
  assert.ok(life < HELD, 'it closed before the held timers could run: ' + life);
  assert.equal(await formPlace(page), 'map');
  assert.equal(await page.locator('#nmName').inputValue(), NAME);
}, page => page.addInitScript(held => {
  const original = window.setTimeout;
  window.setTimeout = (run, delay, ...rest) => original(run, delay ? delay : held, ...rest);
}, HELD)));

// Invariant 9 in the same first frame: a press that starts inside and ends on the backdrop is not a backdrop press.
// The timers are held longer here: a drag and a press take more steps than one press.
const HELD_DRAG = 10000;
test('a drag from inside the editor to its backdrop in its first frame does not close it; a press on the backdrop then does', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  await page.evaluate(() => { window.__opened = 0; new MutationObserver(() => { if (document.getElementById('missionEditor')) window.__opened ||= performance.now(); }).observe(document.getElementById('compassPortals'), {childList: true, subtree: true}); });
  await expand(page, touch);
  const dialog = page.locator('#missionEditor');
  const title = await box(page.locator('#nmTitle'));
  const gutter = await outside(page, dialog);
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(...gutter, {steps: 4});
  await page.mouse.up();
  assert.ok(await page.evaluate(() => performance.now() - window.__opened) < HELD_DRAG, 'the drag ended before the held timers could run');
  assert.ok(await dialog.isVisible(), 'a drag from inside does not dismiss');
  assert.equal(await formPlace(page), 'editor');
  // The early press is still answered, so the drag above was not ignored for want of a listener.
  await press(page, touch, gutter);
  await dialog.waitFor({state: 'hidden'});
  assert.ok(await page.evaluate(() => performance.now() - window.__opened) < HELD_DRAG, 'it closed before the held timers could run');
  assert.equal(await page.locator('#nmName').inputValue(), NAME);
}, page => page.addInitScript(held => {
  const original = window.setTimeout;
  window.setTimeout = (run, delay, ...rest) => original(run, delay ? delay : held, ...rest);
}, HELD_DRAG)));

// Review round (2026-12-11). Radix and the backdrop hook each start listening after a 0ms timer, in an order that
// depends on how the dialog mounts. Run the queued 0ms timers one at a time: whichever have run when the press
// lands, the backdrop is answered.
for (const steps of [0, 1, 2, 3]) test('a backdrop press is answered whichever opening timers have run (' + steps + ')', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  await page.evaluate(() => { window.__hold = true; });
  await expand(page, touch);
  const dialog = page.locator('#missionEditor');
  for (let i = 0; i < steps; i++) await page.evaluate(() => window.__step());
  await press(page, touch, await outside(page, dialog));
  await page.evaluate(() => { window.__hold = false; while (window.__queue.length) window.__step(); });
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await formPlace(page), 'map');
  assert.equal(await page.locator('#nmName').inputValue(), NAME, 'collapsed, with the draft');
}, page => page.addInitScript(() => {
  const original = window.setTimeout, clear = window.clearTimeout;
  let next = 1e9;
  window.__hold = false; window.__queue = [];
  window.setTimeout = (run, delay, ...rest) => {
    if (!window.__hold || delay) return original(run, delay, ...rest);
    const id = ++next; window.__queue.push({id, run, rest}); return id;
  };
  window.clearTimeout = id => { const at = window.__queue.findIndex(timer => timer.id === id); if (at >= 0) window.__queue.splice(at, 1); else clear(id); };
  window.__step = () => { const timer = window.__queue.shift(); if (timer) timer.run(...timer.rest); };
})));

test('keys pressed in the editor do not reach the page, Tab stays inside, and a new mission can be created from it', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  await expand(page, touch);
  const dialog = page.locator('#missionEditor');
  const before = await page.evaluate(() => [location.hash, document.getElementById('plan').getAttribute('viewBox'), document.getElementById('psyche').hidden, document.getElementById('atlasSidebar').hidden]);
  await page.locator('#nmTitle').focus();
  for (const key of ['ControlOrMeta+b', '0', '+', '-', 'ArrowLeft', 'ArrowUp', 'm', 'k']) await page.keyboard.press(key);
  assert.deepEqual(await page.evaluate(() => [location.hash, document.getElementById('plan').getAttribute('viewBox'), document.getElementById('psyche').hidden, document.getElementById('atlasSidebar').hidden]), before, 'the page did not act on them');
  assert.ok(await dialog.isVisible());
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'Tab ' + (i + 1) + ' stays inside');
    seen.add(await page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName));
  }
  for (const id of ['emptyX', 'nmName', 'nmCustomize', 'raise']) assert.ok(seen.has(id), 'Tab reaches #' + id + ': ' + [...seen].join(' '));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)));
  // Typing in the name field is ordinary typing.
  await page.locator('#nmName').fill('Draft the handover note');
  const missions = await page.locator('g.lead-node').count();
  await page.locator('#raise').click();
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await formPlace(page), 'hidden');
  await page.waitForFunction(count => document.querySelectorAll('g.lead-node').length === count + 1, missions);
  assert.deepEqual(await shielded(page), [false, '']);
}));

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('Edit brief opens the same Dialog from a mission\'s details and returns there at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await editBrief(page, touch);
    const dialog = page.locator('#missionEditor');
    assert.equal(await page.getByRole('dialog', {name: 'Edit brief'}).count(), 1);
    assert.deepEqual(await dialog.evaluate(node => [node.dataset.slot, node.contains(document.getElementById('empty'))]), ['dialog-content', true]);
    assert.equal(await focusedId(page), 'nmTitle');
    assert.equal(await page.locator('#raise').innerText(), 'Save brief');
    assert.ok(await page.locator('#nmNameSec').isHidden(), 'the name is not edited here');
    assert.deepEqual(await shielded(page), [true, 'none']);
    await shot(page, `${width}x${height}-edit-brief`);
    // Escape leaves the brief unchanged and goes back to the control that opened the editor.
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'hidden'});
    assert.equal(await formPlace(page), 'hidden');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.focus), 'edit-brief');
    assert.deepEqual(await shielded(page), [false, '']);
    // A backdrop press does the same.
    await activate(page.locator('#inspect [data-focus="edit-brief"]'), touch);
    await dialog.waitFor();
    await press(page, touch, await outside(page, dialog));
    await dialog.waitFor({state: 'hidden'});
    assert.equal(await formPlace(page), 'hidden');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.focus), 'edit-brief');
  }));
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('the success criteria are shadcn FieldSets, Fields, Inputs and a Textarea with the same names, and the errors stay a polite list, at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await newMission(page, touch);
    await expand(page, touch);
    const editor = page.locator('#missionEditor');
    await activate(editor.locator('[data-id="bp-add"]'), touch);
    for (const name of ['Custom evidence', 'Quality rubric', 'Attempt limits']) await activate(editor.locator('.bp-editor-section > summary').filter({hasText: name}), touch);
    // The names and descriptions the journeys use are unchanged; the nodes carry the parts' markup.
    const slots = locator => locator.evaluate(node => [node.dataset.slot, node.closest('[data-slot="field"]') !== null]);
    const score = editor.getByRole('spinbutton', {name: 'Minimum weighted score (%)', exact: true});
    assert.deepEqual(await slots(score), ['input', true]);
    assert.equal(await score.getAttribute('data-id'), 'bp-min');
    assert.deepEqual(await editor.locator(`label[for="${await score.getAttribute('id')}"]`).evaluate(node => [node.dataset.slot, node.textContent]), ['field-label', 'Minimum weighted score']);
    const attempts = editor.getByRole('spinbutton', {name: 'Total attempts', exact: true});
    assert.deepEqual([await attempts.getAttribute('data-id'), ...await slots(attempts)], ['bp-attempts', 'input', true]);
    const conditions = editor.getByRole('textbox', {name: 'Evidence conditions', exact: true});
    assert.deepEqual([await conditions.getAttribute('data-id'), ...await slots(conditions)], ['bp-custom', 'textarea', true]);
    assert.deepEqual(await conditions.evaluate(node => { const hint = document.getElementById(node.getAttribute('aria-describedby')); return [hint.dataset.slot, hint.textContent.startsWith('One condition per line.')]; }), ['field-description', true]);
    assert.deepEqual(await editor.locator('fieldset.bp-editor-required').evaluate(node => [node.dataset.slot, node.querySelector(':scope > legend').dataset.slot, node.querySelector(':scope > legend').textContent]), ['field-set', 'field-legend', 'Required evidence']);
    // A choice is still a native checkbox named by its card, and the card is a horizontal Field.
    const review = editor.getByRole('checkbox', {name: 'Independent review passes', exact: true});
    assert.deepEqual(await review.evaluate(node => [node.dataset.id, node.closest('label').dataset.slot, node.closest('label').dataset.orientation]), ['bp-c-review', 'field', 'horizontal']);
    // An invalid score: the message is the same, in FieldError's markup, announced politely as before (no alert role).
    await score.fill('150');
    const errors = editor.locator('#nmSuccessErrors');
    await errors.locator('li').first().waitFor();
    assert.deepEqual(await errors.evaluate(node => [node.dataset.slot, node.getAttribute('role'), node.getAttribute('aria-live'), node === node.parentElement.lastElementChild]), ['field-error', null, 'polite', true]);
    assert.equal(await score.getAttribute('aria-invalid'), 'true');
    assert.equal(await score.getAttribute('aria-describedby'), 'nmSuccessErrors');
    // The form's own type, and a 44px target on touch layouts.
    const sizes = await score.evaluate(node => [getComputedStyle(node).fontSize, getComputedStyle(node.closest('#empty')).fontSize, Math.round(node.getBoundingClientRect().height)]);
    if (touch) assert.ok(sizes[2] >= 44, 'a 44px target: ' + sizes);
    else assert.equal(sizes[0], sizes[1], 'the score is set in the form\'s type');
    // Review round (2026-12-11). A legend sits in its fieldset's top border and leaves the rest of the border drawn
    // (WebKit stretched it across a flex fieldset); the label text can be selected.
    assert.deepEqual(await editor.locator('fieldset[data-slot="field-set"]').evaluateAll(sets => sets.map(set => {
      const legend = set.querySelector(':scope > legend');
      return [getComputedStyle(set).display, legend.getBoundingClientRect().width < set.getBoundingClientRect().width / 2];
    })).then(rows => [...new Set(rows.map(String))]), ['block,true']);
    assert.equal(await editor.locator(`label[for="${await score.getAttribute('id')}"]`).evaluate(node => { const style = getComputedStyle(node); return style.userSelect || style.webkitUserSelect; }), 'text');
    // Every Field and FieldSet root keeps the editor's colours for the tokens the page also defines.
    assert.deepEqual(await editor.locator('.bp-editor :is([data-form-part^="field"], [data-form-part="set"])[class~="compass-ui"]').evaluateAll(roots => roots.flatMap(root => {
      const own = getComputedStyle(root), around = getComputedStyle(root.parentElement);
      return ['--border', '--muted-foreground', '--subtle', '--card'].filter(token => own.getPropertyValue(token) !== around.getPropertyValue(token));
    })), []);
    // An input grows with the text size from 36px, as the page's did (43.4px at 135%).
    if (!touch) {
      await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
      const tall = await editor.locator('[data-id="bp-attempts"]').evaluate(node => node.getBoundingClientRect().height);
      assert.ok(tall >= 42, 'the attempts input at 135%: ' + tall);
    }
  }));
}

// Review round (2026-12-09).
test('the completion rule\'s error list keeps its bullets inside the Dialog', () => withPage(1440, 900, async (page, touch) => {
  await newMission(page, touch);
  await expand(page, touch);
  await page.locator('#missionEditor').getByText('Add criteria').first().click();
  await page.locator('#missionEditor').getByText('Quality rubric').first().click();
  const errors = page.locator('#missionEditor #nmSuccessErrors');
  await errors.waitFor({state: 'attached'});
  // Lists inside an island have no markers unless they ask for them; this one is a list of problems to fix.
  assert.deepEqual(await errors.evaluate(node => {
    const item = node.appendChild(document.createElement('li'));
    item.textContent = 'A problem to fix';
    const style = getComputedStyle(node), shown = [style.listStyleType, style.display !== 'none', getComputedStyle(item).display];
    item.remove();
    return shown;
  }), ['disc', true, 'list-item']);
}));
