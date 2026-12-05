// Run beside pinned Playwright with the Compass preview URL, chromium|webkit and an optional screenshots directory.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());
const project = 'psyche-build';
const start = Date.parse('2026-11-28T12:00:00Z');
const records = [{t:start, type:'project.founded', name:project}];
for (let i = 1; i <= 128; i++) {
  const mission = 'mission-' + i;
  records.push({t:start, type:'mission.opened', mission, name:'Assignment ' + i});
  if (i <= 114) {
    records.push({t:start, type:'council.seated', mission, familiar:'cody'});
    records.push({t:start, type:'agent.spawned', mission, familiar:'cody', agent:'worker-' + i, doing:'Review notes', health:'healthy'});
  }
}
records.push(
  {t:start+15000, type:'gate.requested', mission:'mission-2', ask:'release', title:'Review publication', familiar:'cody', approver:'Publication reviewer'},
  {t:start+35000, type:'gate.resolved', ask:'release', decision:'allowed_once'},
  {t:start+45000, type:'agent.state', agent:'worker-2', state:'work', health:'unhealthy'},
  {t:start+65000, type:'agent.state', agent:'worker-2', state:'work'},
  {t:start+75000, type:'agent.retired', agent:'worker-114'},
  {t:start+85000, type:'familiar.report', mission:'mission-2', familiar:'cody', text:'Last recorded observation'}
);
const upload = {name:'project-health.jsonl', mimeType:'text/plain', buffer:Buffer.from(records.map(record=>JSON.stringify(record)).join('\n'))};

for (const [width,height] of [[1440,900],[390,844]]) {
  test('Project health and individual evidence at '+width+'×'+height, async () => {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:width<1000, reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', err=>errors.push(err.message));
    const at = s => page.locator(s);
    const summary = at('#projectHealthSummary'), status = at('#projectHealthStatus'), blocker = at('#projectHealthBlocker');
    const trigger = at('#viewProjectEvidence'), dialog = at('#projectEvidence'), marks = at('#projectEvidenceMarks details[data-mark-id]');
    async function seek(value) {
      // The Project replay footer can be collapsed. Drive the same input handler as the visible replay slider.
      await at('#scrub').evaluate((slider, n) => { slider.value = String(n); slider.dispatchEvent(new Event('input',{bubbles:true})); },value);
    }
    async function open() {
      await trigger.focus();
      await trigger.press('Enter');
      await dialog.waitFor();
      assert.ok(await dialog.evaluate(d => d.matches(':modal') && d.contains(document.activeElement)));
      assert.ok(await dialog.evaluate(d => {
        const box=d.getBoundingClientRect();
        return d.scrollWidth<=d.clientWidth+1 && box.left>=0 && box.right<=innerWidth+1 && box.bottom<=innerHeight+1;
      }),'drawer fits viewport');
    }
    async function close() {
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Escape restores evidence button focus');
    }
    try {
      await page.goto(new URL('?display=map#/project/'+project,base).href);
      await at('#traceFile').setInputFiles(upload);
      await at('#traceKind').filter({hasText:'loaded'}).waitFor({state:'attached'});
      await seek(350);
      await status.filter({hasText:'All agents healthy'}).waitFor();
      assert.equal(await summary.getAttribute('data-project'),project);
      assert.match(await blocker.innerText(),/Awaiting approval.*Publication reviewer/i);
      assert.doesNotMatch(await summary.innerText(),/\b(?:128|114)\b/,'scale counts belong in the evidence drawer');
      if (shots) await page.screenshot({path:join(shots,width+'-project-summary.png')});
      await open();
      const missions = at('#projectEvidenceMissions'), agents = at('#projectEvidenceAgents');
      assert.equal(await missions.innerText(),'128');
      assert.equal(await agents.innerText(),'114');
      assert.match(await at('#projectEvidenceBlockers').innerText(),/Review publication/);
      assert.match(await at('#projectEvidenceBlockers').innerText(),/Publication reviewer/);
      const ids = await marks.evaluateAll(nodes=>nodes.map(n=>n.dataset.markId));
      assert.equal(ids.length,114);
      assert.equal(new Set(ids).size,114);
      const search = dialog.getByRole('searchbox',{name:'Find agents'});
      await search.fill('worker-2 cody');
      assert.ok(await at('#projectEvidenceMarks details[data-mark-id="worker-2"]').isVisible(),'search combines identity and familiar');
      assert.ok(await at('#projectEvidenceMarks details:visible').count()<114);
      await search.fill('unmatched agent');
      assert.match(await at('#projectEvidenceNoMarks').innerText(),/No agents match/);
      await search.clear();
      const mark = at('#projectEvidenceMarks details[data-mark-id="worker-2"]');
      const toggle = mark.locator('summary');
      await toggle.focus(); await toggle.press('Space');
      assert.ok(await mark.evaluate(n=>n.open));
      for (const expected of [/Assignment 2|mission-2/i,/cody/i,/healthy/i,/Review notes|work/i]) assert.match(await mark.innerText(),expected);
      const steadyMutations = await dialog.evaluate(async d=>{
        let mutations=0;
        const observer=new MutationObserver(records=>{mutations+=records.length;});
        observer.observe(d,{subtree:true,childList:true,characterData:true,attributes:true});
        for(let i=0;i<8;i++) await new Promise(requestAnimationFrame);
        observer.disconnect();
        return mutations;
      });
      assert.equal(steadyMutations,0,'stationary replay leaves evidence markup stable');
      if (shots) await page.screenshot({path:join(shots,width+'-project-evidence.png')});
      // Resolving the request does not remove a healthy agent. The next observation changes only that agent.
      await seek(550);
      await at('#projectEvidenceBlockers').getByText('Review publication',{exact:false}).waitFor({state:'hidden'});
      assert.match(await status.textContent(),/All agents healthy/);
      await seek(650);
      await status.filter({hasText:'Agent needs attention'}).waitFor({state:'attached'});
      assert.ok(await mark.evaluate(n=>n.open),'a changing mark stays expanded');
      assert.ok(await toggle.evaluate(n=>document.activeElement===n),'live refresh preserves focus on this agent');
      assert.match(await mark.innerText(),/unhealthy|needs attention/i);
      await seek(850);
      await status.filter({hasText:'Health unknown'}).waitFor({state:'attached'});
      assert.match(await mark.innerText(),/unknown|not recorded/i);
      await seek(1000);
      await agents.filter({hasText:/^113$/}).waitFor();
      assert.equal(await marks.count(),113);
      assert.equal(await at('#projectEvidenceMarks [data-mark-id="worker-114"]').count(),0);
      await close();
      // The same Project is reachable from Coven. A different tile must not borrow its evidence.
      await at(width<760?'#atlasMobileMap':'#atlasOverview').click();
      await at('.ghostfort[data-project="brand"]').focus();
      await at('#projectHealthSummary[data-project="brand"]').waitFor();
      assert.doesNotMatch(await summary.innerText(),/All agents healthy/);
      await at('.ghostfort[data-project="'+project+'"]').focus();
      await at('#projectHealthSummary[data-project="'+project+'"]').waitFor();
      assert.match(await status.innerText(),/Health unknown/);
      await open();
      assert.equal(await agents.innerText(),'113');
      await at('#closeProjectEvidence').click();
      await dialog.waitFor({state:'hidden'});
      assert.ok(await trigger.evaluate(el=>el===document.activeElement));
      await at(width<760?'#readerMobileProject':'#atlasProject').click();
      const partial = {t:start,type:'mission.opened',mission:'fragment',name:'Partial mission'};
      await at('#traceFile').setInputFiles({name:'fragment.jsonl',mimeType:'text/plain',buffer:Buffer.from(JSON.stringify(partial))});
      await open();
      await missions.filter({hasText:/^Unknown \(1 recorded\)$/i}).waitFor();
      assert.match(await agents.innerText(),/^Unknown$/i,'unobserved delegated-agent count stays unknown');
      await close();
      assert.deepEqual(errors,[]);
    } finally { await page.close(); }
  });
}
