// Run beside the external Playwright install: node mission-journey-qa.mjs URL chromium|webkit [width]
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';
import {join} from 'node:path';

const [url, engine, onlyWidth] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
try {
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
    if (onlyWidth && width !== Number(onlyWidth)) continue;
    const mobile = width < 1000;
    const page = await browser.newPage({viewport: {width, height}, hasTouch: mobile, reducedMotion: 'reduce'});
    page.setDefaultTimeout(6500);
    const loc = s => page.locator(s);
    const btn = name => page.getByRole('button', {name, exact: true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    async function reach(target, reverse = false) {
      for (let i = 0; i < 180; i++) {
        if (await target.evaluateAll(nodes => nodes.includes(document.activeElement))) return;
        await page.keyboard.press([engine === 'webkit' && 'Alt', reverse && 'Shift', 'Tab'].filter(Boolean).join('+'));
      }
      throw Error('Keyboard could not reach ' + target);
    }
    async function activate(target) {
      await target.waitFor();
      if (mobile) return target.tap();
      await reach(target);
      await page.keyboard.press('Enter');
    }
    try {
      await page.goto(new URL('#/coven', url).href);
      await activate(loc(mobile ? '#atlasMobileMissions' : '#atlasMissions'));
      const project = loc('#atlasMissionProject');
      if (await project.evaluate(el => getComputedStyle(el).appearance === 'base-select')) {
        const state = loc('#atlasMissionState');
        // A select's picker opens with Space or the arrow keys, as a native select does; Enter does not open it.
        const openPicker = async () => { if (mobile) return state.tap(); await reach(state); await page.keyboard.press('Space'); };
        await openPicker();
        await page.waitForFunction(() => document.querySelector('#atlasMissionState').matches(':open'));
        await page.keyboard.press('Escape');
        assert.ok(await loc('#atlasMissionBrowser').isVisible(), 'Escape closes just the state picker');
        assert.equal(await state.inputValue(), '');
        await openPicker();
        const activeOption = state.locator('option[value="active"]');
        if (mobile) await activeOption.tap();
        else { await page.keyboard.press('a'); await page.keyboard.press('Enter'); }
        assert.equal(await state.inputValue(), 'active');
        await activate(loc('#atlasMissionReset'));
      }
      if (mobile) await project.selectOption('psyche-build');
      else {
        await reach(project);
        await page.keyboard.press('p');
        await reach(loc('#atlasMissionCreate'), true);
      }
      assert.equal(await project.inputValue(), 'psyche-build');
      const existing = await loc('.atlas-mission-row:visible').count();
      assert.ok(existing >= 4);
      const staffing = await loc('.atlas-mission-row:visible .atlas-mission-stats').allTextContents();
      const assigned = staffing.reduce((total, text) => total + Number.parseInt(text, 10), 0);
      assert.ok(assigned >= 70, 'a staffed, crowded Project');
      await activate(loc('#atlasMissionCreate'));
      const name = 'Check the release evidence';
      await loc('#nmName:focus').waitFor();
      await page.keyboard.type(name);
      const lead = loc('#nmLeads [data-k="cody"]');
      if (mobile) await activate(lead);
      else {
        await reach(loc('#nmLeads [aria-checked="true"]'));
        for (let i = 0; i < 4 && await lead.getAttribute('aria-checked') !== 'true'; i++) await page.keyboard.press('ArrowRight');
      }
      assert.equal(await lead.getAttribute('aria-checked'), 'true');
      await activate(loc('#nmCustomize'));
      // The editor is a shadcn Dialog, which `:modal` does not match. The same claim, stated for it: a dialog that
      // holds focus while the map behind it is hidden from assistive technology and out of the pointer's reach.
      const editor = loc('#missionEditor[role="dialog"]');
      await editor.waitFor();
      assert.ok(await editor.evaluate(d => d.contains(document.activeElement) && !!document.getElementById('plan').closest('[aria-hidden="true"]') && document.body.style.pointerEvents === 'none'), 'the expanded editor is modal');
      const bounds = await editor.boundingBox(), submit = await loc('#raise').boundingBox();
      assert.ok(bounds.width >= Math.min(1250, width * .95), 'expanded editor uses the viewport width');
      assert.ok(bounds.height >= Math.min(920, height * .94), 'expanded editor uses the viewport height');
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height + 1);
      assert.ok(submit.y >= bounds.y && submit.y + submit.height <= bounds.y + bounds.height);
      await page.keyboard.press('Escape');
      await loc('#nmCustomize:focus').waitFor();
      assert.ok(await editor.count() === 0);
      assert.equal(await loc('#nmName').inputValue(), name);
      assert.equal(await lead.getAttribute('aria-checked'), 'true');
      await activate(loc('#nmCustomize'));
      await activate(loc('#nmBrief [data-k="tpl"] > summary'));
      await activate(btn('Feature build'));
      await activate(loc('#nmBrief summary').filter({hasText:'Minimum targets'}));
      const target = loc('.stp').filter({has: loc('[data-id="fl-tests+"]')});
      assert.match(await target.innerText(), /Minimum 10 for codebase/);
      const sourcesUp = loc('[data-id="fl-sources+"]'), sourcesDown = loc('[data-id="fl-sources-"]');
      await activate(sourcesUp);
      await activate(sourcesDown);
      await loc('[data-id="fl-sources+"]:focus').waitFor();
      assert.equal(await sourcesDown.isDisabled(), true);
      const targetGrid = loc('#nmBrief [data-k="floor"] .dr-b');
      const geometry = await targetGrid.evaluate(el => ({
        overflow: el.scrollWidth - el.clientWidth,
        columns: getComputedStyle(el).gridTemplateColumns.split(' ').length,
      }));
      assert.ok(geometry.overflow <= 1);
      if (width === 1440) assert.equal(geometry.columns, 2);
      if (width === 390) assert.equal(geometry.columns, 1);
      assert.match(await loc('#nmOverviewFacts').textContent(), /800k tokens.*18 subagents/);
      assert.deepEqual(await loc('#nmOverviewFacts dt').allTextContents(), ['Output', 'Starts with', 'Resource limits']);
      assert.ok(await loc('#nmDone li').count() > 1, 'completion requirements are individually readable');
      const labels = await loc('#nmBrief [data-k="floor"] > summary').evaluate(el => {
        const label = el.querySelector('.dr-k').getBoundingClientRect();
        const value = el.querySelector('.dr-v').getBoundingClientRect();
        return {stacked: value.top >= label.bottom - 1, beside: value.left >= label.right - 1};
      });
      if (width === 1440) assert.ok(labels.beside);
      if (width === 390) assert.ok(labels.stacked);
      await activate(loc('#nmBrief [data-k="tpl"] > summary'));
      const openRows = await page.evaluate(async () => {
        document.querySelector('#nmBrief [data-id="tp-documentation"]').click();
        document.querySelector('#nmBrief [data-k="cap"] summary').click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return Array.from(document.querySelectorAll('#nmBrief .dr[open]'), details => details.dataset.k);
      });
      assert.deepEqual(openRows, ['cap'], 'a disclosure opened right after choosing a template stays open');
      assert.equal(await lead.getAttribute('aria-checked'), 'true', 'an explicit lead survives template selection');
      const more = loc('[data-id="cp-minutes+"]');
      const time = more.locator('..').locator('output');
      const before = await time.innerText();
      await activate(more);
      await time.filter({hasText: /^75 min$/}).waitFor();
      const changed = await time.innerText();
      assert.notEqual(changed, before);
      await activate(loc('#raise'));
      await loc('#missionDetailTitle').filter({hasText:name}).waitFor();
      const saved = await loc('#inspect').innerText();
      assert.ok(saved.includes(changed), 'saved brief shows the chosen time limit');
      assert.ok(saved.includes('Documentation as MD'), 'the saved brief retains the documentation deliverable');
      const grip = loc('#inspectGrip'), details = loc('#inspect');
      if (mobile) {
        assert.equal(await grip.isVisible(), false, 'the mobile details sheet owns its viewport');
      } else {
        const panelWidth = async () => Math.round((await details.boundingBox()).width);
        const initial = await panelWidth(), handle = await grip.boundingBox();
        const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 96, y, {steps: 5});
        await page.mouse.up();
        assert.equal(await panelWidth(), initial + 96);
        await grip.press('ArrowLeft');
        assert.equal(await panelWidth(), initial + 72);
        await grip.press('End');
        assert.equal(await panelWidth(), Number(await grip.getAttribute('aria-valuemax')));
        const footer = await loc('.atlas-map-footer').boundingBox();
        assert.ok(footer.x >= (await details.boundingBox()).x + await panelWidth());
        await grip.press('Home');
        assert.equal(await panelWidth(), Number(await grip.getAttribute('aria-valuemin')));
        await grip.dblclick();
        assert.equal(await panelWidth(), initial);
      }
      await activate(btn('Close details'));
      const floor = btn('Focus Cody group on ' + name);
      await floor.waitFor();
      // Enter the map through its single tab stop. Arrow keys traverse the painted groups even on touch screens.
      await reach(loc('#plan [data-map-item][tabindex="0"]'));
      await page.keyboard.press('Home');
      for (let i = 0; i < 200 && !await floor.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('ArrowRight');
      assert.ok(await floor.evaluate(e => e === document.activeElement));
      await page.keyboard.press('Enter');
      const mission = new URL(page.url()).hash.split('/mission/')[1].split('?')[0];
      const selected = '.atlas-squad[data-m="' + mission + '"][data-fam="cody"] .squad-plane rect[aria-pressed="true"]';
      const checkFit = async () => {
        await page.waitForFunction(({selected,name}) => {
          const rect = s => document.querySelector(s)?.getBoundingClientRect();
          const floor = rect(selected), stage = rect('#stage');
          if (!floor?.width || !stage || floor.left < stage.left || floor.right > stage.right || floor.top < stage.top || floor.bottom > stage.bottom) return false;
          const details = document.querySelector('#notes .hud');
          if (details?.querySelector('h2')?.textContent !== name || !details.querySelector('.hud-group-summary')?.textContent.includes('Cody · 1 task · 6 agents')) return false;
          const group = document.querySelector(selected).closest('.atlas-squad');
          if (group.querySelector('.task-region')?.dataset.agents !== '6') return false;
          const marks = [...group.querySelectorAll('.agent-mark')].map(el => el.getBoundingClientRect());
          if (marks.length !== 6 || marks.some(r => !r.width || r.left < floor.left - 1 || r.right > floor.right + 1 || r.top < floor.top - 1 || r.bottom > floor.bottom + 1)) return false;
          const overlaps = (a,b) => a && b && a.width && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const hud = details.getBoundingClientRect(), rail = rect('#psyche:not([hidden])');
          return hud.width > 0 && hud.left >= 0 && hud.right <= innerWidth + 1 && hud.top >= 0 && hud.bottom <= innerHeight + 1 && !overlaps(floor,hud) && !overlaps(floor,rail) && !overlaps(hud,rail);
        }, {selected, name}, {timeout: 5000});
      };
      await checkFit();
      await page.setViewportSize({width: width - 30, height: height - 20});
      await checkFit();
      await activate(loc(mobile ? '#atlasMobileActivity' : '#launcher'));
      await loc('#psyche:not([hidden])').waitFor();
      await checkFit();
      assert.equal(await loc(selected).count(), 1);
      if (process.env.COMPASS_JOURNEY_SHOTS) await page.screenshot({path: join(process.env.COMPASS_JOURNEY_SHOTS, engine + '-' + width + '-group-and-chat.png')});
      assert.deepEqual(errors, []);
      console.log(engine, browser.version(), width, height, 'created and inspected', mission, 'among', existing + 1, 'missions with', assigned, 'existing agents;', before, '→', changed);
    } catch (error) {
      console.error(engine, width, page.url(), await page.evaluate(() => document.activeElement?.outerHTML.slice(0,180)));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
