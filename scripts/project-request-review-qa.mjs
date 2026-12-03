// Run beside Playwright with <preview URL> <chromium|webkit> <evidence directory>.
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [url, engine, out] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
await mkdir(out, {recursive: true});
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const touch = width === 390;
    const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, reducedMotion: 'reduce'});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const el = selector => page.locator(selector);
    const tile = project => el('.ghostfort[data-project="' + project + '"]');
    const project = tile('psyche-build'), count = project.locator('.gsub');
    const rows = el('#queueList .queue-row');
    const activate = control => touch ? control.tap() : control.click();
    const shot = name => page.screenshot({path: join(out, engine + '-' + width + '-' + name + '.png')});
    const view = () => el('#plan').getAttribute('viewBox');
    async function countAction() {
      // Use the painted text bounds. WebKit's automation box omits SVG text anchoring.
      const box = await count.evaluate(n => n.getBoundingClientRect().toJSON());
      assert.ok(box);
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await el('#reviewQueue[open]').waitFor();
    }
    async function closeToMap(key, camera) {
      await el('#reviewQueue').waitFor({state: 'hidden'});
      assert.equal(await el(':focus').getAttribute('data-project'), key);
      assert.match(page.url(), /#\/coven$/);
      assert.equal(await el('#needBtn').getAttribute('aria-pressed'), 'false');
      assert.equal(await view(), camera);
    }
    async function focusProjectFromKeyboard() {
      const mapItem = el('#plan [data-map-item]:focus');
      const nextTab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
      for (let i = 0; i < 100 && !await mapItem.count(); i++) await page.keyboard.press(nextTab);
      assert.equal(await mapItem.count(), 1, 'Tab reaches the map');
      await page.keyboard.press('Home');
      const itemCount = await el('#plan .ghostfort').count();
      for (let i = 0; i <= itemCount && !await project.evaluate(node => node === document.activeElement); i++) {
        await page.keyboard.press('ArrowRight');
      }
      assert.ok(await project.evaluate(node => node === document.activeElement), 'the Project has keyboard focus');
    }
    async function preset(total) {
      await activate(el('#atlasBrowse')); await activate(el('#atlasOpenLayout'));
      if (total === 8) {
        await el('#atlasCustomCount').fill('8'); await activate(page.getByRole('button', {name:'Set total'}));
      } else await activate(el('[data-total="' + total + '"]'));
      await el('#atlasSidebar').waitFor({state:'hidden'});
      await page.waitForFunction(n => document.querySelectorAll('.ghostfort').length === n, total);
    }
    try {
      await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
      await page.goto(new URL('#/coven',url).href);
      await count.filter({hasText:'3 pending requests'}).waitFor();
      await page.waitForTimeout(500);
      await shot('overview');
      const initial = await view();
      await countAction();
      assert.equal(await el('#queueHeading').innerText(),'psyche-build');
      assert.equal(await rows.count(),3);
      await shot('inbox');
      const key = await rows.first().getAttribute('data-key');
      await activate(rows.first());
      await el('#queueAsk').waitFor();
      const title = await el('#queueHeading').innerText();
      await shot('detail');
      assert.equal(await count.textContent(),'3 pending requests');
      await page.keyboard.press('Escape');
      assert.equal(await el(':focus').getAttribute('data-key'),key);
      await page.keyboard.press('Escape');
      await closeToMap('psyche-build', initial);
      await countAction(); await activate(rows.first());
      await activate(el('#queueDetail').getByRole('button',{name:'Inspect opening event'}));
      await activate(el('#historyClose'));
      await rows.first().waitFor();
      assert.equal(await rows.count(),3);
      assert.equal(await el(':focus').getAttribute('data-key'),key);
      await activate(el('#queueClose')); await closeToMap('psyche-build',initial);
      await el('#stage').press('ArrowRight');
      await page.waitForFunction(box => document.querySelector('#plan').getAttribute('viewBox') !== box,initial);
      await page.waitForTimeout(350);
      const camera = await view();
      if (touch) await countAction();
      else {
        await focusProjectFromKeyboard();
        await page.keyboard.press('r');
      }
      await rows.first().waitFor();
      if (touch) await activate(rows.first());
      else {
        await el('#queueFilter').press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
        assert.equal(await el(':focus').getAttribute('data-key'),key);
        await page.keyboard.press('Enter');
      }
      await el('#queueAsk').waitFor();
      const hold = el('#queueAsk').getByRole('button',{name:'Hold',exact:true});
      if (touch) await activate(hold);
      else {
        for (let i=0; i<18 && !await hold.evaluate(n => n === document.activeElement); i++) await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
        assert.ok(await hold.evaluate(n => n === document.activeElement));
        await page.keyboard.press('Enter');
      }
      assert.equal(await rows.count(),2);
      assert.equal(await count.textContent(),'2 pending requests');
      if (touch) await activate(el('#queueClose')); else await page.keyboard.press('Escape');
      await closeToMap('psyche-build', camera);
      await countAction(); await activate(rows.first()); await activate(hold);
      await activate(el('#queueClose'));
      await closeToMap('psyche-build',camera);
      assert.equal(await count.textContent(),'1 pending request');
      await countAction(); await el('#queueAsk').waitFor();
      await activate(hold);
      assert.match(await el('#queueStatus').innerText(), /No pending requests for this Project/);
      await activate(el('#queueClose')); await closeToMap('psyche-build',camera);
      assert.equal(await count.textContent(),'No requests');
      await activate(project.locator('.gfloor'));
      assert.match(page.url(),/#\/project\/psyche-build$/);
      await page.goto(new URL('#/coven',url).href);
      // A reload starts a fresh sample on both engines.
      await page.reload();
      await preset(8);
      await activate(el('#approvalPriority'));
      await activate(el('#approvalInbox'));
      await el('#queueFilter').fill('Write outside');
      const duplicates = await rows.evaluateAll(nodes => nodes.map(n => JSON.parse(n.dataset.key)));
      assert.equal(duplicates.length,2); assert.notEqual(duplicates[0][0],duplicates[1][0]);
      assert.equal(duplicates[0][1],duplicates[1][1]);
      await activate(el('#queueClose')); await preset(128);
      const other = duplicates[1][0], target = tile(other);
      await target.focus(); await el('#overviewProjectCaption').waitFor();
      const caption = el('#overviewProjectCaption button');
      assert.equal(await el('#overviewProjectCaption strong').innerText(),other);
      await shot('dense');
      assert.equal(await el('#plan [data-map-item][tabindex="0"]').count(),1);
      const denseCamera = await view();
      await activate(caption);
      const keys = await rows.evaluateAll(nodes => nodes.map(n => JSON.parse(n.dataset.key)));
      assert.ok(keys.length && keys.every(([id]) => id === other));
      await activate(rows.filter({hasText:'Write outside'}));
      await activate(hold); await activate(el('#queueClose'));
      await closeToMap(other,denseCamera);
      await activate(el('#approvalPriority'));
      await activate(el('#approvalInbox')); await el('#queueFilter').fill('Write outside');
      const remaining = await rows.evaluateAll(nodes => nodes.map(n => n.dataset.key));
      assert.ok(remaining.includes(JSON.stringify(duplicates[0])));
      assert.ok(!remaining.includes(JSON.stringify(duplicates[1])));
      await activate(el('#queueClose'));
      // A recorded single request is read-only and can disappear while it is being reviewed.
      await page.goto(new URL('#/project/psyche-build', url).href);
      const recording = [
        {t:'2020-01-01T00:00:00Z',type:'mission.opened',name:'Recorded survey'},
        {t:'2020-01-01T00:00:05Z',type:'gate.requested',ask:'q',title:'Review recorded sources',familiar:'astra'},
        {t:'2020-01-01T00:05:00Z',type:'gate.resolved',ask:'q',decision:'held'}
      ].map(e=>JSON.stringify({mission:'m-1',...e})).join('\n');
      await el('#traceFile').setInputFiles({name:'review.jsonl',mimeType:'text/plain',buffer:Buffer.from(recording)});
      await el('#traceKind').filter({hasText:'loaded'}).waitFor({state:'attached'});
      await el('#scrub').fill('500');
      await page.goto(new URL('#/coven',url).href);
      await page.waitForFunction(() => document.querySelector('.ghostfort[data-project="psyche-build"] .gsub')?.textContent === '1 pending request');
      // The count can update while the overview tile is still hidden from keyboard navigation.
      await page.waitForFunction(() => window.CovenMapFocus.eligible(document.querySelector('body[data-atlas-scope="coven"] .ghostfort[data-project="psyche-build"]')));
      await focusProjectFromKeyboard();
      await page.keyboard.press('r');
      await el('#queueAsk').waitFor();
      assert.ok(await hold.isDisabled());
      await el('#scrub').evaluate(n => { n.value='1000'; n.dispatchEvent(new Event('input',{bubbles:true})); });
      await page.waitForFunction(() => document.querySelector('#queueStatus').textContent.includes('no longer pending'));
      assert.equal(await el(':focus').getAttribute('id'),'queueFilter');
      assert.match(await el('#queueStatus').innerText(), /No pending requests for this Project/);
      assert.deepEqual(errors,[]);
      await writeFile(join(out,engine+'-'+width+'.json'), JSON.stringify({engine,version:browser.version(),width,height,key,title,activations:2,singleRequestActivations:1,scopedProject:other,duplicateRequest:duplicates[0][1],passed:true},null,2)+'\n');
      console.log(engine, width, height, 'passed');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
