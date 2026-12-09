// The request dialogs as shadcn islands: the approval dialog (#approvalDialog) and the review queue (#reviewQueue).
// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());

async function withPage(width, height, path, run) {
  const touch = width < 1000;
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL(path, base).href);
    await run(page, touch);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
const box = locator => locator.boundingBox();
const isFocused = locator => locator.evaluate(node => node === document.activeElement);
const shot = (page, name) => shots ? page.screenshot({path: join(shots, name + '.png')}) : null;
const activate = (control, touch) => touch ? control.tap() : control.click();
// What a press outside a dialog must not reach: the page's address and its panels.
const behind = page => page.evaluate(() => [location.hash, ...['#atlasSidebar', '#atlasMissionBrowser', '#psyche'].map(id => document.querySelector(id)?.hidden)]);
// Radix hides the page around an open dialog (aria-hidden on everything but live regions' containers) and turns its pointer events off.
const shielded = (page, opener) => opener.evaluate(node => [!!node.closest('[aria-hidden="true"]'), document.body.style.pointerEvents]);
const inboxCount = async page => Number(/, (\d+) pending request/.exec(await page.locator('#approvalInbox').getAttribute('aria-label'))[1]);

const DIALOGS = {
  'approval dialog': {path: '#/coven', id: 'approvalDialog', heading: 'approvalHeading', described: 'approvalSource', close: 'Close approval',
    opener: page => page.locator('#approvalPriority')},
  'review queue': {path: '?display=table#/project/psyche-build', id: 'reviewQueue', heading: 'queueHeading', described: null, close: 'Close queue',
    opener: page => page.locator('tr[data-mission="m-2"] .reader-request')},
};

for (const [name, d] of Object.entries(DIALOGS)) {
  test('the ' + name + ' is a centred dialog with a pointer and a bottom drawer on a phone', async () => {
    await withPage(1440, 900, d.path, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await activate(d.opener(page), touch);
      await dialog.waitFor();
      assert.equal(await dialog.getAttribute('role'), 'dialog');
      assert.equal(await dialog.getAttribute('data-slot'), 'dialog-content');
      assert.equal(await dialog.getAttribute('aria-labelledby'), d.heading);
      assert.equal(await dialog.getAttribute('aria-describedby'), d.described);
      const title = await page.locator('#' + d.heading).innerText();
      assert.ok(title.trim());
      assert.equal(await page.getByRole('dialog', {name: title, exact: true}).count(), 1, 'one dialog, named by its heading');
      const at = await box(dialog), close = await box(dialog.getByRole('button', {name: d.close, exact: true}));
      assert.ok(Math.abs(at.x + at.width / 2 - 720) <= 1 && Math.abs(at.y + at.height / 2 - 450) <= 1, 'centred: ' + JSON.stringify(at));
      assert.equal(Math.round(at.width), 608);
      assert.ok(at.y >= 16 && at.y + at.height <= 884, 'a margin above and below');
      assert.ok(close.width >= 28 && close.height >= 28 && close.x + close.width <= at.x + at.width - 8 && close.y - at.y <= 16, 'the close control is in the top right corner');
      // The page behind is covered and out of reach.
      assert.ok(await page.evaluate(() => [[6, 6], [720, 8], [1434, 894]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('#compassPortals'))));
      assert.deepEqual(await shielded(page, d.opener(page)), [true, 'none'], 'the opener is hidden from assistive technology and from the pointer');
      await shot(page, '1440x900-' + d.id);
    });
    await withPage(390, 844, d.path, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await activate(d.opener(page), touch);
      await dialog.waitFor();
      assert.equal(await dialog.getAttribute('role'), 'dialog');
      assert.equal(await dialog.getAttribute('data-slot'), 'drawer-content');
      assert.equal(await dialog.getAttribute('aria-labelledby'), d.heading);
      const at = await box(dialog);
      assert.ok(at.x === 0 && at.width === 390 && Math.abs(at.y + at.height - 844) <= 0.5, 'docked to the bottom edge: ' + JSON.stringify(at));
      assert.ok(at.y >= 48, 'the page shows above the drawer');
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'nothing overflows sideways');
      for (const control of await dialog.locator('button:visible, summary:visible, input:visible').all()) {
        const b = await box(control), label = await control.evaluate(node => node.getAttribute('aria-label') || node.textContent.trim().slice(0, 40) || node.id);
        if (await control.evaluate(node => node.matches('.rf, .approval-subject'))) continue; // references and names in running text
        assert.ok(b.height >= 44 || (await control.evaluate(node => node.closest('[data-slot="input-group"]')?.getBoundingClientRect().height ?? 0)) >= 44, label + ' is ' + b.height + 'px tall');
      }
      await shot(page, '390x844-' + d.id);
    });
  });

  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test('the ' + name + ' closes on a backdrop press and on Escape, not on a drag from inside, and hands focus back at ' + width + '×' + height, () => withPage(width, height, d.path, async (page, touch) => {
      const opener = d.opener(page), dialog = page.locator('#' + d.id), heading = page.locator('#' + d.heading);
      await opener.waitFor();
      const before = await behind(page);
      const open = async () => { await activate(opener, touch); await dialog.waitFor(); };

      await open();
      const at = await box(dialog), outside = touch ? [195, Math.min(24, at.y / 2)] : [6, 6];
      assert.ok(outside[1] < at.y, 'the press is outside the dialog');
      if (touch) await page.touchscreen.tap(...outside); else await page.mouse.click(...outside);
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(opener), 'focus returns to the opener after a backdrop press');
      assert.deepEqual(await shielded(page, opener), [false, ''], 'the page is back in reach');
      assert.deepEqual(await behind(page), before, 'the press reached nothing behind the dialog');
      assert.ok(await opener.isVisible(), 'dismissal decides nothing');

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
      assert.ok(await isFocused(opener), 'focus returns to the opener after Escape');
      assert.deepEqual(await shielded(page, opener), [false, '']);
      assert.deepEqual(await behind(page), before);
      assert.ok(await opener.isVisible());

      await open();
      await activate(dialog.getByRole('button', {name: d.close, exact: true}), touch);
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(opener), 'focus returns to the opener after the close control');
    }));
  }

  test('the ' + name + '\'s drawer follows a drag on its handle', () => withPage(390, 844, d.path, async (page, touch) => {
    const opener = d.opener(page), dialog = page.locator('#' + d.id), handle = dialog.locator('[data-slot="drawer-handle"]');
    await activate(opener, touch);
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
    assert.ok(await isFocused(opener));
    assert.ok(await opener.isVisible(), 'dismissal decides nothing');
  }));

  test('the ' + name + ' stays within reach on a phone on its side and at double scale', async () => {
    await withPage(844, 390, d.path, async (page, touch) => {
      const dialog = page.locator('#' + d.id);
      await activate(d.opener(page), touch);
      await dialog.waitFor();
      const at = await box(dialog);
      assert.ok(at.x >= 0 && at.x + at.width <= 845 && at.y >= 0 && at.y + at.height <= 391, 'inside the viewport: ' + JSON.stringify(at));
      for (const control of [dialog.getByRole('button', {name: d.close, exact: true}), dialog.locator('button:enabled:visible').last()]) {
        await control.scrollIntoViewIfNeeded();
        const b = await box(control);
        assert.ok(b.y >= at.y - 0.5 && b.y + b.height <= at.y + at.height + 0.5 && b.x >= at.x && b.x + b.width <= at.x + at.width, JSON.stringify(b));
        assert.ok(await control.evaluate(node => { const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return node.contains(hit); }), 'nothing covers it');
      }
      await shot(page, '844x390-' + d.id);
    });
    await withPage(1440, 840, d.path, async (page, touch) => {
      await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
      const opener = d.opener(page), dialog = page.locator('#' + d.id);
      await opener.press('Enter');
      await dialog.waitFor();
      await page.setViewportSize({width: 1440, height: 520});
      for (const control of [dialog.getByRole('button', {name: d.close, exact: true}), dialog.locator('button:enabled:visible').last()]) {
        await control.scrollIntoViewIfNeeded();
        const b = await box(control);
        assert.ok(b && b.y >= 0 && b.y + b.height <= 521 && b.x >= 0 && b.x + b.width <= 1441, JSON.stringify(b));
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state: 'hidden'});
      assert.ok(await isFocused(opener));
    });
  });
}

test('the approval dialog shows the request, then its facts, then the decision in its footer', () => withPage(1440, 900, '#/coven', async page => {
  const dialog = page.locator('#approvalDialog');
  const stripTitle = await page.locator('#approvalPriorityTitle').innerText();
  await page.locator('#approvalPriority').click();
  await dialog.waitFor();
  assert.ok(await isFocused(page.locator('#approvalHeading')), 'the title takes focus');
  assert.equal(await page.locator('#approvalHeading').innerText(), stripTitle);
  assert.match(await page.locator('#approvalSource').innerText(), /\S/);
  assert.ok(await dialog.getByText('Awaiting approval', {exact: true}).isVisible());

  const hold = dialog.getByRole('button', {name: 'Hold', exact: true}), allow = dialog.getByRole('button', {name: 'Allow once', exact: true}), inbox = page.locator('#approvalInbox');
  const at = await box(dialog), heading = await box(page.locator('#approvalHeading')), card = await box(page.locator('#approvalDecision')), facts = await box(page.locator('#approvalFacts'));
  const h = await box(hold), a = await box(allow), i = await box(inbox);
  assert.ok(heading.y + heading.height <= card.y && card.y + card.height <= facts.y && facts.y + facts.height <= h.y, 'title, request, facts, decision from top to bottom');
  assert.ok(Math.abs(h.y - a.y) <= 1 && Math.abs(h.height - a.height) <= 1 && h.x + h.width <= a.x && i.x + i.width <= h.x, 'inbox, Hold, Allow once on one row');
  assert.ok(at.y + at.height - (a.y + a.height) <= 24 && at.x + at.width - (a.x + a.width) <= 28, 'Allow once ends the dialog');
  assert.ok(await hold.isEnabled() && await allow.isEnabled());
  assert.equal(await page.locator('#approvalDecision').getByRole('button', {name: /^(Hold|Allow once)$/}).count(), 0, 'the decision is offered once');
  for (const control of [hold, allow, inbox, page.locator('#approvalClose')]) assert.ok((await box(control)).height >= 28);

  // The inbox link carries the count the strip announced.
  const pending = await inboxCount(page);
  assert.equal(await inbox.locator('[aria-hidden="true"]').filter({hasText: /^\d+$/}).innerText(), String(pending));
  assert.ok(pending > 0);

  // Facts: one row each, in the panel, with "Not recorded" where the recording does not say.
  assert.deepEqual(await page.locator('#approvalFacts dt').allInnerTexts(), ['User', 'Device', 'Approver', 'Project', 'Mission', 'Requesting familiar']);
  for (const value of await page.locator('#approvalFacts dd').allInnerTexts()) assert.ok(value.trim());
  assert.ok(await page.locator('#approvalFacts').evaluate(node => node.scrollWidth <= node.clientWidth + 1));

  // Allow once decides, closes and moves on to what is next.
  await allow.click();
  await dialog.waitFor({state: 'hidden'});
  const next = pending > 1 ? 'approvalPriority' : 'needBtn';
  assert.equal(await page.evaluate(() => document.activeElement.id), next);
  if (pending > 1) {
    await page.locator('#approvalPriority').click();
    await dialog.waitFor();
    assert.equal(await inboxCount(page), pending - 1);
    assert.notEqual(await page.locator('#approvalHeading').innerText(), stripTitle);
  }
}));

test('Tab walks every control of the approval dialog once and wraps, and the page\'s shortcuts stay off', () => withPage(1440, 900, '#/coven', async page => {
  const dialog = page.locator('#approvalDialog');
  await page.locator('#approvalPriority').click();
  await dialog.waitFor();
  const here = () => page.evaluate(() => { const el = document.activeElement; return {inside: !!el.closest('#approvalDialog'), label: el.id || el.getAttribute('aria-label') || el.textContent.trim().replace(/\s+/g, ' ')}; });
  const seen = [];
  for (let presses = 0; presses < 30; presses++) {
    await page.keyboard.press('Tab');
    const at = await here();
    assert.ok(at.inside, 'focus stays in the dialog (' + at.label + ')');
    if (seen.includes(at.label)) { assert.equal(at.label, seen[0], 'the walk wraps to its first control'); break; }
    seen.push(at.label);
  }
  assert.equal(seen[0], 'approvalClose');
  assert.equal(seen.at(-1), 'Allow once');
  assert.equal(seen.at(-2), 'Hold');
  assert.equal(seen.at(-3), 'approvalInbox');
  const subjects = await page.locator('#approvalFacts .approval-subject').allInnerTexts();
  assert.equal(subjects.length, 2);
  for (const expected of [...subjects, 'approvalInbox']) assert.equal(seen.filter(label => label === expected).length, 1, expected + ' is one stop');
  assert.equal(seen.filter(label => /^Request evidence/.test(label)).length, 1);
  assert.equal(seen.filter(label => /^Other response/.test(label)).length, 1);
  await page.keyboard.press('Shift+Tab');
  assert.equal((await here()).label, 'Allow once', 'Shift+Tab wraps backwards');
  await page.keyboard.press('Shift+Tab');
  assert.equal((await here()).label, 'Hold');

  const before = await behind(page);
  await page.keyboard.press('ControlOrMeta+b');
  assert.deepEqual(await behind(page), before, 'the Project rail\'s shortcut is off while the dialog is open');
  assert.ok(await dialog.isVisible());
}));

test('hover cards describe the mission and the familiar, and one Escape still closes the dialog', () => withPage(1440, 900, '#/coven', async page => {
  const dialog = page.locator('#approvalDialog'), card = page.locator('#compassPortals [data-slot="hover-card-content"]');
  await page.locator('#approvalPriority').click();
  await dialog.waitFor();
  const [mission, familiar] = await page.locator('#approvalFacts .approval-subject').all();
  const missionName = await mission.innerText(), familiarName = await familiar.innerText();

  await mission.hover();
  await card.waitFor();
  assert.ok((await card.innerText()).includes(missionName));
  assert.deepEqual(await card.locator('dt').allInnerTexts(), ['AGENTS', 'REQUESTS']);
  for (const value of await card.locator('dd').allInnerTexts()) assert.match(value, /^\d+$/);
  const c = await box(card), m = await box(mission);
  assert.ok(c.y + c.height <= m.y && c.x >= 0 && c.x + c.width <= 1440, 'the card opens above its link');
  await shot(page, '1440x900-approval-mission-card');

  await familiar.hover();
  await card.filter({hasText: familiarName}).waitFor();
  assert.equal(await card.count(), 1, 'one card at a time');
  assert.equal(await card.locator('svg').count(), 1, 'the familiar\'s seal');

  // The card is the top layer; Escape still dismisses the dialog in one press.
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await card.count(), 0);
  assert.ok(await isFocused(page.locator('#approvalPriority')));

  // Keyboard focus shows the card as well, and the link still leaves for its mission.
  await page.mouse.move(6, 6);
  await page.locator('#approvalPriority').press('Enter');
  await dialog.waitFor();
  await page.locator('#approvalFacts .approval-subject').first().focus();
  await card.waitFor();
  await page.keyboard.press('Enter');
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await card.count(), 0);
  await page.waitForFunction(() => location.hash.startsWith('#/project/'));
}));

test('a recorded request shows its decision closed', () => withPage(1440, 900, '?display=table#/project/psyche-build', async page => {
  const records = [
    {t: 1000, type: 'mission.opened', mission: 'proof', name: 'Review evidence'},
    {t: 2000, type: 'gate.requested', mission: 'proof', ask: 'older', title: 'Check evidence', user: 'Val', device: 'Lab tablet'},
  ];
  await page.locator('#traceFile').setInputFiles({name: 'approval.jsonl', mimeType: 'text/plain', buffer: Buffer.from(records.map(record => JSON.stringify(record)).join('\n'))});
  await page.locator('#approvalPriorityTitle').filter({hasText: 'Check evidence'}).waitFor();
  await page.locator('#approvalPriority').click();
  const dialog = page.locator('#approvalDialog');
  await dialog.waitFor();
  assert.ok(await dialog.getByRole('button', {name: 'Hold', exact: true}).isDisabled());
  assert.ok(await dialog.getByRole('button', {name: 'Allow once', exact: true}).isDisabled());
  const footer = dialog.locator('[data-slot="dialog-footer"]');
  assert.match(await footer.innerText(), /Recorded\. Decisions are closed\./);
  const at = await box(dialog), f = await box(footer);
  assert.ok(f.x >= at.x && f.x + f.width <= at.x + at.width + 0.5 && await footer.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'the note fits the footer');
  await shot(page, '1440x900-approval-recorded');
}));

test('the review queue keeps its parts: scope, heading, filter, status and list', () => withPage(1440, 900, '#/coven', async page => {
  const queue = page.locator('#reviewQueue');
  await page.locator('#approvalPriority').click();
  await page.locator('#approvalInbox').click();
  await queue.waitFor();
  assert.equal(await page.locator('#approvalDialog').count(), 0, 'the approval dialog made way');
  assert.equal(await page.locator('#reviewQueue[open]').count(), 1);
  const filter = page.getByRole('searchbox', {name: 'Filter requests'});
  assert.equal(await filter.getAttribute('id'), 'queueFilter');
  assert.ok(await isFocused(filter) || await queue.evaluate(node => node.contains(document.activeElement)), 'focus is in the queue');
  assert.match(await page.locator('#queueScope').innerText(), /\S/);
  assert.match(await page.locator('#queueHeading').innerText(), /\S/);
  const rows = page.locator('#queueList .queue-row'), all = await rows.count();
  assert.ok(all > 1);
  assert.match(await page.locator('#queueStatus').innerText(), new RegExp('\\b' + all + '\\b'));

  // Parts from top to bottom, all inside the dialog's edges.
  const at = await box(queue), parts = [];
  for (const id of ['queueHeading', 'queueTools', 'queueStatus', 'queueList']) parts.push(await box(page.locator('#' + id)));
  for (let n = 1; n < parts.length; n++) assert.ok(parts[n - 1].y + parts[n - 1].height <= parts[n].y + 0.5);
  for (const part of parts) assert.ok(part.x >= at.x && part.x + part.width <= at.x + at.width + 0.5);
  const group = await box(queue.locator('[data-slot="input-group"]'));
  assert.ok(group.height >= 36 && Math.abs(group.x - at.x - 24) <= 1 && Math.abs(at.x + at.width - group.x - group.width - 24) <= 1, 'the filter spans the dialog between its gutters');

  // The filter narrows the list and says so; clearing it restores the list.
  const first = (await rows.first().innerText()).split('\n')[0].trim();
  await filter.fill(first);
  await page.waitForFunction(count => document.querySelectorAll('#queueList .queue-row').length < count, all);
  assert.ok(await rows.count() >= 1);
  assert.ok(await isFocused(filter), 'typing keeps focus in the filter');
  await filter.fill('');
  await page.waitForFunction(count => document.querySelectorAll('#queueList .queue-row').length === count, all);
  await shot(page, '1440x900-queue-list');

  // A request opens in place; Escape steps back to the list, then closes.
  await rows.first().click();
  await page.locator('#queueDetail').waitFor();
  assert.ok(await isFocused(page.locator('#queueHeading')));
  await page.keyboard.press('Escape');
  await page.locator('#queueList').waitFor();
  assert.ok(await queue.isVisible(), 'Escape in a request returns to the list');
  await page.keyboard.press('Escape');
  await queue.waitFor({state: 'hidden'});
  assert.ok(await isFocused(page.locator('#approvalPriority')));
}));

test('opened from a Project on the map, the queue\'s close control reads "Back to map"', () => withPage(1440, 900, '#/coven', async page => {
  const project = 'psyche-build', queue = page.locator('#reviewQueue');
  await page.locator('.ghostfort[data-project="' + project + '"] .gsub').filter({hasText: /pending request/}).waitFor();
  await page.locator('.atlas-decision[data-project="' + project + '"] .project-request-hit').click();
  await queue.waitFor();
  const back = queue.getByRole('button', {name: 'Back to map', exact: true});
  assert.equal(await back.getAttribute('id'), 'queueClose');
  assert.equal(await back.innerText(), 'Back to map');
  assert.ok(await page.locator('#queueSource').isVisible(), 'the source badge shows where the requests come from');
  const b = await box(back), badge = await box(page.locator('#queueSource')), at = await box(queue);
  assert.ok(badge.x + badge.width <= b.x, 'the badge clears the close control');
  assert.ok(at.x + at.width - (b.x + b.width) <= 20 && b.y - at.y <= 24);
  await shot(page, '1440x900-queue-from-map');
  await back.click();
  await queue.waitFor({state: 'hidden'});
  assert.ok(await page.locator('.ghostfort[data-project="' + project + '"]').evaluate(node => node === document.activeElement), 'focus returns to the Project');
}));

// Review round (2026-12-09).
test('a pull on the queue\'s handle with a request open steps back to the list, and the drawer settles', () => withPage(390, 844, '#/coven', async page => {
  await page.locator('#approvalPriority').tap();
  await page.locator('#approvalInbox').tap();
  await page.locator('#queueList [data-key]').first().tap();
  const dialog = page.locator('#reviewQueue');
  await page.locator('#queueDetail').waitFor();
  const grip = await box(dialog.locator('[data-slot="drawer-handle"]')), x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, {steps: 4});
  await page.mouse.move(x, y + 160, {steps: 6});
  await page.mouse.up();
  // Closing with a request open is a step back to the list: the queue stays, so it must not stay where the pull left it.
  await page.locator('#queueList').waitFor();
  await page.waitForFunction(() => getComputedStyle(document.getElementById('reviewQueue')).translate === 'none');
  assert.ok(await dialog.isVisible());
  const at = await box(dialog);
  assert.ok(Math.abs(at.y + at.height - 844) <= 1, 'the drawer is back on the bottom edge: ' + JSON.stringify(at));
}));

test('the queue\'s filter shows keyboard focus on its field', () => withPage(1440, 900, '#/coven', async page => {
  await page.locator('#approvalPriority').click();
  await page.locator('#approvalInbox').click();
  const input = page.locator('#reviewQueue [data-slot="input-group-control"]'), group = page.locator('#reviewQueue [data-slot="input-group"]');
  await input.waitFor();
  const read = () => group.evaluate(node => { const s = getComputedStyle(node); return [s.outlineStyle, s.outlineWidth, s.outlineOffset]; });
  await page.locator('#queueHeading').focus();
  assert.equal((await read())[0], 'none', 'no ring while the field is not focused');
  await input.focus();
  assert.ok(await input.evaluate(node => node.matches(':focus-visible')));
  assert.deepEqual(await read(), ['solid', '2px', '-2px'], 'the dialog\'s focus outline, on the field\'s edge');
  const [ring, edge] = await group.evaluate(node => { const s = getComputedStyle(node); return [s.outlineColor, s.borderTopColor]; });
  assert.notEqual(ring, edge, 'the ring differs from the resting border');
}));

test('a long fact in the approval dialog wraps instead of ending in an ellipsis', () => withPage(1440, 900, '#/coven', async page => {
  await page.locator('#approvalPriority').click();
  const facts = page.locator('#approvalFacts');
  await facts.waitFor();
  assert.deepEqual(await facts.locator('dd, dd .approval-subject').evaluateAll(all => [...new Set(all.map(node => { const s = getComputedStyle(node); return [s.textOverflow, s.whiteSpace, s.overflowWrap].join(' '); }))]), ['clip normal anywhere']);
  // The sample's values are short. A long one is written in to see that all of it stays readable.
  const fits = await facts.evaluate(node => {
    const value = [...node.querySelectorAll('dd')].find(dd => !dd.querySelector('button'));
    value.textContent = 'A device name that is much longer than its half of the facts grid can hold on one line';
    const dialog = document.getElementById('approvalDialog');
    return [value.scrollWidth <= value.clientWidth, value.getBoundingClientRect().height > 30, dialog.scrollWidth <= dialog.clientWidth];
  });
  assert.deepEqual(fits, [true, true, true], 'nothing is cut off, the value takes a second line, the dialog does not scroll sideways');
}));

// Radix starts listening for a press outside one timer tick after a dialog mounts. With every 0ms timer held back,
// that listener is not there yet, as in the first moments of a slow open: the backdrop must still answer.
for (const [name, d] of Object.entries(DIALOGS)) {
  test('the ' + name + ' answers a backdrop press from its first frame, once', async () => {
    const HELD = 3000;
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    page.setDefaultTimeout(7000);
    try {
      await page.addInitScript(held => {
        const original = window.setTimeout;
        window.setTimeout = (run, delay, ...rest) => original(run, delay ? delay : held, ...rest);
      }, HELD);
      await page.goto(new URL(d.path, base).href);
      const opener = d.opener(page), dialog = page.locator('#' + d.id);
      await opener.waitFor();
      const before = await behind(page);
      await opener.click();
      await dialog.waitFor();
      const shown = Date.now();
      // A drag that starts inside and ends on the backdrop is not a press on the backdrop.
      const from = await box(page.locator('#' + d.heading));
      await page.mouse.move(from.x + 10, from.y + 5);
      await page.mouse.down();
      await page.mouse.move(6, 6, {steps: 5});
      await page.mouse.up();
      assert.ok(await dialog.isVisible(), 'a drag out of the dialog leaves it open');
      await page.mouse.click(6, 6);
      await dialog.waitFor({state: 'hidden'});
      assert.ok(Date.now() - shown < HELD, 'it closed before the held timers could run');
      assert.deepEqual(await behind(page), before, 'the press reached nothing behind the dialog');
      // Once Radix is listening, the same press is still one dismissal: the dialog opens and closes again as before.
      await page.waitForTimeout(HELD);
      await opener.click();
      await dialog.waitFor();
      await page.waitForTimeout(HELD + 200);
      await page.mouse.click(6, 6);
      await dialog.waitFor({state: 'hidden'});
      assert.deepEqual(await behind(page), before);
    } finally { await page.close(); }
  });
}

test('the map keeps its place in the Tab order through a dialog', () => withPage(1440, 900, '#/project/psyche-build', async page => {
  const stop = () => page.evaluate(() => [...document.querySelectorAll('#plan [tabindex="0"]')].map(node => node.id || node.getAttribute('aria-label') || node.getAttribute('class')));
  await page.locator('#plan [tabindex="0"]').first().focus();
  const first = await stop();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(was => { const now = document.querySelector('#plan [tabindex="0"]'); return now && (now.id || now.getAttribute('aria-label') || now.getAttribute('class')) !== was; }, first[0]);
  const moved = await stop();
  assert.equal(moved.length, 1);
  await page.locator('#approvalPriority').click();
  await page.locator('#approvalDialog').waitFor();
  // Long enough for the map to redraw behind the dialog.
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.locator('#approvalDialog').waitFor({state: 'hidden'});
  await page.waitForTimeout(600);
  assert.deepEqual(await stop(), moved, 'the same item is the map\'s Tab stop after the dialog');
}));
