// Run beside the pinned Playwright install with URL, chromium|webkit, desktop|portrait|landscape, screenshots, timings file and Git revision.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine, mode, shots, timingsFile, revision] = process.argv.slice(2);
const [width, height] = {desktop:[1440,900], portrait:[390,844], landscape:[844,390]}[mode];
const browser = await ({chromium, webkit}[engine]).launch();
after(() => browser.close());
const clock = Date.parse('2026-11-28T12:00:00Z');
const project = 'psyche-build';
const projectPath = '#/project/' + project;
const longName = 'Publication review of the unusually long field report from the western observatory';
const brief = {atMost:{usd:3,tokens:1500,minutes:30}};
const events = [
  {type:'mission.opened',mission:'proof',name:longName,brief},
  {type:'mission.opened',mission:'twin',name:longName,brief},
  {type:'mission.opened',mission:'uncapped',name:'Uncapped recording'},
  {type:'mission.opened',mission:'zero',name:'Recorded zero',brief},
  {type:'mission.progress',mission:'zero',usd:0,tokens:0},
  {type:'council.seated',mission:'proof',familiar:'cody'},
  {type:'task.opened',mission:'proof',task:'draft',familiar:'cody',name:'Review source notes'},
  {type:'agent.spawned',mission:'proof',agent:'reviewer',familiar:'cody',task:'draft'},
  {type:'mission.paused',mission:'proof',reason:'you'},
  {type:'mission.resumed',mission:'proof'},
  ...Array.from({length:5}, (_,i) => ({type:'mission.briefed',mission:'proof',brief:{atMost:{usd:20-i}}})),
  {type:'mission.briefed',mission:'proof',brief},
  {type:'mission.progress',mission:'proof',usd:3.08,tokens:1234},
  {type:'gate.requested',mission:'proof',familiar:'cody',ask:'publish',title:'Approve publication',agents:['reviewer']},
  {type:'gate.resolved',ask:'publish',decision:'allowed_once'},
  {type:'mission.progress',mission:'proof',usd:4.95,tokens:1250},
  {type:'gate.requested',mission:'proof',familiar:'cody',ask:'release',title:'Approve release'},
  {type:'gate.requested',mission:'proof',familiar:'cody',ask:'sign',title:'Approve signature'},
  ...Array.from({length:22},()=>({type:'mission.briefed',mission:'proof',brief}))
];
const opening = events.findIndex(e => e.ask === 'publish') + 1;
const records = events.map((event, i) => ({...event,t:clock-60000+Math.min(i,opening-1)*1000}));
const upload = {name:'reader.jsonl',mimeType:'text/plain',buffer:Buffer.from(records.map(r=>JSON.stringify(r)).join('\n'))};
const tuple = (mission, key = project) => '[data-project="'+key+'"][data-mission="'+mission+'"]';
const sample = {id:'m-1',name:'Review readiness',owner:'Astra',task:'Read the diff',ask:'q-1',count:2,usd:'$4.29',limit:'$8.00'};
const imported = {id:'proof',name:longName,owner:'Cody',task:'Review source notes',ask:'publish',count:2,usd:'$3.08',limit:'$3.00'};

async function withPage(run) {
  const page = await browser.newPage({viewport:{width,height},hasTouch:mode!=='desktop',reducedMotion:'reduce'});
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error=>errors.push(error.message));
  await page.clock.setFixedTime(new Date(clock));
  try { await run(page); assert.deepEqual(errors,[]); }
  catch(error) {
    const focus = await page.evaluate(()=>document.activeElement?.outerHTML.slice(0,400)).catch(()=>null);
    console.error(JSON.stringify({url:page.url(),focus}));
    if (shots) await page.screenshot({path:join(shots,'failure-'+Date.now()+'.png'),timeout:1500}).catch(()=>{});
    throw error;
  } finally {await page.close();}
}

const currentRoute = page => new URL(page.url()).hash;
const routeAt = page => JSON.parse(new URL(page.url()).searchParams.get('at'));
const readFocus = element => element.evaluate(el=>el === document.activeElement);
const scroll = element => element.evaluate(el=>el.scrollTop);
const settle = page => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const capture = (page,name) => page.screenshot({path:join(shots,name+'.png')});
const currentView = page => page.locator('#readerDisplay [aria-selected="true"]').getAttribute('data-view');
async function view(page, next) {
  const display = page.getByRole('tablist', {name:'Workspace view'});
  await display.locator('[data-view="'+next+'"]').click();
  assert.equal(await currentView(page), next);
  await settle(page);
}
async function inspect(page, button, mission) {
  await button.focus();
  await button.press('Enter');
  await page.locator('#missionDetailTitle').filter({hasText:mission.name}).waitFor();
  assert.equal(await page.locator('#missionDetailTitle').innerText(),mission.name);
  assert.ok(currentRoute(page).includes('/mission/'+mission.id),currentRoute(page));
}
async function closeInspector(page) {
  await page.locator('#inspect [data-focus="close-details"]').click();
  await page.locator('#inspect').waitFor({state:'hidden'});
  await settle(page);
}
async function sortByNeeds(page) {
  const compact = page.locator('#readerSort');
  if (await compact.isVisible()) {
    await compact.selectOption('name');
    await compact.selectOption('needs');
  } else {
    await page.locator('[data-reader-sort="name"]').press('Enter');
    await page.locator('[data-reader-sort="needs"]').press('Enter');
  }
  const rows = page.locator('tr[data-project][data-mission]');
  const counts = await rows.locator('[data-field="needs"]').allTextContents();
  const values = counts.map(text=>text.trim() === 'None' ? 0 : Number(text.match(/\d+/)?.[0]));
  assert.ok(values.length>0 && values.every(Number.isFinite),JSON.stringify(counts));
  assert.deepEqual(values,[...values].sort((a,b)=>b-a));
  const keys=await rows.evaluateAll(nodes=>nodes.map(node=>[node.dataset.project,node.dataset.mission].join('/')));
  for (let i=1;i<keys.length;i++) if (values[i]===values[i-1]) assert.ok(keys[i-1]<keys[i],'ties sort by stable project and mission ID');
}
async function returnToTable(page, mission) {
  const button = page.locator('.reader-mission'+tuple(mission.id));
  for (let i=0; i<14; i++) {
    if (await currentView(page)==='table' && await button.isVisible() && await readFocus(button)) return;
    await page.goBack();
    await settle(page);
  }
  assert.fail('Back did not return focus to the Table mission');
}

for (const scope of ['coven','project']) for (const source of ['sample','recording']) {
  test(scope+' '+source+' reader journey',async()=>withPage(async page=>{
    const el = s => page.locator(s);
    const mission = source==='sample' ? sample : imported;
    const rowKey = tuple(mission.id);
    const tableRow = el('tr'+rowKey);
    const missionButton = el('.reader-mission'+rowKey);
    const frame = el('#readerScroll');
    if (source==='recording') {
      await page.goto(new URL(projectPath,base).href);
      await el('#traceFile').setInputFiles(upload);
      await el('#traceKind').filter({hasText:'loaded'}).waitFor({state:'attached'});
      if (scope==='coven') await el(width<760?'#atlasMobileMap':'#atlasOverview').click();
      await view(page,'table');
    } else {
      await page.goto(new URL('?display=table'+(scope==='coven'?'#/coven':projectPath),base).href);
    }
    await tableRow.waitFor();
    assert.equal(await currentView(page),'table');
    assert.equal(await el('body').getAttribute('data-atlas-scope'),scope);
    await sortByNeeds(page);
    const needs=tableRow.locator('[data-field="needs"]');
    assert.match(await needs.innerText(),new RegExp(String(mission.count)));
    assert.match(await tableRow.locator('[data-field="state"]').innerText(),/needs/i);
    assert.ok(await needs.isVisible() && await tableRow.locator('[data-field="state"]').isVisible());
    assert.ok(await frame.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Table fits available width');
    const disclosure=tableRow.locator('.reader-facts summary');
    if (mode==='portrait') {
      assert.ok(await disclosure.isVisible(),'phone exposes one-action mission facts');
      assert.equal(await disclosure.innerText(), mission.project);
      assert.equal(await disclosure.getAttribute('aria-label'), mission.project + ' · Mission details for ' + mission.name);
      assert.ok(!(await el('.reader-filter-count').isVisible()),'no empty filter badge');
    }
    if (await disclosure.isVisible()) await disclosure.click();
    assert.match(await tableRow.innerText(),new RegExp(mission.owner));
    if (source==='recording') {
      assert.equal(await el('tr'+tuple('twin')).locator('.reader-mission').innerText(),mission.name);
      assert.equal(await needs.isVisible(),true);
    }
    if (source==='sample' && scope==='coven') await capture(page,'table');
    await missionButton.scrollIntoViewIfNeeded();
    const originalOffset=await scroll(frame);
    await inspect(page,missionButton,mission);
    const inbox=el('#inspect [data-focus="review-request"]');
    assert.match(await inbox.innerText(),new RegExp(mission.count+' pending requests'));
    await inbox.click();
    assert.equal(await el('#queueList .queue-row').count(),mission.count);
    await el('#queueClose').click();
    await closeInspector(page);
    assert.ok(await readFocus(missionButton),'returned to Table row');
    assert.equal(await scroll(frame),originalOffset);
    await view(page,'map');
    assert.equal(await el('body').getAttribute('data-atlas-scope')==='coven',scope==='coven');
    const chip=el('#atlasFamiliars [data-familiar="'+mission.owner.toLowerCase()+'"]');
    const color=await chip.evaluate(n=>n.style.getPropertyValue('--hue'));
    assert.ok(color);
    await chip.click();
    assert.equal(await chip.getAttribute('aria-pressed'),'true');
    assert.equal(await chip.evaluate(n=>n.style.getPropertyValue('--hue')),color);
    // The map's familiar disclosure links the same person to the mission and task.
    const assignments=el('#familiarRelationships li').filter({has:el('button'+rowKey)});
    assert.ok((await assignments.innerText()).includes(mission.name));
    assert.ok((await assignments.innerText()).includes(mission.task));
    if (source==='sample' && scope==='coven') await capture(page,'map');
    await el('#familiarRelationships [data-clear]').click();
    assert.ok(await readFocus(chip));
    await view(page,'timeline');
    const availableWidth=await el('#readerWorkspace').evaluate(n=>n.clientWidth);
    await el(availableWidth<=650?'.reader-chronology':'.reader-lanes').waitFor();
    if (source==='sample' && scope==='coven') await capture(page,'timeline');
    const filteredJourney = source==='recording' && scope==='project';
    if (filteredJourney) await el('#readerSearch').fill('Publication review');
    const trigger=source==='recording' ? el('.reader-event'+rowKey+'[data-position="'+opening+'"]')
      : el('.reader-event'+rowKey).filter({hasText:'Write outside its locations'});
    const next=page.getByRole('navigation',{name:'Result pages'}).getByRole('button',{name:'Next'});
    while (!await trigger.count() && await next.isVisible() && await next.isEnabled()) await next.click();
    await trigger.waitFor();
    const position=Number(await trigger.getAttribute('data-position'));
    assert.ok(position>0);
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    const eventOffset=await scroll(frame);
    if (source==='recording' && scope==='project') assert.ok(eventOffset>0,'recording exercises a scrolled Timeline');
    const timelineUrl=page.url();
    await trigger.press('Enter');
    await el('#missionHistory[open]').waitFor();
    if (scope==='project' && source==='recording') {
      await page.goBack();
      await el('#missionHistory').waitFor({state:'hidden'});
      await trigger.waitFor();
      assert.equal(page.url(),timelineUrl);
      assert.ok(await readFocus(trigger),'browser Back closes History and restores its event');
      assert.ok(Math.abs(await scroll(frame)-eventOffset)<=1);
      await trigger.press('Enter');
      await el('#missionHistory[open]').waitFor();
    }
    assert.match(await el('.history-detail-meta').innerText(),new RegExp('Event #'+position+'$'));
    assert.equal(await el('#missionHistory').getAttribute('data-mode'), mode==='desktop'?'inline':'event');
    assert.equal(await el('#historyRows li').count(),0,'Timeline evidence keeps one event list');
    const stamp = el('.history-detail-meta time');
    assert.equal(await stamp.textContent(), (await stamp.getAttribute('datetime')).replace('T',' ').replace(/Z$/,' UTC'));
    const raw=el('#historyDetail .history-source-event');
    assert.equal(await raw.evaluate(n=>n.open),false);
    await raw.locator('summary').click();
    const payloadText=raw.locator('pre').filter({hasText:'gate.requested'});
    await payloadText.waitFor();
    const payload=JSON.parse(await payloadText.textContent());
    assert.deepEqual([payload.type,payload.mission,payload.ask],['gate.requested',mission.id,mission.ask]);
    if (source==='sample' && scope==='coven') {
      await capture(page,'event');
      await el('.history-map-action').click();
      assert.equal(await currentView(page),'map');
      await el('#historyResume').click();
      assert.equal(await currentView(page),'timeline');
      assert.match(await el('.history-detail-meta').innerText(),new RegExp('Event #'+position+'$'));
      await el('#historyDetail').getByRole('button',{name:'Set end',exact:true}).click();
      assert.equal(await el('#missionHistory').getAttribute('data-mode'),'history');
      assert.equal(await el('#history-end').inputValue(),String(position));
      assert.ok(await el('#historyRange').isVisible());
      await el('#historyRangeApply').click();
      assert.match(await el('#historyRangeSummary').innerText(),/Beginning – /);
    }
    if (filteredJourney) {
      await el('#historyDetail').getByRole('button',{name:'Set end',exact:true}).click();
      await el('#historyRangeApply').click();
      const range=await el('#historyRangeSummary').innerText();
      const count=await el('#historyCount').innerText();
      assert.match(range,/Beginning – /);
      await el('.history-map-action').click();
      assert.equal(await currentView(page),'map');
      assert.equal(routeAt(page)[1],position,'map lands on the exact event ordinal');
      await el('#historyResume').click();
      assert.equal(await currentView(page),'timeline');
      assert.equal(await el('#historyRangeSummary').innerText(),range);
      assert.equal(await el('#historyCount').innerText(),count);
      assert.match(await el('.history-detail-meta').innerText(),new RegExp('Event #'+position+'$'));
    }
    await el('#historyClose').click();
    await trigger.waitFor();
    await settle(page);
    if (filteredJourney) {
      assert.equal(await el('#readerSearch').inputValue(),'Publication review');
      const eventBox=await trigger.boundingBox(), frameBox=await frame.boundingBox();
      assert.ok(eventBox.y >= frameBox.y && eventBox.y + eventBox.height <= frameBox.y + frameBox.height,'restored event is in view');
    }
    assert.ok(await readFocus(trigger),'restored exact Timeline event');
    const restoredOffset=await scroll(frame);
    assert.ok(Math.abs(restoredOffset-eventOffset)<=1,'restored Timeline scroll position: '+eventOffset+' -> '+restoredOffset);
    if (source==='recording') {
      assert.equal(await trigger.getAttribute('data-cursor'),'current');
      assert.equal(await el('.reader-event'+rowKey+'[data-position="'+(opening+1)+'"]').getAttribute('data-cursor'),'later');
    }
    const pinned=routeAt(page);
    assert.deepEqual(pinned.slice(0,2),[project,position]);
    if (filteredJourney) await el('#readerSearch').fill('');
    await view(page,'compare');
    const usage=el('.reader-budget'+rowKey+' .reader-value');
    const expected=mission.usd+' of '+mission.limit;
    await usage.filter({hasText:expected}).waitFor();
    assert.ok(await frame.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Compare fits available width');
    const percent=await usage.locator('strong').innerText();
    if (source==='recording') {
      assert.equal(percent,'103%');
      const overBar=el('.reader-budget'+rowKey+' .reader-bar');
      const cap=await el('.reader-cap-axis').evaluate(axis => { const box=axis.getBoundingClientRect(); return box.left + box.width * parseFloat(getComputedStyle(axis).getPropertyValue('--resource-cap')) / 100; });
      const fill=await overBar.locator('.reader-bar-fill').boundingBox();
      const excess=await overBar.locator('.reader-bar-excess').boundingBox();
      assert.ok(Math.abs(fill.x+fill.width-cap)<1 && Math.abs(excess.x-cap)<1 && excess.width>0,'excess begins at the common limit line');
      assert.match(await el('.reader-budget'+tuple('twin')+' .reader-value').innerText(),/unknown|not recorded/i);
      assert.match(await el('.reader-budget'+tuple('uncapped')+' .reader-value').innerText(),/unset|no limit/i);
      assert.match(await el('.reader-budget'+tuple('zero')+' .reader-value').innerText(),/0%[\s\S]*\$0\.00/);
      assert.match(await el('.reader-budget'+rowKey+' .reader-budget-state').textContent(),/^Over limit · \+\$0\.08$/);
      const budget = page.getByRole('radio',{name:'Budget'});
      await budget.focus();
      await budget.press('ArrowRight');
      assert.ok(await page.getByRole('radio',{name:'Tokens'}).isChecked());
      assert.match(await usage.innerText(),/1,234.*1,500/);
      await el('#readerMeasure label').filter({hasText:'Time'}).click();
      assert.match(await usage.innerText(),/min/);
      await el('#readerMeasure label').filter({hasText:'Budget'}).click();
    }
    if (source==='sample' && scope==='coven') await capture(page,'compare');
    assert.equal(await el('#readerTitle').innerText(),'Budget usage');
    const compareFormat=page.getByRole('group',{name:'Comparison format'});
    const order=el('#readerCompareOrder');
    await order.selectOption('asc');
    const ranked=await el('.reader-budget').evaluateAll(rows=>rows.map(row=>row.dataset.project+'/'+row.dataset.mission));
    const percentages=await el('.reader-budget .reader-value strong').allTextContents();
    const known=percentages.filter(value=>value.endsWith('%')).map(parseFloat);
    assert.deepEqual(known,[...known].sort((a,b)=>a-b));
    assert.ok(percentages.slice(known.length).every(value=>value==='Unknown' || value==='No limit'));
    await compareFormat.getByRole('button',{name:'Table',exact:true}).click();
    assert.equal(await order.inputValue(),'asc');
    assert.deepEqual(await el('#readerEquivalent tbody tr').evaluateAll(rows=>rows.map(row=>row.dataset.project+'/'+row.dataset.mission)),ranked);
    const exactRow=el('#readerEquivalent tr'+rowKey);
    const cells=await exactRow.locator('td').allTextContents();
    assert.equal(cells[0]+' of '+cells[1],expected);
    assert.equal(await exactRow.locator('.reader-exact-share strong').innerText(),percent);
    assert.equal(await exactRow.locator('.reader-exact-project').textContent(),project);
    await compareFormat.getByRole('button',{name:'Chart',exact:true}).click();
    await order.selectOption('desc');
    await inspect(page,el('.reader-budget'+rowKey+' .reader-mission'),mission);
    const briefBudget=el('#inspect .bfl').filter({hasText:'Budget'});
    const values=(await briefBudget.locator('b').innerText()).match(/\$[\d.]+/g).map(v=>Number(v.slice(1)));
    assert.deepEqual(values,[Number(mission.usd.slice(1)), Number(mission.limit.slice(1))]);
    assert.match(await inbox.innerText(),source==='recording'?/Approve publication/:/Write outside its locations/);
    await closeInspector(page);
    const compareRoute=page.url();
    await page.goBack();
    await settle(page);
    await page.goForward();
    await usage.filter({hasText:expected}).waitFor();
    assert.equal(page.url(),compareRoute);
    await page.reload();
    if (source==='recording') {
      await el('#recordingPrompt').waitFor();
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),el('#chooseRecording').click()]);
      await picker.setFiles(upload);
    }
    await usage.filter({hasText:expected}).waitFor();
    assert.equal(page.url(),compareRoute);
    await returnToTable(page,mission);
    assert.equal(await scroll(frame),originalOffset);
  }));
}

test('view tabs expose names, accents and keyboard navigation; routine events disclose individually', async()=>withPage(async page=>{
  await page.goto(new URL('?display=map'+projectPath,base).href);
  const group=page.getByRole('tablist',{name:'Workspace view'});
  const map=group.getByRole('tab',{name:'Map'});
  await map.focus();
  await map.press('ArrowRight');
  assert.equal(await currentView(page),'table');
  const table=group.getByRole('tab',{name:'Table',selected:true});
  assert.ok(await readFocus(table));
  await table.press('ArrowRight');
  const timeline=group.getByRole('tab',{name:'Timeline',selected:true});
  assert.ok(await readFocus(timeline));
  const colors=await group.getByRole('tab').evaluateAll(items=>items.map(el=>getComputedStyle(el).getPropertyValue('--view-accent').trim()));
  assert.equal(new Set(colors).size,4);
  assert.ok(await timeline.locator('.reader-view-label').isVisible());
  if(mode==='desktop') {
    const compare=group.getByRole('tab',{name:'Compare'});
    await compare.hover();
    assert.ok(await compare.locator('.reader-view-label').isVisible());
  }
  const routine=page.locator('.reader-event-group').first();
  await routine.waitFor();
  assert.equal(await routine.evaluate(n=>n.open),false);
  assert.match(await routine.locator('summary').innerText(),/updates.*\d{2}:\d{2}/s);
  assert.ok(await routine.getByText('Show events',{exact:true}).isVisible());
  await routine.locator('summary').press('Enter');
  assert.ok(await routine.getByText('Hide events',{exact:true}).isVisible());
  assert.ok(await routine.locator('.reader-event').first().isVisible());
  assert.match(await routine.locator('.reader-event').first().getAttribute('aria-label'),/event \d+/i);
}));

test('timeline decisions, activity evidence and return to the playhead', async()=>withPage(async page=>{
  await page.goto(new URL('?display=timeline'+projectPath,base).href);
  const extra = [
    {type:'agent.state', mission:'proof', agent:'reviewer', state:'work', doing:'Proofreading the handoff'},
    {type:'project.stopped', reason:'you'},
  ].map((event,index)=>({...event,t:clock+index}));
  const trace = [...records,...extra];
  await page.locator('#traceFile').setInputFiles({...upload, buffer:Buffer.from(trace.map(event=>JSON.stringify(event)).join('\n'))});
  const workspace = page.locator('#readerWorkspace');
  const modes = workspace.getByRole('group',{name:'Timeline events'});
  const decisionButton = modes.getByRole('button',{name:'Decisions'});
  await decisionButton.press('Enter');
  assert.equal(await decisionButton.getAttribute('aria-pressed'),'true');
  const rows = workspace.locator('.reader-event');
  const total = Number((await workspace.locator('.reader-count').innerText()).match(/of (\d+) events/)[1]);
  assert.ok(total > await rows.count());
  assert.equal(await workspace.locator('.reader-count').innerText(),(await rows.count())+' of '+total+' events');
  for (const lane of await workspace.locator('.reader-lane').all()) {
    const positions = await lane.locator('.reader-event').evaluateAll(events=>events.map(el=>Number(el.dataset.position)));
    assert.deepEqual(positions,[...positions].sort((a,b)=>b-a));
    assert.ok((await lane.locator('h3').innerText()).includes(project));
  }
  const titles = await rows.locator('.reader-event-body b').allTextContents();
  assert.deepEqual(new Set(titles),new Set(['Approval requested','Request resolved','Mission paused','Project stopped']));
  assert.ok(await workspace.getByText('Newest first').isVisible());
  await modes.getByRole('button',{name:'All events'}).press('Enter');
  const activity = rows.filter({hasText:'Proofreading the handoff'});
  await activity.press('Enter');
  const evidence = page.locator('#missionHistory[open]');
  assert.ok(await evidence.getByText('reviewer',{exact:true}).isVisible());
  assert.equal(await evidence.locator('.history-detail-meta time').getAttribute('datetime'),new Date(clock).toISOString());
  await page.locator('#historyClose').click();
  await settle(page);
  const marker = workspace.locator('.reader-event[data-cursor="current"]');
  await marker.waitFor();
  assert.ok(await marker.getByText('Replay position',{exact:true}).isVisible());
  const frame = page.locator('#readerScroll');
  await frame.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const reading = () => frame.evaluate(el=>{
    const top = el.getBoundingClientRect().top;
    for (const node of el.querySelectorAll('.reader-event, .reader-event-group > summary')) {
      const box = node.getBoundingClientRect();
      if (box.height && box.bottom>top) return [node.dataset.readerKey, Math.round(box.top)];
    }
  });
  const before = await reading();
  // Advance the replay while the reader stays at an older visible event.
  await page.locator('#scrub').evaluate(el=>{
    el.value='1000';
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await settle(page);
  const afterReading = await reading();
  assert.equal(afterReading[0],before[0]);
  assert.ok(Math.abs(afterReading[1]-before[1])<=1,'reading position is stable to one layout pixel');
  const jump = workspace.getByRole('button',{name:'Go to playhead'});
  await jump.press('Enter');
  const focusedCurrent = workspace.locator('.reader-event[data-cursor="current"]:focus');
  assert.equal(await focusedCurrent.getAttribute('data-position'),String(trace.length));
  assert.ok(await frame.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
}));

test('empty Project, explicit view and unavailable source',async()=>withPage(async page=>{
  await page.goto(new URL('?display=compare#/project/brand',base).href);
  for (const next of ['compare','timeline','table']) {
    await view(page,next);
    assert.equal(await page.locator('.reader-mission,.reader-event').count(),0);
    assert.match(await page.locator('#readerWorkspace').innerText(),/no missions (?:in this Project )?at this replay position|no events recorded for these missions/i);
  }
  await page.goto(new URL('?display=map#/project/psyche-build/mission/m-1?view=tasks&detail=side',base).href);
  await page.locator('#mission-tab-tasks[aria-selected="true"]').waitFor();
  assert.equal(await currentView(page),'map');
  const unavailable=new URL('?display=compare#/project/psyche-build',base);
  unavailable.searchParams.set('at',JSON.stringify([project,999999,0]));
  await page.goto(unavailable.href);
  await page.locator('#recordingPrompt[open]').getByText(/replay position is unavailable/i).waitFor();
  assert.equal(await page.locator('.reader-budget').count(),0);
  await page.goto(new URL('?source=live&display=table#/coven',base).href);
  await page.locator('.pv-status[data-state="unavailable"]').waitFor();
  assert.equal(await page.locator('.reader-mission,.reader-event').count(),0);
}));

test('cleared Map familiar stays clear on reload',async()=>withPage(async page=>{
  await page.goto(new URL('?display=map&owner=astra#/coven',base).href);
  const chip=page.locator('#atlasFamiliars [data-familiar="astra"]');
  const panel=page.locator('#familiarRelationships');
  await panel.waitFor();
  assert.equal(await chip.getAttribute('aria-pressed'),'true');
  await panel.locator('[data-clear]').click();
  await panel.waitFor({state:'hidden'});
  assert.equal(await chip.getAttribute('aria-pressed'),'false');
  assert.equal(new URL(page.url()).searchParams.has('owner'),false);
  await page.reload();
  await chip.waitFor();
  assert.equal(await chip.getAttribute('aria-pressed'),'false');
  assert.ok(await panel.isHidden());
  await view(page,'table');
  assert.equal(await page.locator('.reader-mission').count(),7);
}));

test('Coven reload verifies both imported Projects before showing comparison values',async()=>withPage(async page=>{
  const ids=['coven-cave','psyche-build'];
  const uploads=new Map();
  // Project-local mission IDs and names deliberately collide, but the underlying recordings and spend differ.
  for (const [i,key] of ids.entries()) {
    const recording=[
      {type:'mission.opened',name:'Shared proof',brief},
      {type:'mission.progress',usd:i+1}
    ].map((event,index)=>JSON.stringify({...event,t:clock-2000+index+i*100,mission:'local'})).join('\n');
    uploads.set(key,{name:'duplicate-name.jsonl',mimeType:'text/plain',buffer:Buffer.from(recording)});
  }
  await page.goto(new URL('#/project/'+ids[0],base).href);
  for (const [i,key] of ids.entries()) {
    if (i) {
      await page.locator('#atlasBrowse').click();
      await page.locator('.atlas-project[data-project="'+key+'"]').click();
      await page.waitForURL(url => url.hash === '#/project/'+encodeURIComponent(key));
    }
    await page.locator('#traceFile').setInputFiles(uploads.get(key));
    await page.locator('#traceKind').filter({hasText:'loaded'}).waitFor({state:'attached'});
  }
  await page.locator(width<760?'#atlasMobileMap':'#atlasOverview').click();
  await view(page,'compare');
  async function verifySpend() {
    for (const [i,key] of ids.entries()) {
      const row=page.locator('.reader-budget'+tuple('local',key));
      await row.waitFor();
      assert.equal(await row.locator('.reader-mission').innerText(),'Shared proof');
      assert.match(await row.locator('.reader-resource-amount').innerText(),new RegExp('^\\$'+(i+1)+'\\.00 of'));
    }
  }
  await verifySpend();
  const url=page.url(), dialog=page.locator('#recordingPrompt');
  await page.reload();
  async function pick(file) {
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#chooseRecording').click()]);
    await chooser.setFiles(file);
  }
  for (const [i,key] of ids.entries()) {
    await dialog.waitFor();
    await page.locator('#recordingPromptTitle').filter({hasText:'Load recording · '+key}).waitFor();
    assert.ok(await dialog.evaluate(el=>el.matches(':modal')));
    assert.equal(await page.locator('.reader-budget:visible').count(),0,'no sample or partial comparison while a required recording is missing');
    if (!i) {
      await pick(uploads.get(ids[1]));
      await page.locator('#recordingPromptError').filter({hasText:/differs/i}).waitFor();
      assert.equal(page.url(),url);
    }
    await pick(uploads.get(key));
  }
  await dialog.waitFor({state:'hidden'});
  await verifySpend();
  assert.equal(page.url(),url);

  await view(page,'timeline');
  const event=page.locator('.reader-event'+tuple('local',ids[1])+'[data-position="2"]');
  await event.click();
  await page.locator('#historyClose').click();
  await view(page,'compare');
  const currentMoment=()=>JSON.parse(new URL(page.url()).searchParams.get('at'));
  assert.deepEqual(currentMoment(),[ids[1],2,0]);
  await page.locator('.reader-budget'+tuple('local',ids[0])+' .reader-mission').click();
  await page.locator('#missionDetailTitle').filter({hasText:'Shared proof'}).waitFor();
  assert.deepEqual(currentMoment(),[ids[1],2,0],'opening the shorter recording preserves the original anchor');
  await verifySpend();
  await page.goBack();
  await page.locator('#inspect').waitFor({state:'hidden'});
  await page.goForward();
  await page.locator('#missionDetailTitle').waitFor();
  assert.deepEqual(currentMoment(),[ids[1],2,0],'restoring the inspector preserves the original anchor');
  await verifySpend();
}));

test('reader links update when replacing recordings without changing the route',async()=>withPage(async page=>{
  await page.goto(new URL('?display=compare'+projectPath,base).href);
  const file=page.locator('#traceFile');
  const sources=()=>JSON.parse(new URL(page.url()).searchParams.get('files'));
  for (const name of ['First recording','Replacement recording']) {
    const buffer=Buffer.from(JSON.stringify({t:clock,type:'mission.opened',mission:'imported',name,brief}));
    await file.setInputFiles({name:'evidence.jsonl',mimeType:'text/plain',buffer});
    await page.locator('.reader-budget .reader-mission').filter({hasText:name}).waitFor();
    assert.deepEqual(sources(),[[project,createHash('sha256').update(buffer).digest('hex')]]);
  }
}));

test('unverified Map links withhold sample missions and approvals until recovery',async()=>withPage(async page=>{
  for (const files of ['invalid',JSON.stringify([[project,'a'.repeat(64)]])]) {
    const destination=new URL('?display=map'+projectPath,base);
    destination.searchParams.set('files',files);
    await page.goto(destination.href);
    await page.locator('#recordingPrompt:modal').waitFor();
    assert.ok(await page.locator('#app').isHidden());
    assert.ok(await page.locator('#approvalPriority').isHidden());
    assert.equal(await page.locator('#chooseRecording').isVisible(),files!=='invalid');
    await page.getByRole('button',{name:'Open Compass overview'}).click();
    await page.locator('#app').waitFor();
    assert.equal(new URL(page.url()).hash,'#/coven');
    assert.equal(new URL(page.url()).searchParams.has('files'),false);
  }
}));

test('filtered selection names the active filter and can clear it',async()=>withPage(async page=>{
  await page.goto(new URL('?display=table#/project/psyche-build',base).href);
  const missionButton=page.locator('.reader-mission'+tuple('m-1'));
  await inspect(page,missionButton,sample);
  await closeInspector(page);
  const search=page.locator('#readerSearch');
  await search.fill('absent result');
  const message=page.locator('#readerFilterNotice');
  await message.waitFor();
  assert.match(await message.innerText(),/absent result/);
  assert.equal(await missionButton.count(),0);
  await view(page,'compare');
  assert.equal(await search.inputValue(),'absent result');
  assert.match(await message.innerText(),/absent result/);
  assert.equal(await page.locator('.reader-budget').count(),0);
  await page.reload();
  assert.equal(await search.inputValue(),'absent result');
  await page.goBack();
  await missionButton.waitFor({state:'detached'});
  assert.equal(await currentView(page),'table');
  await page.getByRole('button', {name:'Clear filters', exact:true}).click();
  assert.equal(await search.inputValue(),'');
  await missionButton.waitFor();
}));

// Time the real input's capture phase through a second animation frame containing the expected UI.
// This includes layout and an opportunity to paint, and excludes Playwright's transport/actionability wait.
async function measure(page, selector, event, act, expected) {
  await page.evaluate(({selector,event,expected})=>{
    const element=document.querySelector(selector);
    window.readerMeasurement=null;
    element.addEventListener(event,()=>{
      const start=performance.now();
      let ready=false;
      function frame() {
        const target=document.querySelector(expected);
        const shown=Boolean(target?.getClientRects().length);
        if (ready && shown) {window.readerMeasurement=performance.now()-start;return;}
        ready=shown;
        if (performance.now()-start<10000) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    },{once:true,capture:true});
  },{selector,event,expected});
  await act();
  await page.waitForFunction(()=>window.readerMeasurement!==null,undefined,{timeout:11000});
  return page.evaluate(()=>window.readerMeasurement);
}

test('reader interaction timings at matched density',async()=>{
  const samples=[];
  for (const projects of [4,32,128]) await withPage(async page=>{
    await page.goto(new URL('?display=map#/coven',base).href);
    const el=s=>page.locator(s);
    await el('.ghostfort').first().waitFor();
    if (projects>4) {
      await el('#atlasBrowse').click();
      await el('#atlasOpenLayout').click();
      await page.getByRole('button',{name:'Simulate a Coven with '+projects+' Projects'}).click();
    }
    assert.equal(await el('.ghostfort').count(),projects);
    const choose=async(display,visible)=>{
      const selector='#reader-view-'+display;
      return measure(page,selector,'click',()=>el(selector).click(),visible);
    };
    const tableSelector='tr[data-mission] .reader-mission';
    for (let trial=1; trial<=3; trial++) {
      const openTable=await choose('table',tableSelector);
      const compact=await el('#readerSort').isVisible();
      const sortSelector=compact?'#readerSort':'[data-reader-sort="name"]';
      const sorted=await measure(page,sortSelector,compact?'change':'click',
        ()=>compact?el(sortSelector).selectOption('name'):el(sortSelector).press('Enter'),
        compact?'#readerSort':'th[aria-sort="ascending"] [data-reader-sort="name"]');
      const keys=await el(tableSelector).allTextContents();
      assert.ok(keys.length>=7);
      const names=new Intl.Collator('en',{sensitivity:'base',numeric:true});
      assert.deepEqual(keys,[...keys].sort(names.compare));
      const timeline=await choose('timeline','.reader-event');
      const compare=await choose('compare','.reader-budget .reader-value strong');
      assert.ok(await el('.reader-budget').count()>=7);
      // Return to the same initial sort before timing another trial.
      await view(page,'table'); await sortByNeeds(page);
      await view(page,'map');
      samples.push({projects,trial,openTable,sortName:sorted,openTimeline:timeline,openCompare:compare});
    }
  });
  await writeFile(timingsFile,JSON.stringify({revision,engine,version:browser.version(),viewport:{width,height},
    unit:'milliseconds from input to second matching animation frame',samples},null,2)+'\n');
});

test('workspace views align their heading, Psyche launcher and content', async () => {
  await withPage(async page => {
    await page.goto(new URL('?display=table#/coven', base).href);
    const positions = [];
    for (const display of ['table', 'timeline', 'compare']) {
      await view(page, display);
      positions.push(await page.locator('.reader-inner').evaluate(shell => {
        const bounds = selector => shell.querySelector(selector).getBoundingClientRect();
        return [bounds('#readerTitle').left, bounds('#readerTitle').top,
          bounds('.psyche-launcher').right, bounds('.reader-card').left, bounds('.reader-card').right,
          bounds('#readerSearch').left, bounds('#readerSearch').height,
          ...(shell.clientWidth >= 1000 ? [bounds('.reader-controls').height] : [])];
      }));
    }
    for (const position of positions.slice(1)) {
      position.forEach((value, index) => assert.ok(Math.abs(value - positions[0][index]) < 2,
        'Workspace alignment changed between views: ' + JSON.stringify(positions)));
    }
  });
});
