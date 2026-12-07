// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's request review (RequestDialog in ui/src/kit/kit-app.tsx), after shadcn's responsive dialog: a centred
// Dialog from md up and a bottom Drawer on phones. The request and rule come first; details, evidence and another
// response sit behind shadcn Tabs; the requester and the mission show hover cards; Hold or Allow once. It takes focus
// on its title, returns focus to its opener, and closes on Escape, a backdrop click and (the drawer) a drag down.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine] = process.argv.slice(2);
const url = new URL('ui/kit.html', base).href;
const browser = await {chromium, webkit}[engine].launch();
after(() => browser.close());

async function open(viewport) {
  const page = await browser.newPage({viewport, hasTouch: viewport.width < 768, reducedMotion: 'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.locator('header').waitFor();
  return {page, errors};
}
const focusedId = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent?.trim());
async function expectFocus(page, test, message) {
  await page.waitForFunction(test, null, {timeout: 2000}).catch(async () => assert.fail(message + ' (focus: ' + await focusedId(page) + ')'));
}
const onOpener = () => document.activeElement?.textContent?.trim() === 'Review request';

test('desktop request dialog: content, tabs, hover cards, focus and dismissal', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    const opener = page.getByRole('button', {name: 'Review request'});
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', {name: 'Write outside its locations'});
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute('data-slot'), 'dialog-content', 'a centred dialog on desktop');
    await expectFocus(page, () => document.activeElement?.id === 'compass-request-title', 'the dialog focuses its title');
    const text = await dialog.innerText();
    for (const part of ['Awaiting approval', 'Local simulation', 'Cody', 'Review readiness', 'psyche-build', '/native/ios/Config']) {
      assert.ok(text.includes(part), 'the dialog shows ' + part);
    }
    for (const name of ['Hold', 'Allow once']) await dialog.getByRole('button', {name, exact: true}).waitFor();
    await dialog.getByRole('button', {name: 'Open inbox, 3 pending requests', exact: true}).waitFor();
    assert.equal(text.includes('not recorded'), false, 'no kit-preview note in the dialog');

    // Details, evidence and another response are tabs; Details is open, the rest wait their turn.
    const tablist = dialog.getByRole('tablist', {name: 'Request'});
    assert.deepEqual(await tablist.getByRole('tab').allInnerTexts(), ['Details', 'Evidence', 'Response']);
    const tab = name => tablist.getByRole('tab', {name});
    assert.equal(await tab('Details').getAttribute('aria-selected'), 'true', 'Details is the first tab');
    for (const fact of ['Sample reviewer', 'Sample operator', 'Sample workstation']) await dialog.getByRole('definition').filter({hasText: fact}).waitFor();
    assert.equal(text.includes('Requires approval'), false, 'evidence waits behind its tab');
    const panel = await dialog.getByRole('tabpanel').evaluate(node => ({label: node.getAttribute('aria-labelledby') && document.getElementById(node.getAttribute('aria-labelledby'))?.textContent,
      raised: getComputedStyle(node).backgroundColor !== getComputedStyle(node.closest('[role="dialog"]')).backgroundColor}));
    assert.deepEqual(panel, {label: 'Details', raised: true}, 'the panel is labelled by its tab and raised as a card');
    // Arrow keys move between tabs, as shadcn's Tabs do.
    await tab('Details').focus();
    await page.keyboard.press('ArrowRight');
    await tablist.locator('[role="tab"][aria-selected="true"]', {hasText: 'Evidence'}).waitFor({timeout: 2000})
      .catch(() => assert.fail('ArrowRight selects Evidence'));
    for (const fact of ['Write', 'cody-7f2', 'Requires approval', '14:32']) await dialog.getByRole('definition').filter({hasText: fact}).waitFor();
    await tab('Response').click();
    const send = dialog.getByRole('button', {name: 'Send reply'});
    assert.equal(await send.isDisabled(), true, 'an empty reply cannot be sent');
    await dialog.getByRole('textbox', {name: 'Other response'}).fill('Use the staging config instead.');
    assert.equal(await send.isDisabled(), false);

    // Hover cards: the requester and the mission summarise themselves.
    const card = page.locator('[data-slot="hover-card-content"]');
    await dialog.getByRole('button', {name: 'Cody', exact: true}).hover();
    await card.waitFor();
    assert.match(await card.innerText(), /Cody[\s\S]*Familiar · \d+ delegated agents/, 'Cody shows a familiar card');
    await page.mouse.move(1400, 880);
    await card.waitFor({state: 'detached'});
    await dialog.getByRole('button', {name: 'Review readiness', exact: true}).hover();
    await card.waitFor();
    assert.match(await card.innerText(), /Review readiness[\s\S]*Led by \w+[\s\S]*Agents[\s\S]*Requests/i, 'the mission shows a mission card');
    await page.mouse.move(1400, 880);
    await card.waitFor({state: 'detached'});

    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'detached'});
    await expectFocus(page, onOpener, 'Escape returns focus to the opener');

    // Invariant 9: a backdrop click dismisses the modal.
    await opener.click();
    await dialog.waitFor();
    // Radix starts listening for outside clicks one timer tick after the dialog mounts; a person is never faster.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
    await page.mouse.click(20, 450);
    await dialog.waitFor({state: 'detached'});
    await expectFocus(page, onOpener, 'a backdrop click returns focus to the opener');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('the sidebar\'s missions show hover cards', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    await page.locator('#compass-projects [data-sidebar="menu-sub"] a', {hasText: 'Source survey'}).hover();
    const card = page.locator('[data-slot="hover-card-content"]');
    await card.waitFor();
    assert.match(await card.innerText(), /Source survey[\s\S]*Led by \w+/);
    const side = await card.evaluate(node => node.getBoundingClientRect().left - document.getElementById('compass-projects').querySelector('[data-slot="sidebar-inner"]').getBoundingClientRect().right);
    assert.ok(side >= 0, 'the card opens beside the rail, not over it: ' + side + 'px');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}]) {
  test(`phone request drawer fits the screen, keeps its choices in view and drags away at ${viewport.width}×${viewport.height}`, async () => {
    const {page, errors} = await open(viewport);
    try {
      await page.getByRole('button', {name: 'Review request'}).tap();
      const dialog = page.getByRole('dialog', {name: 'Write outside its locations'});
      await dialog.waitFor();
      assert.equal(await dialog.getAttribute('data-slot'), 'drawer-content', 'a bottom drawer on phones');
      // Let the drawer finish sliding in before measuring it.
      await dialog.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
      const fit = await dialog.evaluate(node => {
        const box = node.getBoundingClientRect(), scroll = node.querySelector('[data-request-scroll]');
        const choices = [...node.querySelectorAll('button')].filter(button => /^(Hold|Allow once)$/.test(button.textContent.trim()))
          .map(button => button.getBoundingClientRect());
        return {docked: Math.abs(box.bottom - innerHeight) <= 1 && box.left === 0 && Math.abs(box.right - innerWidth) <= 1, top: box.top,
          wide: document.documentElement.scrollWidth <= innerWidth, choices: choices.length === 2 && choices.every(c => c.bottom <= box.bottom && c.top >= box.top),
          scrolls: scroll.scrollHeight <= scroll.clientHeight || getComputedStyle(scroll).overflowY === 'auto',
          squashed: [...scroll.querySelectorAll(':scope > div > *')].some(child => child.scrollHeight > child.clientHeight + 1)};
      });
      assert.ok(fit.docked, 'the drawer is docked to the bottom edge, full width');
      assert.ok(fit.top >= 47, 'the drawer leaves the header in view: top ' + fit.top);
      assert.ok(fit.wide, 'nothing overflows sideways');
      assert.ok(fit.choices, 'Hold and Allow once stay in view');
      assert.ok(fit.scrolls, 'the content scrolls when it is taller than the drawer');
      assert.equal(fit.squashed, false, 'no section is squashed to fit');

      // A short drag springs back; a long one closes the drawer and hands focus back.
      const handle = await page.locator('[data-slot="drawer-handle"]').boundingBox();
      const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 40, {steps: 8});
      await page.waitForTimeout(100);
      await page.mouse.up();
      await dialog.evaluate(node => new Promise(resolve => setTimeout(resolve, 300)));
      assert.equal(await dialog.evaluate(node => node.style.translate), '', 'a short drag springs back');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 180, {steps: 12});
      await page.mouse.up();
      await dialog.waitFor({state: 'detached'});
      await expectFocus(page, onOpener, 'the drawer hands focus back to its opener');

      await page.getByRole('button', {name: 'Review request'}).tap();
      await dialog.waitFor();
      await dialog.getByRole('button', {name: 'Hold'}).tap();
      await dialog.waitFor({state: 'detached'});
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
}
