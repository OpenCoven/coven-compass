// Run beside Playwright with <preview URL> <chromium|webkit> <evidence directory>.
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [base, engine, out] = process.argv.slice(2);
await mkdir(out, {recursive:true});
const browser = await ({chromium,webkit}[engine]).launch();
const clock = Date.parse('2026-11-28T12:00:00Z');
try {
  for (const [width,height] of [[1440,900],[390,844]]) {
    for (const scenario of ['sample','inactive','recorded','ambiguous','missing']) {
      const page = await browser.newPage({viewport:{width,height},hasTouch:width===390,reducedMotion:'reduce'});
      page.setDefaultTimeout(7000);
      const errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      const l=s=>page.locator(s), rows=l('#queueList .queue-row'), action=l('#queueViewDecision');
      const act=control=>width===390 ? control.tap() : control.click();
      const shot=name=>page.screenshot({path:join(out,engine+'-'+width+'-'+name+'.png')});
      const tile=key=>l('.ghostfort[data-project="'+key+'"]');
      const focus=control=>control.evaluate(n=>n===document.activeElement);
      const scroll=()=>l('#queueList').evaluate(n=>n.scrollTop);
      const camera=()=>l('#plan').getAttribute('viewBox');
      const count=key=>tile(key).locator('.gsub');
      const scrub=async value=>l('#scrub').evaluate((n,v)=>{n.value=v; n.dispatchEvent(new Event('input',{bubbles:true}));},String(value));
      async function openCount(key) {
        await count(key).filter({hasText:/pending request/}).waitFor();
        // Tap the count's painted center. SVG text anchoring affects its screen coordinates.
        const hit=l('.atlas-decision[data-project="'+key+'"] .project-request-hit');
        await act(hit);
        await l('#reviewQueue[open]').waitFor();
      }
      async function settleMap() {
        await l('#plan').evaluate(async n=>{
          let previous='',same=0;
          while (same<8) {await new Promise(requestAnimationFrame);const box=n.getAttribute('viewBox');same=box===previous?same+1:0;previous=box;}
        });
      }
      async function inspect(key, ask, decision, expectedPosition, capture=false) {
        const before={query:await l('#queueFilter').inputValue(),scroll:await scroll(),rows:await rows.count()};
        if (width === 1440 && capture) {
          for (let i = 0; i < 16 && !await focus(action); i++) {
            await page.keyboard.press(engine === 'webkit' ? 'Shift+Alt+Tab' : 'Shift+Tab');
          }
          assert.ok(await focus(action));
          await page.keyboard.press('Enter');
        } else {
          await act(action);
        }
        await l('#missionHistory[open]').waitFor();
        const selected=l('.history-event[aria-expanded="true"]');
        const position=Number(await selected.getAttribute('data-position'));
        assert.equal(position,expectedPosition);
        assert.equal(await l('#historyProject').innerText(),key);
        assert.equal(await l('#historyDetail .history-source-event').getAttribute('open'),null);
        await act(l('#historyDetail .history-source-event summary'));
        await l('#historyDetail pre').filter({hasText:'gate.resolved'}).waitFor();
        const payload=JSON.parse(await l('#historyDetail pre').textContent());
        assert.equal(payload.type,'gate.resolved');
        assert.equal(payload.ask,ask);
        assert.equal(payload.decision,decision);
        assert.equal(await l('#historyDetail .history-source-event').getAttribute('open'),'');
        if (capture) await shot('event');
        if (width===1440) await page.keyboard.press('Escape'); else await act(l('#historyClose'));
        await l('#reviewQueue[open]').waitFor();
        assert.ok(await focus(action));
        assert.equal(await l('#queueFilter').inputValue(),before.query);
        assert.equal(await scroll(),before.scroll);
        assert.equal(await rows.count(),before.rows);
        return position;
      }
      try {
        // Observe the existing append operation to check History against an independent event position.
        await page.addInitScript(() => {
          window.appendedDecisions = [];
          Object.defineProperty(window, 'CovenSimulationModel', {configurable:true, set(api) {
            Object.defineProperty(window, 'CovenSimulationModel', {value:{...api, create(options) {
              const model = api.create(options);
              return {...model, append(project,event,now) {
                const stamped = model.append(project,event,now);
                if (event.type === 'gate.resolved') window.appendedDecisions.push({key:project.key, ask:event.ask, decision:event.decision, position:project.trace.length});
                return stamped;
              }};
            }}});
          }});
        });
        await page.clock.setFixedTime(new Date(clock));
        await page.goto(new URL('#/coven',base).href);
        let key='psyche-build';
        const positions=[];
        if (scenario==='sample' || scenario==='inactive') {
          if (scenario==='inactive') {
            await act(l('#atlasBrowse'));
            await act(l('#atlasOpenLayout'));
            await l('#atlasCustomCount').fill('8');
            await act(page.getByRole('button',{name:'Set total'}));
            await l('#atlasSidebar').waitFor({state:'hidden'});
            await act(l('#approvalPriority'));
            await act(l('#approvalInbox'));
            await l('#queueFilter').fill('Write outside');
            const duplicates=await rows.evaluateAll(ns=>ns.map(n=>JSON.parse(n.dataset.key)));
            assert.equal(duplicates.length,2);
            assert.equal(duplicates[0][1],duplicates[1][1]);
            key=duplicates.find(([project])=>project!=='psyche-build')[0];
            await act(l('#queueClose'));
            await l('#stage').press('ArrowRight');
          }
          await settleMap();
          const frame=await camera();
          // At eight Projects the dense caption can replace the printed count on a small screen.
          if (await count(key).isVisible()) await openCount(key);
          else {await tile(key).focus();await act(l('#overviewProjectCaption button'));}
          await act(rows.filter({hasText:'Write outside its locations'}));
          await act(l('#queueAsk').getByRole('button',{name:'Hold',exact:true}));
          await action.waitFor();
          assert.equal(await rows.count(),2);
          assert.equal(await count(key).textContent(),'2 pending requests');
          assert.match(await l('#queueOutcome').innerText(),/Held · Write outside its locations/);
          if (scenario==='sample') {await shot('confirmation');positions.push(await inspect(key,'q-1','held',188,true));}
          else {
            const expected=await page.evaluate(k=>window.appendedDecisions.find(e=>e.key===k && e.ask==='q-1')?.position,key);
            assert.ok(expected>0);
            positions.push(await inspect(key,'q-1','held',expected));
            assert.equal(await count('psyche-build').textContent(),'3 pending requests');
          }
          await act(rows.first());
          await act(l('#queueAsk').getByRole('button',{name:'Hold',exact:true}));
          await act(rows.first());
          await act(l('#queueAsk').getByRole('button',{name:'Allow once',exact:true}));
          assert.equal(await rows.count(),0);
          await action.waitFor();
          const expected=await page.evaluate(k=>window.appendedDecisions.findLast(e=>e.key===k && e.decision==='allowed_once'),key);
          positions.push(await inspect(key,expected.ask,'allowed_once',expected.position));
          await act(l('#queueClose'));
          assert.ok(await focus(tile(key)));
          assert.equal(await camera(),frame);
        } else {
          await page.goto(new URL('#/project/'+key,base).href);
          const records=[{type:'mission.opened',mission:'proof',name:'Evidence review',t:clock-10000}];
          for(let i=0;i<28;i++)records.push({type:'gate.requested',mission:'proof',ask:'q-'+i,familiar:'cody',title:'Proof request '+i,t:clock-9000+i});
          const last=scenario==='missing' ? {type:'mission.closed',mission:'proof'} : {type:'gate.resolved',ask:'q-27',decision:'allowed_once'};
          records.push({...last,t:clock});
          if (scenario==='ambiguous') records.push({...last,t:clock});
          await l('#traceFile').setInputFiles({name:'review.jsonl',mimeType:'text/plain',buffer:Buffer.from(records.map(r=>JSON.stringify(r)).join('\n'))});
          await l('#traceKind').filter({hasText:'loaded'}).waitFor({state:'attached'});
          await scrub(800);
          await page.goto(new URL('#/coven',base).href);
          await count(key).filter({hasText:'28 pending requests'}).waitFor();
          await settleMap();
          await openCount(key);
          await l('#queueFilter').fill('Proof request');
          await act(rows.last());
          assert.ok(await l('#queueAsk').getByRole('button',{name:'Hold',exact:true}).isDisabled());
          await scrub(1000);
          if(scenario==='recorded') {
            await action.waitFor();
            assert.equal(await rows.count(),27);
            assert.ok(await scroll()>0,'returning to a scrolled result');
            positions.push(await inspect(key,'q-27','allowed_once',records.length));
            await scrub(800);
            await action.waitFor({state:'hidden'});
            assert.equal(await rows.count(),28);
            assert.ok(await focus(l('#queueFilter')));
            await scrub(1000);
            await action.waitFor();
            assert.equal(await rows.count(),27);
            positions.push(await inspect(key,'q-27','allowed_once',records.length));
          } else {
            await l('#queueOutcomeText').filter({hasText:'could not be verified'}).waitFor();
            assert.ok(await action.isHidden());
          }
        }
        assert.deepEqual(errors,[]);
        const result={scenario,width,height,engine,version:browser.version(),project:key,positions,passed:true};
        await writeFile(join(out,engine+'-'+width+'-'+scenario+'.json'),JSON.stringify(result,null,2)+'\n');
        console.log(engine,width,scenario,'passed',positions.join(','));
      } finally {await page.close();}
    }
  }
} finally {await browser.close();}
