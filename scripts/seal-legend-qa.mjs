import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine] = process.argv.slice(2);
const browser = await {chromium, webkit}[engine].launch();
after(() => browser.close());

for (const viewport of [
  {width: 1440, height: 900},
  {width: 390, height: 844},
  {width: 320, height: 568},
  {width: 740, height: 360},
]) {
  test(`read both symbols at ${viewport.width}×${viewport.height}`, async () => {
    const touch = viewport.width < 800;
    const open = control => touch ? control.tap() : control.press('Enter');
    const page = await browser.newPage({viewport, hasTouch: touch, reducedMotion: 'reduce'});
    try {
      await page.goto(new URL('?display=map#/project/psyche-build', base).href);
      const trigger = page.locator('#atlasLab');
      const originalUrl = page.url();
      await open(trigger);
      const dialog = page.getByRole('dialog', {name: 'Seal lab'});
      const mission = dialog.getByRole('tab', {name: 'Mission seal'});
      const badge = dialog.getByRole('tab', {name: 'Familiar badge'});
      const details = name => dialog.locator('summary').filter({hasText: name});
      const control = name => dialog.getByRole('button', {name, exact: typeof name === 'string'});
      const selectPart = async name => {
        await open(control(name));
        assert.equal(await control(name).getAttribute('aria-pressed'), 'true');
        const preview = dialog.getByRole('img').filter({visible: true});
        const box = await preview.boundingBox();
        const bounds = await dialog.boundingBox();
        assert.ok(box.y >= bounds.y && box.y + box.height <= bounds.y + bounds.height, 'active preview stays in the dialog');
        assert.ok(await preview.evaluate(node => {
          const box = node.getBoundingClientRect();
          return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }), 'active preview is unobscured during inspection');
      };
      const readScenario = async name => {
        const scenario = details('Scenario');
        await open(scenario);
        await open(control(name));
        assert.equal(await scenario.evaluate(node => node === document.activeElement), true);
      };
      const state = () => dialog.locator('.csl-status').textContent();
      const transition = () => dialog.locator('.csl-transition').textContent();
      const reading = () => dialog.locator('.csl-legend-reading').textContent();

      assert.equal(await mission.evaluate(node => node === document.activeElement), true);
      assert.equal(await dialog.locator('details[open]').count(), 0);
      await open(details('Read the symbol'));
      await selectPart(/^Slice/);
      assert.match(await reading(), /Astra · 7 of 27/);
      const shares = dialog.locator('.se-share');
      assert.equal(await dialog.locator('.se-share.csl-dim').count(), 3);
      await open(control('Charm'));
      assert.match(await reading(), /Charm · 4 of 27/);
      assert.match(await dialog.locator('.csl-member-summary').textContent(), /Charm · 15% share · 25% target progress/);
      assert.doesNotMatch(await shares.last().getAttribute('class'), /csl-dim/);
      await selectPart(/^Bright arc/);
      assert.match(await reading(), /Charm · 25%/);
      await selectPart(/^Outline/);
      assert.doesNotMatch(await dialog.locator('.se-status').getAttribute('class'), /csl-dim/);
      await selectPart(/^Coral arc/);
      assert.match(await reading(), /Warning starts at 85%/);
      assert.ok(await dialog.locator('.csl-guide').isVisible());
      await open(details('Adjust preview'));
      const limit = dialog.getByLabel('Token limit used', {exact: true});
      await limit.fill('84');
      await limit.press('ArrowRight');
      assert.equal(await state(), 'Stalled');
      assert.match(await transition(), /84% to 85%/);
      assert.match(await dialog.locator('.csl-scene .seal').getAttribute('class'), /warn/);
      assert.equal(await dialog.locator('.csl-guide').isVisible(), false);
      await limit.press('ArrowLeft');
      assert.equal(await state(), 'Active');
      assert.match(await transition(), /85% to 84%/);
      assert.ok(await dialog.locator('.csl-guide').isVisible());

      if (touch) await open(badge);
      else await mission.press('ArrowRight');
      assert.equal(await badge.getAttribute('aria-selected'), 'true');
      assert.equal(await dialog.locator('details[open]').count(), 0);
      const face = dialog.locator('.csl-face');
      await open(control('Charm'));
      const hue = await face.evaluate(node => node.style.getPropertyValue('--hue'));
      const rim = face.locator('.fam-state');
      await readScenario('Idle');
      assert.equal(await state(), 'Idle');
      await open(details('Read the symbol'));
      await selectPart(/^Outer rim/);
      assert.equal(await rim.getAttribute('data-state'), 'Idle');
      assert.doesNotMatch(await rim.getAttribute('class'), /csl-dim/);
      assert.match(await face.locator('.fam-progress').getAttribute('class'), /csl-dim/);
      await open(details('Adjust preview'));
      await open(control('More working agents'));
      assert.equal(await state(), 'Working');
      assert.match(await transition(), /from 0 to 1 working agents/);
      await open(control('Fewer working agents'));
      assert.equal(await state(), 'Idle');
      await open(control('More working agents'));
      await dialog.locator('#cslProgress').fill('67');
      await selectPart(/^Inner arc/);
      assert.match(await reading(), /Charm · 67%/);
      await open(mission);
      assert.match(await dialog.locator('.csl-metrics').textContent(), /84%/);
      await open(badge);
      assert.match(await dialog.locator('.csl-metrics').textContent(), /67%/);
      await open(details('Adjust preview'));
      await open(control('Reset example'));
      assert.equal(await state(), 'Idle');
      assert.match(await dialog.locator('.csl-metrics').textContent(), /25%/);

      for (const scenario of ['Needs you', 'Blocked', 'Unassigned', 'Working']) {
        await readScenario(scenario);
        assert.equal(await rim.getAttribute('data-state'), scenario);
        assert.equal(await face.evaluate(node => node.style.getPropertyValue('--hue')), hue);
        if (scenario === 'Needs you' || scenario === 'Blocked') {
          if (!await details('Read the symbol').evaluate(node => node.parentElement.open)) await open(details('Read the symbol'));
          await selectPart(/^Attention marks/);
          assert.match(await reading(), /Paired pale marks.*Coral dashes/);
          assert.match(await dialog.locator('.csl-explanation').textContent(), /request|stopped/);
          await open(control(/^Attention marks/));
        }
      }
      await open(mission);
      for (const scenario of ['Planned', 'Needs you', 'Stalled', 'Sealed', 'Broken', 'Active']) {
        await readScenario(scenario);
        assert.equal(await state(), scenario);
        if (scenario === 'Planned') {
          await open(details('Read the symbol'));
          await selectPart(/^Bright arc/);
          assert.match(await reading(), /0% target progress/);
          assert.ok(await dialog.locator('.csl-guide').isVisible());
        }
      }
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'no dialog horizontal overflow');
      assert.ok(await dialog.locator('.csl-inspect').evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'no inspector horizontal overflow');
      if (touch) await open(control('Close Seal lab'));
      else await page.keyboard.press('Escape');
      await dialog.waitFor({state: 'hidden'});
      await page.waitForFunction(() => document.activeElement?.id === 'atlasLab');
      assert.equal(page.url(), originalUrl);
    } finally {
      await page.close();
    }
  });
}
