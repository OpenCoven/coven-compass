// Copy beside external Playwright. Pass the preview URL, engine and an evidence directory.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [base, engine, out] = process.argv.slice(2);
const browserType = {chromium, webkit}[engine];
if (!base || !browserType || !out) throw Error('Expected preview URL, chromium or webkit, and evidence directory');
await mkdir(out, {recursive: true});
const browser = await browserType.launch();
const longTitle = 'Publish the release readiness evidence for every supported workspace and collect the final review';
const time = Date.parse('2026-11-28T12:00:00Z');
const event = (offset, type, fields) => JSON.stringify({t: new Date(time + offset).toISOString(), type, ...fields});
const records = [
  ...Array.from({length: 20}, (_, i) => event(-20000, 'mission.opened', {mission:'r-' + i, name:'Release readiness checkpoint ' + i})),
  event(-1000, 'mission.opened', {mission:'shared', name:longTitle}),
  event(-900, 'task.opened', {mission:'shared', task:'task-1', name:'Review evidence', familiar:'cody'}),
  event(0, 'gate.requested', {mission:'shared', ask:'q-1', gate:'east', familiar:'cody', title:'Review evidence', agents:[]})
].join('\n');
try {
  for (const [width,height] of [[1440,900],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:width === 390, reducedMotion:'reduce'});
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const loc = selector => page.locator(selector);
    const active = row => row.evaluate(el => el === document.activeElement);
    const activate = el => width === 390 ? el.tap() : el.click();
    const shot = name => page.screenshot({path:join(out, engine + '-' + width + '-' + name + '.png')});
    const search = loc('#atlasProjectSearch'), drawer = loc('#atlasSidebar');
    const row = loc('.atlas-search-mission[data-project="ui"][data-mission="shared"]');
    const scroll = () => drawer.evaluate(el => [el.scrollTop, el.querySelector('.atlas-directory-results').scrollTop]);
    async function returned() {
      await drawer.waitFor();
      await page.waitForFunction(() => document.activeElement.matches('.atlas-search-mission[data-project="ui"][data-mission="shared"]'));
      assert.equal(await search.inputValue(), 'readiness');
    }
    try {
      await page.clock.setFixedTime(new Date(time));
      await page.goto(new URL('#/coven',base).href);
      await loc('.ghostfort .preview-mission').first().waitFor();
      for (const [project,count] of [['psyche-build',3],['brand',0]]) {
        const tile = loc('.ghostfort[data-project="' + project + '"]');
        assert.equal(await tile.locator('.gname').textContent(), project);
        assert.equal(await tile.locator('.gsub').textContent(), count ? '3 pending requests' : 'No requests');
      }
      await loc('#atlasBrowse').click(); await loc('#atlasOpenLayout').click();
      await loc('[data-total="128"]').click(); await drawer.waitFor({state:'hidden'});
      const caption = loc('#overviewProjectCaption');
      await caption.waitFor();
      assert.equal(await loc('.ghostfort').count(), 128);
      const activeProject = await loc('.ghostfort.current-project').getAttribute('data-project');
      const otherProject = activeProject === 'ui' ? 'psyche-build' : 'ui';
      const other = loc('.ghostfort[data-project="' + otherProject + '"]');
      await other.focus();
      assert.equal(await caption.locator('strong').textContent(), otherProject);
      assert.equal(await caption.locator('span').textContent(), otherProject === 'ui' ? 'No requests' : '3 pending requests');
      const stage = await loc('#stage').boundingBox(), label = await caption.boundingBox();
      assert.ok(label.x >= 0 && label.y >= 0 && label.x+label.width <= width+1 && label.y+label.height <= stage.y+1, 'dense caption clears every map tile');
      assert.equal(await loc('.ghostfort .gname:visible').count(), 0, 'dense tiles share one readable Project caption');
      await shot('dense-focus');
      await loc('#atlasBrowse').click(); await loc('#atlasOpenLayout').click();
      await loc('#atlasResetLayout').click(); await drawer.waitFor({state:'hidden'});
      for (const project of ['brand','ui']) {
        await page.goto(new URL('#/project/' + project,base).href);
        await loc('#traceFile').setInputFiles({name:'readiness.jsonl', mimeType:'text/plain', buffer:Buffer.from(records)});
        await loc('.atlas-mission-group[data-m="shared"] .mission-tasks').waitFor();
      }
      await page.goto(new URL('#/coven',base).href);
      await page.waitForFunction(() => document.querySelector('.ghostfort[data-project="ui"] .gsub')?.textContent === '1 pending request');
      await shot('recording-overview');
      const fit = await loc('#plan').getAttribute('viewBox');
      await loc('#stage').press('ArrowRight');
      await page.waitForFunction(previous => document.getElementById('plan').getAttribute('viewBox') !== previous, fit);
      // Reach Projects from the page keyboard sequence, then use arrows through the results.
      for (let n=0; n<80 && !await active(loc('#atlasBrowse')); n++) await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
      assert.ok(await active(loc('#atlasBrowse')));
      await page.keyboard.press('Enter');
      for (let n=0; n<65 && !await active(search); n++) await page.keyboard.press(engine === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      assert.ok(await active(search));
      await page.keyboard.type('readiness');
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('End');
      for (let n=0; n<50 && !await active(row); n++) await page.keyboard.press('ArrowUp');
      assert.ok(await active(row), 'keyboard reaches the identically titled mission in ui');
      assert.equal(await loc('.atlas-search-mission[data-mission="shared"]').count(), 2);
      assert.equal(await row.locator('b').textContent(), longTitle);
      const before = await scroll(), camera = await loc('#plan').getAttribute('viewBox');
      assert.ok(before.some(n => n > 0), 'the return must restore a scrolled list');
      await page.keyboard.press('Enter');
      const title = loc('#missionDetailTitle');
      await title.waitFor(); assert.equal(await title.textContent(), longTitle);
      assert.match(page.url(), /#\/project\/ui\/mission\/shared\?/);
      assert.equal(await loc('#inspect .mission-context').textContent(),'Coven / ui');
      assert.ok(await title.evaluate(el => {
        const r=el.getBoundingClientRect(), frame=el.closest('.mission-path').getBoundingClientRect();
        return r.left >= frame.left-1 && r.right <= frame.right+1 && el.scrollWidth <= el.clientWidth+1 && el.scrollHeight <= el.clientHeight+1;
      }), 'full mission title fits its column');
      await shot('inspector');
      await page.goBack(); await returned(); assert.deepEqual(await scroll(),before);
      await page.waitForFunction(box => document.getElementById('plan').getAttribute('viewBox') === box, camera);
      await page.goForward(); await title.waitFor(); assert.equal(await title.textContent(),longTitle);
      await page.keyboard.press('Escape'); await returned(); assert.deepEqual(await scroll(),before);
      await page.waitForFunction(box => document.getElementById('plan').getAttribute('viewBox') === box, camera);
      await activate(row); await title.waitFor();
      await activate(page.getByRole('button',{name:'Back to search results'})); await returned();
      await shot('returned');
      await activate(row); await title.waitFor();
      // Scrubbing is also possible while the desktop inspector is open. On phone the sheet owns focus.
      await loc('#scrub').evaluate(el => {el.value='0'; el.dispatchEvent(new Event('input',{bubbles:true}));});
      await drawer.waitFor();
      assert.ok(await page.evaluate(() => document.activeElement.matches('#atlasProjectSearch,.atlas-search-mission')));
      assert.match(await loc('#atlasNavigationNotice').innerText(), /no longer|replay position/);
      await page.keyboard.press('Escape');
      // A permalink to a bundled mission can be reloaded in a fresh local simulation.
      await page.goto(new URL('#/project/psyche-build/mission/m-2?view=brief&detail=side',base).href);
      await page.reload(); await title.waitFor();
      assert.equal(await title.textContent(),'Source survey');
      await page.goto(new URL('#/project/psyche-build',base).href);
      await title.waitFor({state:'hidden'});
      // The first mission can show its task action in a caption at portrait fit.
      const tray = loc('.atlas-mission-group[data-m="m-2"] .mission-tasks');
      await tray.waitFor(); await tray.focus();
      assert.ok(await active(tray), 'the visible map task action has keyboard focus');
      await page.keyboard.press('Enter');
      await title.waitFor(); await activate(loc('[data-focus="close-details"]'));
      assert.ok(await active(tray), 'map task inspector returns to its originating map item');
      assert.deepEqual(errors,[]);
      console.log(engine, browser.version(), width+'×'+height, 'passed');
    } finally {await page.close();}
  }
} finally {await browser.close();}
