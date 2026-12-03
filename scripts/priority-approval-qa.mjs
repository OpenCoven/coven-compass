// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
after(() => browser.close());
for (const [width, height] of [[1440,900],[390,844],[844,390],[320,640]]) {
  test(`priority approval preserves request, keyboard focus and source at ${width}×${height}`, async () => {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:width < 1000, reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const el = selector => page.locator(selector);
    const priority = el('#approvalPriority'), modal = el('#approvalDialog');
    try {
      await page.goto(new URL('?display=table#/coven', base).href);
      await priority.waitFor();
      assert.equal(await el('#needBtn').isVisible(), false);
      assert.equal(await el('#approvalPriorityStatus').innerText(), 'Awaiting approval · Sample reviewer');
      assert.equal(await el('#approvalPriorityUser').innerText(), 'User: Sample operator');
      assert.ok(await priority.locator('.approval-lock').isVisible());
      const title = await el('#approvalPriorityTitle').innerText();
      await priority.focus(); await priority.press('Enter');
      await modal.waitFor();
      assert.equal(await el(':focus').getAttribute('id'), 'approvalHeading');
      assert.equal(await el('#approvalHeading').innerText(), title);
      const metadata = el('#approvalFacts');
      const labels = await metadata.locator('dt').allInnerTexts();
      for (const label of ['User','Device','Approver','Mission','Requesting familiar']) {
        assert.equal(labels.filter(value => value === label).length, 1, 'one fact for '+label);
      }
      const decisionLabels = await el('#approvalDecision .cf-r i').allInnerTexts();
      assert.ok(!decisionLabels.includes('From') && !decisionLabels.includes('Mission'));
      const context = el('#approvalDecision details').filter({has:page.locator('.cf-r')});
      const contextToggle = context.locator('summary');
      assert.ok(await contextToggle.locator('.disclosure-preview').innerText(),'collapsed details preview is visible');
      assert.equal(await context.evaluate(n=>n.open),false);
      await contextToggle.focus(); await contextToggle.press('Space');
      assert.ok(await context.evaluate(n=>n.open));
      assert.ok(await contextToggle.evaluate(n=>n===document.activeElement));
      await contextToggle.press('Enter');
      assert.equal(await context.evaluate(n=>n.open),false);
      const other = modal.getByRole('button',{name:/^Other response(?:$|\s)/});
      const reply = modal.locator('.request-other textarea');
      assert.equal(await other.evaluate(n=>n.tagName),'BUTTON');
      assert.equal(await other.getAttribute('aria-expanded'),'false');
      assert.equal(await other.evaluate(n=>{
        const panel = document.getElementById(n.getAttribute('aria-controls'));
        return Boolean(panel?.contains(n.closest('.request-other').querySelector('textarea')));
      }),true,'Other response controls its own reply editor');
      assert.match(await modal.locator('.request-other').innerText(),/Reply without deciding/i);
      assert.ok(await reply.isHidden());
      await other.focus(); await other.press('Space');
      assert.equal(await other.getAttribute('aria-expanded'),'true');
      await reply.fill('Review this source before proceeding.');
      await other.focus(); await other.press('Enter');
      assert.equal(await other.getAttribute('aria-expanded'),'false');
      assert.ok(await other.evaluate(n=>n===document.activeElement));
      assert.ok(await reply.isHidden());
      assert.match(await modal.locator('.request-other').innerText(),/Continue your draft/i);
      await other.press('Space');
      assert.equal(await reply.inputValue(),'Review this source before proceeding.');
      assert.ok(await modal.getByRole('button',{name:'Hold',exact:true}).isEnabled());
      assert.ok(await modal.getByRole('button',{name:'Allow once',exact:true}).isEnabled());
      assert.ok(await modal.evaluate(d=>{
        const r=d.getBoundingClientRect();
        return r.x>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 && d.scrollWidth<=d.clientWidth+1;
      }),'expanded reply stays within the viewport');
      if (shots) await page.screenshot({path:join(shots,width+'-other-response.png')});
      await other.press('Enter');
      for (const key of ['Tab', 'Shift+Tab', 'Tab', 'Tab']) {
        await page.keyboard.press(key);
        assert.ok(await modal.evaluate(d => d.contains(document.activeElement)));
      }
      await page.keyboard.press('Escape');
      assert.equal(await el(':focus').getAttribute('id'), 'approvalPriority');
      if (width < 1000) await priority.tap(); else await priority.click();
      await el('#approvalInbox').click(); await el('#reviewQueue').waitFor();
      const original = await el('.queue-row').count();
      assert.ok(original > 0);
      await el('#queueClose').click();
      assert.equal(await el(':focus').getAttribute('id'), 'approvalPriority');
      await priority.press('Enter');
      await modal.getByRole('button',{name:'Hold',exact:true}).click();
      await modal.waitFor({state:'hidden'});
      const remaining = original - 1;
      const returned = remaining ? 'approvalPriority' : 'needBtn';
      assert.equal(await el(':focus').getAttribute('id'), returned);
      if (remaining) { await priority.press('Enter'); await el('#approvalInbox').click(); }
      else await el('#needBtn').click();
      assert.equal(await el('.queue-row').count(), remaining);
      await el('#queueClose').click();
      await page.goto(new URL('?display=table#/project/psyche-build',base).href);
      const records = [
        {t:1000,type:'mission.opened',mission:'proof',name:'Review evidence'},
        {t:2000,type:'gate.requested',mission:'proof',ask:'older',title:'Check evidence',user:'Val',device:'Lab tablet'},
        {t:6000,type:'gate.requested',mission:'proof',ask:'later',title:'Second request'},
      ];
      const upload = records => ({name:'approval.jsonl',mimeType:'text/plain',buffer:Buffer.from(records.map(e => JSON.stringify(e)).join('\n'))});
      await el('#traceFile').setInputFiles(upload(records));
      await el('#approvalPriorityTitle').filter({hasText:'Check evidence'}).waitFor();
      await priority.click();
      assert.deepEqual((await el('#approvalFacts dd').allInnerTexts()).slice(0,2),['Val','Lab tablet']);
      assert.match(await el('#approvalSource').innerText(), /Imported recording/);
      assert.equal((await el('#approvalFacts dd').allInnerTexts())[2], 'Not recorded', 'the recorded user is not automatically the approver');
      assert.ok(await modal.getByRole('button',{name:'Allow once',exact:true}).isDisabled());
      await el('#approvalClose').click(); assert.equal(await el(':focus').getAttribute('id'),'approvalPriority');
      const resolved = {t:7000,type:'gate.resolved',ask:'older',decision:'held'};
      await el('#traceFile').setInputFiles(upload([...records, resolved]));
      await el('#approvalPriorityTitle').filter({hasText:'Second request'}).waitFor();
      assert.equal(await el('#approvalPriorityUser').innerText(),'User: Not recorded');
      assert.equal(await el('#approvalPriorityDevice').innerText(),'Device: Not recorded');
      await el('#traceFile').setInputFiles(upload([...records,
        {t:7000,type:'gate.resolved',ask:'older',decision:'held'},
        {t:8000,type:'gate.resolved',ask:'later',decision:'held'}]));
      await priority.waitFor({state:'hidden'});
      assert.ok(await el('#needBtn').isVisible());
      assert.match(await el('#needBtn').getAttribute('aria-label'),/^Inbox, 0 pending requests$/);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });
}
