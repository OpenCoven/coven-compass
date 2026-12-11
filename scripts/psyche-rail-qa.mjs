// The Psyche rail island: its tab row as the header, the header's rail toggle, the window buttons and the composer.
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
  const touch = width <= 1100 || height < 500;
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
const box = locator => locator.boundingBox();
const focused = page => page.evaluate(() => document.activeElement && document.activeElement.id);
const open = (page, touch) => page.locator(touch ? '#atlasMobileActivity' : '#launcher').click();
const TABS = [['tabChat', 'Conversation', 'stream'], ['tabNeeds', 'Inbox', 'notif'], ['tabProject', 'Project', 'castPane'], ['tabFams', 'Familiars', 'fams']];

for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
  test('the tab row is the rail\'s header and shows one panel at a time at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    const rail = page.locator('#psyche');
    await open(page, touch);
    await rail.waitFor();
    assert.equal(await rail.getAttribute('aria-label'), 'Psyche, the channel');
    const head = await box(page.locator('#psyche .p-h')), at = await box(rail), bar = await box(page.locator('#workspaceBar'));
    assert.ok(head.y - at.y <= 1.5 && head.height === bar.height, 'the tab row is the first row, as tall as the workspace header');
    if (!touch) assert.equal(head.y, bar.y, 'docked, the tab row sits on the workspace header\'s line');
    // No title row: the heading stays for assistive technology only.
    const title = await box(page.locator('#psyche h1'));
    assert.ok(title.width <= 1 && title.height <= 1);
    assert.equal(await page.locator('#psyche h1').innerText(), 'Psyche');

    const list = page.getByRole('tablist', {name: 'Psyche panel'}), tabs = list.getByRole('tab');
    assert.deepEqual(await tabs.evaluateAll(all => all.map(tab => [tab.id, tab.firstChild.textContent, tab.getAttribute('aria-controls')])), TABS);
    const strip = await box(list);
    for (const tab of await tabs.all()) {
      const b = await box(tab), id = await tab.getAttribute('id');
      assert.ok(b.x >= strip.x - 1 && b.x + b.width <= strip.x + strip.width + 1, id + ' is shown whole');
      assert.ok(b.height >= (touch ? 44 : 40), id + ' is ' + b.height + 'px tall');
    }
    for (const [id, , panel] of TABS) {
      await page.locator('#' + id).click();
      assert.deepEqual(await tabs.evaluateAll(all => all.filter(tab => tab.getAttribute('aria-selected') === 'true').map(tab => tab.id)), [id]);
      assert.equal(await page.locator('#' + id).getAttribute('tabindex'), '0');
      for (const [, , other] of TABS) assert.equal(await page.locator('#' + other).isVisible(), other === panel, other + ' while ' + id + ' is selected');
      assert.equal(await page.locator('#' + panel).getAttribute('aria-labelledby'), id);
      assert.equal(await page.locator('#comp').isVisible(), id === 'tabChat', 'only the conversation has the composer');
      if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-' + panel + '.png')});
    }
    // The Inbox tab counts the requests its panel lists.
    await page.locator('#tabNeeds').click();
    const waiting = await page.locator('#notif .needs-list > .nitem').count();
    assert.ok(waiting > 0);
    assert.equal(await page.locator('#tabNeedsN').innerText(), String(waiting));
    assert.equal(await page.locator('#tabNeeds').innerText().then(text => text.replace(/\s+/g, ' ').trim()), 'Inbox ' + waiting);
  }));

  test('the window buttons keep their names and targets, and fit the tab row at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await open(page, touch);
    const head = await box(page.locator('#psyche .p-h'));
    const names = touch ? ['Minimize to corner', 'Collapse to rail'] : ['Float Psyche as a chat window', 'Minimize to corner', 'Collapse to rail'];
    assert.deepEqual(await page.locator('#psyche .p-h > button:visible').evaluateAll(all => all.map(el => el.getAttribute('aria-label'))), names);
    for (const name of names) {
      const b = await box(page.locator('#psyche').getByRole('button', {name, exact: true}));
      assert.ok(b.width >= (touch ? 44 : 28) && b.height >= (touch ? 44 : 28), name + ' is ' + b.width + '×' + b.height);
      assert.ok(b.x >= head.x && b.x + b.width <= head.x + head.width && b.y >= head.y && b.y + b.height <= head.y + head.height, name + ' sits in the tab row');
    }
    const strip = await box(page.getByRole('tablist', {name: 'Psyche panel'})), first = await box(page.locator('#psyche .p-h > button:visible').first());
    assert.ok(strip.x + strip.width <= first.x + 1, 'the tabs end before the buttons');
    assert.equal(await page.locator('#psyche .p-h [title]').count(), 0, 'one tip per control: no native title beside the tooltip');
    await page.getByRole('button', {name: 'Collapse to rail', exact: true}).click();
    await page.locator('#psyche').waitFor({state: 'hidden'});
    assert.equal(await page.locator('#launcher').getAttribute('data-placement'), 'rail');
  }));
}

test('the header toggle shows and hides the docked rail and keeps the launcher\'s place', () => withPage(1440, 900, async page => {
  const toggle = page.getByRole('button', {name: 'Toggle Psyche', exact: true}), rail = page.locator('#psyche'), launcher = page.locator('#launcher');
  assert.equal(await toggle.getAttribute('id'), 'atlasPsyche');
  assert.equal(await toggle.getAttribute('aria-controls'), 'psyche');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.evaluate(el => el === [...el.closest('#atlasHeader').querySelectorAll('button, summary')].pop()), true, 'the rail toggle is the last control in the header');
  await toggle.click();
  await rail.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('#app.docked').count(), 1);
  assert.equal(await focused(page), 'say', 'opening hands the keyboard to the composer, as the launcher does');
  assert.ok(await launcher.isHidden());
  // The toggle stays beside the rail it controls.
  const t = await box(toggle), r = await box(rail), bar = await box(page.locator('#workspaceBar'));
  assert.ok(Math.abs(bar.x + bar.width - r.x) <= 6 && t.x + t.width <= r.x, 'the toggle sits at the header\'s end, against the rail');
  if (shots) await page.screenshot({path: join(shots, '1440x900-docked.png')});
  await page.getByRole('button', {name: 'Minimize to corner', exact: true}).click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await launcher.getAttribute('data-placement'), 'corner');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await rail.waitFor();
  await toggle.click();
  await rail.waitFor({state: 'hidden'});
  assert.equal(await focused(page), 'atlasPsyche', 'closing from the toggle leaves the keyboard on it');
  assert.equal(await launcher.getAttribute('data-placement'), 'corner', 'the toggle does not move the launcher');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  // A floating window is open too.
  await toggle.click();
  await page.getByRole('button', {name: 'Float Psyche as a chat window', exact: true}).click();
  assert.equal(await page.locator('#app.docked').count(), 0);
  assert.equal(await focused(page), 'dockBtn');
  assert.equal(await page.locator('#dockBtn').getAttribute('aria-label'), 'Dock Psyche as a side panel');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.locator('#dockBtn').click();
  assert.equal(await page.locator('#app.docked').count(), 1);
}));

test('touch layouts open Psyche from the dock, so the header has no rail toggle', async () => {
  for (const [width, height] of [[390, 844], [844, 390], [1024, 768]]) await withPage(width, height, async page => {
    assert.equal(await page.locator('#atlasPsyche').isVisible(), false, width + '×' + height);
  });
});

test('arrow keys walk the tabs and select as they go; the window buttons name themselves on keyboard focus', () => withPage(1440, 900, async page => {
  await open(page, false);
  const selected = () => page.locator('#psyche [role="tab"][aria-selected="true"]').getAttribute('id');
  await page.locator('#tabChat').focus();
  for (const id of ['tabNeeds', 'tabProject', 'tabFams', 'tabChat']) {
    await page.keyboard.press('ArrowRight');
    await page.locator('#' + id + '[aria-selected="true"]').waitFor();
    assert.equal(await focused(page), id);
  }
  await page.keyboard.press('ArrowLeft');
  await page.locator('#tabFams[aria-selected="true"]').waitFor();
  assert.equal(await page.locator('#fams').isVisible(), true);
  assert.equal(await page.locator('#app.docked').count(), 1);
  // Escape steps back to the conversation before it closes the rail.
  await page.keyboard.press('Escape');
  assert.equal(await selected(), 'tabChat');
  assert.equal(await focused(page), 'tabChat');
  // Still in keyboard use, focus that reaches a window button shows its tip (WebKit's Tab skips buttons, so focus moves in code).
  await page.locator('#dockBtn').focus();
  await page.locator('[data-slot="tooltip-content"]').filter({hasText: 'Float Psyche as a chat window'}).waitFor();
  await page.locator('#minBtn').focus();
  await page.locator('[data-slot="tooltip-content"]').filter({hasText: 'Minimize to corner'}).waitFor();
}));

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('the composer keeps its parts, suggestion and send at ' + width + '×' + height, () => withPage(width, height, async (page, touch) => {
    await open(page, touch);
    const say = page.getByRole('textbox', {name: 'Message to Psyche'}), send = page.getByRole('button', {name: 'Send to Psyche', exact: true}), field = page.locator('#comp .field');
    assert.equal(await say.getAttribute('id'), 'say');
    assert.equal(await say.getAttribute('maxlength'), '500');
    assert.equal(await send.getAttribute('id'), 'send');
    assert.equal(await send.getAttribute('type'), 'submit');
    assert.ok(await send.isDisabled(), 'nothing to send yet');
    assert.equal(await field.evaluate(el => el.firstElementChild.id), 'route', 'the route is the field\'s top strip');
    assert.equal((await page.locator('#route .rt-k').innerText()).trim(), 'To');
    const frame = await box(field), rail = await box(page.locator('#psyche'));
    assert.ok(frame.x >= rail.x && frame.x + frame.width <= rail.x + rail.width && frame.y + frame.height <= rail.y + rail.height, 'the field sits inside the rail');
    for (const part of [say, send]) {
      const b = await box(part);
      assert.ok(b.x >= frame.x && b.x + b.width <= frame.x + frame.width && b.y >= frame.y && b.y + b.height <= frame.y + frame.height);
    }
    const target = await box(send);
    assert.ok(target.width >= (touch ? 44 : 32) && target.height >= (touch ? 44 : 32));
    // The suggestion sits in the field as ghost text exactly over what is typed; Tab takes it.
    await say.fill('Cody, why');
    const key = page.getByRole('button', {name: 'Use the suggested message', exact: true});
    await key.waitFor();
    assert.equal((await key.innerText()).trim(), 'Tab');
    assert.match(await page.locator('#sugSr').evaluate(el => el.textContent), /^Suggested: Cody, why .+ Press Tab to use it\.$/);
    const [typed, ghost] = await page.evaluate(() => [document.getElementById('say'), document.getElementById('sug')].map(el => { const b = el.getBoundingClientRect(), s = getComputedStyle(el); return [Math.round(b.x), s.fontSize, s.fontFamily, s.letterSpacing]; }));
    assert.deepEqual(typed, ghost, 'typed text and ghost text share one origin and one face');
    assert.ok(await send.isEnabled());
    if (shots) await page.screenshot({path: join(shots, width + 'x' + height + '-composer.png')});
    await say.press('Tab');
    const whole = await say.inputValue();
    assert.ok(whole.startsWith('Cody, why ') && whole.length > 10);
    await key.waitFor({state: 'hidden'});
    await say.press('Enter');
    assert.equal(await say.inputValue(), '');
    assert.ok(await send.isDisabled());
    await page.locator('#stream').getByText(whole, {exact: true}).first().waitFor();
  }));
}

// Review round (2026-12-09): focus that reaches the tab row some other way than the arrow keys.
const selectedTab = page => page.locator('#psyche [role="tab"][aria-selected="true"]').evaluateAll(all => all.map(tab => tab.id));
const backTab = engine === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';

test('a sheet that reopens shows the conversation, whichever tab had the keyboard when it closed', () => withPage(390, 844, async (page, touch) => {
  await open(page, touch);
  await page.locator('#tabFams').tap();
  await page.locator('#tabFams[aria-selected="true"]').waitFor();
  await page.locator('#tabFams').focus();
  await page.keyboard.press('Escape');
  await page.locator('#psyche').waitFor({state: 'hidden'});
  await open(page, touch);
  await page.locator('#stream').waitFor();
  assert.deepEqual(await selectedTab(page), ['tabChat'], 'the remembered tab took focus and was not selected by it');
  assert.equal(await page.locator('#fams').isVisible(), false);
  assert.deepEqual(await page.locator('#psyche [role="tab"][tabindex="0"]').evaluateAll(all => all.map(tab => tab.id)), ['tabChat'], 'the selected tab is the row\'s Tab stop');
  assert.equal(await focused(page), 'tabChat', 'and it has the keyboard');
}));

test('Shift+Tab from the tab row stays in the sheet', () => withPage(390, 844, async (page, touch) => {
  await open(page, touch);
  await page.locator('#tabChat').focus();
  await page.keyboard.press(backTab);
  const at = await page.evaluate(() => { const el = document.activeElement; return [!!el.closest('#psyche'), el.getAttribute('role') === 'tab', el.tagName]; });
  assert.deepEqual(at.slice(0, 2), [true, false], 'focus wrapped to the sheet\'s last control: ' + at);
  assert.deepEqual(await selectedTab(page), ['tabChat']);
  assert.equal(await focused(page), 'say', 'which is the composer, the last control that can take focus');
}));

test('Escape gives the keyboard back to whichever control opened the rail', () => withPage(1440, 900, async page => {
  const toggle = page.locator('#atlasPsyche'), rail = page.locator('#psyche');
  await toggle.click();
  await rail.waitFor();
  await page.locator('#tabChat').focus();
  await page.keyboard.press('Escape');
  await rail.waitFor({state: 'hidden'});
  assert.equal(await focused(page), 'atlasPsyche', 'opened from the header, Escape returns there');
  await page.locator('#launcher').click();
  await rail.waitFor();
  await page.locator('#tabChat').focus();
  await page.keyboard.press('Escape');
  await rail.waitFor({state: 'hidden'});
  assert.equal(await focused(page), 'launcher', 'opened from the launcher, Escape returns there');
  // The rail's own buttons collapse it to the launcher, whoever opened it.
  await toggle.click();
  await rail.waitFor();
  await page.getByRole('button', {name: 'Collapse to rail', exact: true}).click();
  await rail.waitFor({state: 'hidden'});
  assert.equal(await focused(page), 'launcher');
}));

test('a tab row too narrow for its tabs shows that it scrolls and keeps the selected tab in view', () => withPage(320, 640, async (page, touch) => {
  await open(page, touch);
  const list = page.getByRole('tablist', {name: 'Psyche panel'});
  const read = () => list.evaluate(el => {
    const row = el.getBoundingClientRect(), tab = el.querySelector('[aria-selected="true"]').getBoundingClientRect();
    return {more: el.dataset.more, fades: getComputedStyle(el).maskImage !== 'none', hidden: el.scrollWidth - el.clientWidth, whole: tab.left >= row.left - 0.5 && tab.right <= row.right + 0.5, id: el.querySelector('[aria-selected="true"]').id};
  });
  const start = await read();
  assert.ok(start.hidden > 0, 'the row scrolls at this width: ' + JSON.stringify(start));
  assert.deepEqual([start.more, start.fades, start.whole, start.id], ['end', true, true, 'tabChat']);
  await page.locator('#tabChat').focus();
  await page.keyboard.press('End');
  await page.locator('#tabFams[aria-selected="true"]').waitFor();
  await page.waitForFunction(() => document.querySelector('#psyche [role="tablist"]').dataset.more === 'start');
  const end = await read();
  assert.deepEqual([end.fades, end.whole, end.id], [true, true, 'tabFams']);
  // The page selects the conversation itself when Escape steps back; the row follows.
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('#psyche [role="tablist"]').dataset.more === 'end');
  assert.ok((await read()).whole);
}));

test('a row with room for every tab has no fade', () => withPage(1440, 900, async page => {
  await open(page, false);
  const list = page.getByRole('tablist', {name: 'Psyche panel'});
  assert.deepEqual(await list.evaluate(el => [el.dataset.more, getComputedStyle(el).maskImage]), ['none', 'none']);
}));
