// Run from the checkout root. See START_HERE.md for the external browser setup.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile, mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {ENGINES, PLAYWRIGHT_VERSION} from './browser-qa-matrix.mjs';

const {values} = parseArgs({options: {
  playwright: {type:'string', default:'/tmp/compass-qa'},
  url: {type:'string', default:'http://127.0.0.1:18575/'},
  revision: {type:'string', default:'HEAD'}, refresh: {type:'boolean'}
}});
const revision = execFileSync('git', ['rev-parse','--verify','--end-of-options',values.revision+'^{commit}'], {encoding:'utf8'}).trim();
const verify = () => execFileSync(process.execPath, ['scripts/verify-served.mjs',values.url,revision], {stdio:'inherit'});
verify();
const external = createRequire(path.resolve(values.playwright, 'package.json'));
assert.equal(external('playwright/package.json').version, PLAYWRIGHT_VERSION);
const playwright = external('playwright');
const out = await mkdtemp(path.join(os.tmpdir(), 'compass-walkthrough-'));
const mission = 'Rebuild UI specimens';
const images = ['project-overview','mission-inspector','mission-search-narrow'];
console.log('Preview directory:', out);

async function settle(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  // Project labels move with the camera, even while the drawer is open.
  await page.waitForFunction(() => {
    const bounds = [...document.querySelectorAll('.ghostfort .gname')].map(el => {
      const r = el.getBoundingClientRect();
      return [r.x,r.y,r.width,r.height].map(Math.round).join(',');
    }).join('|');
    const now = performance.now();
    if (!window.walkthroughCamera || window.walkthroughCamera.bounds !== bounds)
      window.walkthroughCamera = {bounds, since:now};
    return bounds && now - window.walkthroughCamera.since > 250;
  }, undefined, {timeout:8000});
}

for (const engine of ENGINES) {
  const browser = await playwright[engine].launch();
  try {
    for (const [width,height] of [[1440,900],[390,844]]) {
      const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
      page.setDefaultTimeout(5000);
      const context = engine+' '+browser.version()+' '+width+'x'+height+(width===390?' viewport emulation':' desktop');
      let step = 'open default map';
      const shot = async name => {
        await settle(page);
        await page.screenshot({path:path.join(out,engine+'-'+name+'.png')});
      };
      try {
        await page.goto(values.url);
        const projects = page.getByRole('button',{name:'Browse Projects'});
        const label = page.locator('.ghostfort .gname').filter({hasText:/^ui$/});
        await label.waitFor();
        if (width===1440) await shot(images[0]);
        step = 'open Projects and find Rebuild UI specimens in Project ui';
        assert.equal((await projects.innerText()).trim(),'Projects');
        await projects.click();
        const search = page.getByPlaceholder('Search projects or missions');
        await search.fill(mission);
        const row = page.getByRole('button',{name:/Rebuild UI specimens.*Mission · ui/i});
        await row.waitFor();
        if (width===390) await shot(images[2]);
        await row.click();
        step = 'inspect Mission goals and its TypeScript deliverable progress';
        const goals = page.locator('section').filter({has:page.getByRole('heading',{name:/^Mission goals/})});
        const detail = goals.locator('.bfl').filter({hasText:/TypeScript/}).first();
        await detail.waitFor();
        assert.match(await detail.innerText(),/Not started/);
        await detail.scrollIntoViewIfNeeded();
        if (width===1440) await shot(images[1]);
        step = 'return via Results to original search, result and focus';
        const back = page.getByRole('button',{name:'Back to search results'});
        assert.match(await back.innerText(),/Results/);
        await back.click();
        assert.equal(await search.inputValue(),mission);
        await row.waitFor();
        await page.waitForFunction(() => document.activeElement.matches('.atlas-search-mission[data-project="ui"]'));
        assert(await row.evaluate(el=>el===document.activeElement));
        step = 'close Projects and return to the map';
        const drawer = page.locator('#atlasSidebar');
        await drawer.getByRole('button',{name:/close/i}).click();
        await drawer.waitFor({state:'hidden'});
        await projects.waitFor();
        console.log('PASS',revision,context,page.url());
      } catch (error) {
        const observed = await page.locator('body').innerText().catch(()=>'(page unavailable)');
        throw new Error(context+' '+page.url()+' expected: '+step+'; observed: '+observed.slice(0,2000),{cause:error});
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
verify();
if (values.refresh) {
  for (const name of images)
    await copyFile(path.join(out,'chromium-'+name+'.png'),path.join('docs/images',name+'.png'));
}
