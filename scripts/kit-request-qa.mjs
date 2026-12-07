// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's request review dialog (RequestDialog in ui/src/kit/kit-app.tsx): the request and rule up front,
// details, evidence and another response folded behind disclosures, and Hold or Allow once. It takes focus on
// its title, returns focus to its opener, closes on Escape and on a backdrop click, and fits a phone screen.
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

test('desktop request dialog: content, disclosures, focus and dismissal', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    const opener = page.getByRole('button', {name: 'Review request'});
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', {name: 'Write outside its locations'});
    await dialog.waitFor();
    await expectFocus(page, () => document.activeElement?.id === 'compass-request-title', 'the dialog focuses its title');
    const text = await dialog.innerText();
    for (const part of ['Awaiting approval', 'Local simulation', 'Cody', 'Review readiness', 'psyche-build', '/native/ios/Config']) {
      assert.ok(text.includes(part), 'the dialog shows ' + part);
    }
    for (const name of ['Hold', 'Allow once']) await dialog.getByRole('button', {name, exact: true}).waitFor();
    await dialog.getByRole('button', {name: 'Open inbox, 3 pending requests', exact: true}).waitFor();
    assert.equal(text.includes('not recorded'), false, 'no kit-preview note in the dialog');

    // Progressive disclosure: details, evidence and another response start folded, and each opens on its own.
    const sections = ['Details', 'Request evidence', 'Other response'].map(name => dialog.getByRole('button', {name: new RegExp('^' + name)}));
    for (const section of sections) assert.equal(await section.getAttribute('aria-expanded'), 'false', 'each section starts folded');
    assert.equal(text.includes('Sample operator'), false, 'secondary facts wait behind Details');
    await sections[0].click();
    for (const fact of ['Sample reviewer', 'Sample operator', 'Sample workstation']) await dialog.getByRole('definition').filter({hasText: fact}).waitFor();
    await sections[1].click();
    assert.equal(await sections[1].getAttribute('aria-expanded'), 'true');
    await dialog.getByText('Requires approval').waitFor();
    // The section's card fades its background in; wait for it to settle on the card colour.
    const lifted = await sections[1].evaluate(node => new Promise(resolve => {
      const card = node.closest('[data-slot="collapsible"]'), started = performance.now();
      (function check() {
        const background = getComputedStyle(card).backgroundColor, closed = getComputedStyle(card.parentElement.lastElementChild).backgroundColor; // Other response, still folded
        const settled = !card.getAnimations().length;
        if (settled || performance.now() - started > 2000) resolve({background, closed});
        else requestAnimationFrame(check);
      })();
    }));
    assert.notEqual(lifted.background, lifted.closed, 'an open section lifts into its own card');

    await sections[2].click();
    const send = dialog.getByRole('button', {name: 'Send reply'});
    assert.equal(await send.isDisabled(), true, 'an empty reply cannot be sent');
    await dialog.getByRole('textbox', {name: 'Other response'}).fill('Use the staging config instead.');
    assert.equal(await send.isDisabled(), false);

    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'detached'});
    await expectFocus(page, () => document.activeElement?.textContent?.trim() === 'Review request', 'Escape returns focus to the opener');

    // Invariant 9: a backdrop click dismisses the modal.
    await opener.click();
    await dialog.waitFor();
    // Radix starts listening for outside clicks one timer tick after the dialog mounts; a person is never faster.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
    await page.mouse.click(20, 450);
    await dialog.waitFor({state: 'detached'});
    await expectFocus(page, () => document.activeElement?.textContent?.trim() === 'Review request', 'a backdrop click returns focus to the opener');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}]) {
  test(`phone request dialog fits the screen and keeps its choices in view at ${viewport.width}×${viewport.height}`, async () => {
    const {page, errors} = await open(viewport);
    try {
      await page.getByRole('button', {name: 'Review request'}).tap();
      const dialog = page.getByRole('dialog', {name: 'Write outside its locations'});
      await dialog.waitFor();
      const fit = await dialog.evaluate(node => {
        const box = node.getBoundingClientRect(), scroll = node.querySelector('[data-request-scroll]');
        const choices = [...node.querySelectorAll('button')].filter(button => /^(Hold|Allow once)$/.test(button.textContent.trim()))
          .map(button => button.getBoundingClientRect());
        return {inside: box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth,
          wide: document.documentElement.scrollWidth <= innerWidth, choices: choices.length === 2 && choices.every(c => c.bottom <= box.bottom && c.top >= box.top),
          scrolls: scroll.scrollHeight <= scroll.clientHeight || getComputedStyle(scroll).overflowY === 'auto',
          squashed: [...scroll.querySelectorAll(':scope > div > *')].some(child => child.scrollHeight > child.clientHeight + 1)};
      });
      assert.ok(fit.inside, 'the dialog sits inside the viewport');
      assert.ok(fit.wide, 'nothing overflows sideways');
      assert.ok(fit.choices, 'Hold and Allow once stay in view');
      assert.ok(fit.scrolls, 'the content scrolls when it is taller than the dialog');
      assert.equal(fit.squashed, false, 'no section is squashed to fit');
      await dialog.getByRole('button', {name: 'Hold'}).tap();
      await dialog.waitFor({state: 'detached'});
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
}
