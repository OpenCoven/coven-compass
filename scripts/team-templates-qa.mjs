// Run beside external Playwright: node team-templates-qa.mjs URL chromium|webkit
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const [url, engine] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
const cases = [
  ['Support triage', 'support-triage', 'echo'],
  ['Compare proposals', 'compare-proposals', 'astra'],
  ['Fact check', 'fact-check', 'astra'],
  ['Meeting brief', 'meeting-brief', 'echo'],
  ['Implementation plan', 'implementation-plan', 'cody'],
];
try {
  for (const width of [1440, 390]) {
    for (const [name, id, lead] of cases) {
      const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce', hasTouch: width < 500});
      try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const loc = selector => page.locator(selector);
        const clickTemplate = title => page.getByRole('button', {name: title, exact: true}).click();
        const openPicker = () => loc('#nmBrief summary').filter({hasText: 'Template'}).click();
        await page.goto(new URL('#/project/psyche-build', url).href);
        await loc(width < 500 ? '#atlasMobileMissions' : '#atlasMissions').click();
        await loc('#atlasMissionCreate').click();
        await loc('#nmName').fill('Check ' + name);
        await loc('#nmCustomize').click();
        await openPicker();
        const standardTab = page.getByRole('tab', {name: 'Standard briefs'});
        await standardTab.focus();
        await standardTab.press('ArrowRight');
        await page.getByRole('tab', {name: 'Team workflows', selected: true}).waitFor();
        assert.equal(await page.getByRole('button', {name: 'Written note', exact: true}).isVisible(), false);
        await clickTemplate(name);
        assert.equal(await loc('#nmLeads [aria-checked="true"]').getAttribute('data-k'), lead);
        const tasks = await loc('.team-preview .tp-task-name').allTextContents();
        assert.equal(new Set(tasks).size, 3);
        const aligned = await loc('.team-preview li').evaluateAll(rows => rows.every(row => {
          const task = row.querySelector('.tp-task-name').getBoundingClientRect();
          const owner = row.querySelector('.tp-owner').getBoundingClientRect();
          return task.width > 0 && task.right <= owner.left + 1 && owner.right <= innerWidth + 1;
        }));
        assert.ok(aligned, 'task names have their own readable column beside the owners');
        if (id === 'fact-check') {
          await loc('#nmLeads [data-k="charm"]').click();
          assert.equal(await loc('.team-preview li small').first().textContent(), 'Charm');
          await loc('.tp-save-copy > summary').click();
          await loc('[data-id="tp-name"]').fill('Editorial checks');
          await clickTemplate('Save as template');
          await page.getByRole('tab', {name: 'Standard briefs'}).click();
          await clickTemplate('Written note');
          await page.getByRole('tab', {name: 'Saved briefs'}).click();
          await clickTemplate('Editorial checks');
          assert.deepEqual(await loc('.team-preview .tp-task-name').allTextContents(), tasks);
        }
        await loc('#raise').click();
        await loc('#missionDetailTitle').filter({hasText: 'Check ' + name}).waitFor();
        await loc('#inspect [data-focus="edit-brief"]').click();
        await openPicker();
        assert.deepEqual(await loc('.team-preview .tp-task-name').allTextContents(), tasks);
        await loc('#raise').click();
        await loc('#missionDetailTitle').waitFor();
        await page.reload();
        const trace = await page.evaluate(() => JSON.parse(sessionStorage.getItem('coven-compass-brief-session-v1')).find(p => p.key === 'psyche-build').trace);
        const opened = trace.find(e => e.type === 'mission.opened' && e.name === 'Check ' + name);
        assert.equal(opened.brief.teamWorkflow, id);
        assert.equal(opened.brief.success.custom.length, 1);
        const entries = trace.filter(e => e.mission === opened.mission);
        const assigned = entries.filter(e => e.type === 'task.opened');
        assert.deepEqual(assigned.map(e => e.name), tasks);
        assert.equal(assigned[0].familiar, id === 'fact-check' ? 'charm' : lead);
        const agents = entries.filter(e => e.type === 'agent.spawned');
        assert.equal(new Set(agents.map(e => e.agent)).size, 6);
        for (const task of assigned) assert.equal(agents.filter(a => a.task === task.task && a.familiar === task.familiar).length, 2);
        assert.deepEqual(errors, []);
        console.log(engine, width, name, 'created, edited and reloaded');
      } finally { await page.close(); }
    }
  }
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  await page.goto(new URL('#/project/psyche-build', url).href);
  await page.locator('#launcher').click();
  const say = async text => {
    await page.locator('#say').fill(text);
    await page.locator('#send').click();
  };
  await say('Create a mission called research backlog using the Implementation plan template, Astra leads.');
  await page.waitForFunction(() => document.querySelector('#psyche').innerText.includes('Implementation plan template?'));
  await say('Yes, open it.');
  await page.waitForFunction(() => location.hash.includes('/mission/') && sessionStorage.getItem('coven-compass-brief-session-v1'));
  await page.reload();
  const events = await page.evaluate(() => JSON.parse(sessionStorage.getItem('coven-compass-brief-session-v1')).find(p => p.key === 'psyche-build').trace);
  const opened = events.find(e => e.type === 'mission.opened' && e.name === 'Research backlog');
  assert.equal(opened.brief.teamWorkflow, 'implementation-plan');
  const seats = events.filter(e => e.type === 'council.seated' && e.mission === opened.mission);
  assert.equal(seats[0].familiar, 'astra');
  console.log(engine, 'Psyche created the requested workflow with the explicit lead');
} finally { await browser.close(); }
