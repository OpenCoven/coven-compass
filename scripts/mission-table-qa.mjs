// Run beside pinned Playwright. Pass the Compass preview URL, engine and screenshots directory.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {join} from 'node:path';
import {chromium, webkit} from 'playwright';

const [base, engine, shots] = process.argv.slice(2);
const browser = await ({chromium, webkit})[engine].launch();
after(() => browser.close());
const clock = Date.parse('2026-11-28T12:00:00Z');
const route = path => new URL(path, base).href;
const recording = events => ({
  name: 'triage.jsonl', mimeType: 'text/plain',
  buffer: Buffer.from(events.map(event => JSON.stringify(event)).join('\n')),
});
const row = (page, id) => page.locator('.reader-table tbody tr[data-project="psyche-build"][data-mission="' + id + '"]');
const focused = locator => locator.evaluate(el => el === document.activeElement);
const activate = async (control, touch) => {
  if (touch) await control.tap();
  else await control.press('Enter');
};
async function usePage(viewport, run) {
  const page = await browser.newPage({viewport, hasTouch: viewport.width < 1000, reducedMotion: 'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date(clock));
  page.setDefaultTimeout(7500);
  try {
    await run(page);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(page.url(), await page.locator(':focus').evaluateAll(nodes => nodes.map(n => n.outerHTML.slice(0, 220))));
    if (shots) await page.screenshot({path: join(shots, 'failure-' + viewport.width + '-' + Date.now() + '.png')}).catch(() => {});
    throw error;
  } finally { await page.close(); }
}

for (const viewport of [{width:1440,height:900}, {width:320,height:640}, {width:667,height:375}]) {
  test('triage, filters and exit focus at ' + viewport.width, async () => usePage(viewport, async page => {
    const touch = viewport.width < 1000;
    const el = selector => page.locator(selector);
    await page.goto(route('?display=table#/coven'));
    const request = row(page, 'm-1').getByRole('button', {name:/Review 2/});
    await request.waitFor();
    assert.equal(await el('#readerTitle').innerText(), 'Missions');
    assert.equal(await el('.reader-count').innerText(), 'Coven · 7 missions');
    assert.match(await row(page, 'm-1').innerText(), /Write outside its locations/);
    assert.ok(await row(page, 'm-1').locator('th[scope="row"]').count());
    if (shots) await page.screenshot({path: join(shots, 'after-' + viewport.width + 'x' + viewport.height + '.png')});
    const attention = el('.reader-attention').getByRole('button', {name:/Needs attention/});
    await activate(attention, touch);
    assert.equal(await el('.reader-table tbody tr').count(), Number(await attention.locator('span').innerText()));
    assert.equal(await attention.getAttribute('aria-pressed'), 'true');

    assert.ok(await el('.reader-pager').isHidden());
    assert.equal(await el('.reader-table thead th').nth(1).getAttribute('data-field'), 'needs');
    const filters = el('.reader-filter-toggle');
    if (await filters.isVisible()) {
      assert.ok(await el('.reader-filters').isHidden());
      await activate(filters, touch);
    }
    const picker = el('.reader-project-filter > summary');
    await activate(picker, touch);
    const lookup = el('.reader-filter-panel input');
    await lookup.fill('psyche');
    await lookup.press('ArrowDown');
    assert.ok(await focused(el('.reader-filter-choices button')));
    await page.keyboard.press('Enter');
    assert.equal(await picker.evaluate(n => n.parentElement.open), false);
    await el('#readerLeadFilter').selectOption('astra');
    await el('#readerStateFilter').selectOption('needsYou');
    assert.equal(await el('.reader-table tbody tr').count(), 2);
    assert.equal(await el('.reader-filter-chips button').count(), 3);
    assert.equal(await el('.reader-filter-chips').getByRole('button', {name:'Remove Lead filter: Astra'}).count(), 1);
    assert.ok(await el('#readerScroll').evaluate(n => n.scrollWidth <= n.clientWidth + 1));

    if (await filters.isVisible()) {
      assert.match(await filters.innerText(), /3/);
      await activate(filters, touch);
      assert.ok(await el('.reader-filter-chips button').first().isVisible());
    }
    const details = row(page, 'm-1').locator('summary');
    if (viewport.width === 320) assert.ok(await details.isVisible());
    if (await details.isVisible()) {
      await details.waitFor();
      await activate(details, true);
      assert.match(await row(page, 'm-1').innerText(), /psyche-build.*Astra/s);
      assert.ok(await row(page, 'm-1').locator('summary + dl svg').count());
    } else {
      assert.ok(await row(page, 'm-1').locator('[data-field="lead"] svg').isVisible());
      assert.equal(await el('thead [aria-sort]').getAttribute('aria-sort'), 'descending');
    }
    const before = page.url();
    await activate(request, touch);
    const queue = el('#reviewQueue[open]');
    await queue.waitFor();
    assert.equal(await el('#queueHeading').innerText(), 'Review readiness');
    assert.equal(await queue.locator('.queue-row').count(), 2);
    assert.ok((await queue.locator('.queue-row').evaluateAll(rows =>
      rows.every(item => item.getAttribute('aria-label').includes('psyche-build, Review readiness')))));
    if (touch) await page.touchscreen.tap(2, 2);
    else await page.keyboard.press('Escape');
    await queue.waitFor({state:'hidden'});
    assert.ok(await focused(request));
    assert.equal(page.url(), before);

    const title = row(page, 'm-1').locator('.reader-mission');
    await activate(title, touch);
    await el('#missionDetailTitle').filter({hasText:'Review readiness'}).waitFor();
    await activate(el('#inspect [data-focus="close-details"]'), touch);
    await el('#inspect').waitFor({state:'hidden'});
    assert.ok(await focused(title));
    assert.equal(await el('.reader-filter-chips button').count(), 3);
    await el('#readerSearch').fill('no mission matches this');
    assert.match(await el('.reader-empty').innerText(), /No matching missions/);
    await el('.reader-empty').getByRole('button', {name:'Clear filters'}).click();
    assert.ok(await focused(el('#readerSearch')));
    assert.equal(await el('.reader-table tbody tr').count(), 7);
    if (viewport.width === 320) {
      const single = row(page, 'm-2').locator('.reader-request');
      await single.tap();
      await el('#queueDetail').waitFor();
      await page.touchscreen.tap(2, 2);
      await queue.waitFor({state:'hidden'});
      assert.ok(await focused(single));
    }
  }));
}

test('128 missions paginate deterministically and retain page, scroll and focus through inspection', async () => {
  await usePage({width:1440,height:900}, async page => {
    await page.goto(route('?display=table#/project/psyche-build'));
    const t = clock - 600000;
    const long = 'Forecast verification and publication readiness for the cross project evidence dossier';
    const missions = Array.from({length:128}, (_, i) => ({
      t:t + i, type:'mission.opened', mission:'m' + String(i).padStart(3, '0'),
      name: i === 28 ? long : 'Release check ' + String(i).padStart(3, '0'),
    }));
    await page.locator('#traceFile').setInputFiles(recording(missions));
    const frame = page.locator('#readerScroll'), range = page.locator('.reader-pager > span');
    await range.getByText('Showing 1–25 of 128 missions').waitFor();
    const rowKeys = () => page.locator('.reader-table tbody tr').evaluateAll(rows => rows.map(el => el.dataset.mission));
    assert.deepEqual(await rowKeys(), missions.slice(0, 25).map(m => m.mission));
    await frame.evaluate(el => { el.scrollTop = 700; });
    assert.ok(await page.locator('.reader-table th[data-field="name"]').first().evaluate(el =>
      el.getBoundingClientRect().top >= document.getElementById('readerScroll').getBoundingClientRect().top - 1));
    await page.getByRole('button', {name:'Next', exact:true}).press('Enter');
    assert.equal(await range.innerText(), 'Showing 26–50 of 128 missions');
    assert.deepEqual(await rowKeys(), missions.slice(25, 50).map(m => m.mission));
    assert.ok(await focused(row(page, 'm025').locator('.reader-mission')));

    const title = row(page, 'm028').locator('.reader-mission');
    await title.scrollIntoViewIfNeeded();
    const scroll = await frame.evaluate(el => el.scrollTop);
    const moment = new URL(page.url()).searchParams.get('at');
    await title.press('Enter');
    await page.locator('#missionDetailTitle').filter({hasText:long}).waitFor();
    assert.equal(await range.innerText(), 'Showing 26–50 of 128 missions');
    assert.ok(await frame.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(new URL(page.url()).searchParams.get('at'), moment);
    await page.locator('#inspect [data-focus="close-details"]').press('Enter');
    await page.locator('#inspect').waitFor({state:'hidden'});
    assert.ok(await focused(title));
    assert.equal(await frame.evaluate(el => el.scrollTop), scroll);
    await page.setViewportSize({width:320,height:640});
    await page.locator('#app').evaluate(el => el.style.setProperty('--fs', '1.35'));
    await page.locator('#readerSort').waitFor();
    const requestsHeader = page.locator('[data-reader-sort="needs"]');
    assert.equal(await requestsHeader.evaluate(el => {
      const label = document.createRange();
      label.selectNodeContents(el);
      return label.getClientRects().length;
    }), 1, 'Requests stays whole at maximum text size');
    assert.equal(await title.innerText(), long);
    assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).hyphens === 'none'));
    assert.ok(await frame.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (shots) await page.screenshot({path:join(shots, 'dense-320-large-type.png')});
  });
});

test('cap, uncertainty and replayed requests remain grounded in the selected recording', async () => {
  await usePage({width:1440,height:900}, async page => {
    await page.goto(route('?display=table#/project/psyche-build'));
    const t = clock - 100000;
    const trace = [
      {t, type:'mission.opened', mission:'check', name:'Check limit', brief:{atMost:{usd:4}}},
      {t, type:'mission.opened', mission:'over', name:'Over cap', brief:{atMost:{usd:4}}},
      {t, type:'mission.opened', mission:'unknown', name:'Unknown usage', brief:{atMost:{usd:4}}},
      {t, type:'mission.opened', mission:'unset', name:'Uncapped work'},
      {t:t+10000,type:'mission.progress',mission:'check',usd:4},
      {t:t+10000,type:'mission.progress',mission:'over',usd:5},
      {t:t+20000,type:'gate.requested',mission:'check',ask:'approve',title:'Review the cap',familiar:'cody'},
      {t:t+25000,type:'mission.paused',mission:'unset',reason:'you'},
      {t:t+50000,type:'gate.resolved',ask:'approve',decision:'allowed_once'},
    ];
    const input = page.locator('#traceFile');
    await input.setInputFiles(recording(trace));
    const pressure = id => row(page, id).locator('[data-field="nearest"]');
    await pressure('check').getByText('100%', {exact:true}).waitFor();
    assert.doesNotMatch(await pressure('check').innerText(), /Over limit/);
    assert.match(await pressure('over').innerText(), /125%.*Over limit/s);
    assert.equal(await pressure('unknown').innerText(), 'Unknown');
    assert.equal(await pressure('unset').innerText(), 'No limit');
    const cap = await pressure('check').locator('.reader-pressure-track').evaluate(el => el.style.getPropertyValue('--cap'));
    assert.equal(cap, await pressure('over').locator('.reader-pressure-track').evaluate(el => el.style.getPropertyValue('--cap')));
    assert.equal(await row(page, 'check').locator('[data-field="needs"]').innerText(), 'None');
    const seek = async value => page.locator('#scrub').evaluate((el, v) => {
      el.value = String(v); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true}));
    }, value);
    await seek(700);
    const attention = page.getByRole('button', {name:/^Needs attention/});
    await attention.click();
    assert.equal(await row(page, 'check').locator('.reader-request').innerText(), 'Review 1');
    assert.match(await row(page, 'unset').innerText(), /Paused by you/);
    assert.equal(await attention.locator('span').innerText(), '2');
    const request = row(page, 'check').locator('.reader-request');
    const before = new URL(page.url()).searchParams.get('at');
    await request.press('Enter');
    await page.locator('#reviewQueue[open]').getByRole('button', {name:'Inspect opening event'}).click();
    await page.locator('#missionHistory[open]').waitFor();
    await page.locator('#historyClose').click();
    await page.locator('#reviewQueue[open]').waitFor();
    await page.locator('#queueClose').click();
    await page.locator('#reviewQueue').waitFor({state:'hidden'});
    assert.ok(await focused(request));
    assert.equal(new URL(page.url()).searchParams.get('at'), before);
    await seek(1000);
    await row(page, 'check').waitFor({state:'hidden'});
    assert.equal(await attention.locator('span').innerText(), '1');
    await page.getByRole('button', {name:'All missions',exact:true}).click();
    assert.equal(await row(page, 'check').locator('[data-field="needs"]').innerText(), 'None');
    await input.setInputFiles(recording(trace.concat({t:t+60000,type:'unknown.vendor.event'})));
    await row(page, 'check').getByText('Unknown', {exact:true}).waitFor();
    assert.equal(await pressure('unset').innerText(), 'Unknown');
    await page.goto(route('?display=table#/project/brand'));
    await page.getByRole('button', {name:'View all Projects'}).click();
    assert.match(await page.locator('.reader-count').innerText(), /^Coven ·/);
    const unavailable = new URL(route('?display=table#/project/psyche-build'));
    unavailable.searchParams.set('at', JSON.stringify(['psyche-build',9999,0]));
    await page.goto(unavailable.href);
    await page.locator('#recordingPrompt[open]').waitFor();
    assert.equal(await page.locator('.reader-table tbody tr').count(), 0);
    assert.match(await page.locator('.reader-empty').textContent(), /Recording unavailable/);
  });
});

test('Project search narrows a large Coven and opens a matching filter', async () => {
  await usePage({width:1440,height:900}, async page => {
    await page.goto(route('?display=table#/coven'));
    await page.locator('#atlasBrowse').click();
    await page.locator('#atlasOpenLayout').click();
    await page.locator('[data-total="128"]').click();
    await page.locator('#atlasSidebar').waitFor({state:'hidden'});
    const picker = page.locator('.reader-project-filter');
    await picker.locator('summary').press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.reader-filter-choices button').length === 129);
    const last = await picker.locator('.reader-filter-choices button').last().innerText();
    const search = picker.getByRole('searchbox', {name:'Find a Project'});
    await search.fill(last);
    await picker.getByRole('button', {name:last, exact:true}).press('Enter');
    assert.equal(new URL(page.url()).searchParams.get('missionProject'), last);
    const projects = await page.locator('.reader-table tbody tr').evaluateAll(rows => rows.map(el => el.dataset.project));
    assert.ok(projects.length && projects.every(project => project === last));
  });
});

const permutationSizes = [
  {width:320, height:640}, {width:667, height:375},
  {width:820, height:940}, {width:1440, height:900},
];
for (const viewport of permutationSizes) {
  for (const scope of ['Coven', 'Project']) {
    for (const source of ['sample', 'recording']) {
      test(scope + ' ' + source + ' triage across reader views at ' + viewport.width, async () => usePage(viewport, async page => {
        const touch = viewport.width < 1000;
        const tab = name => page.getByRole('tablist', {name:'Workspace view'}).getByRole('tab', {name, exact:true});
        const changeView = name => activate(tab(name), touch);
        const workspace = page.locator('#readerWorkspace');
        const scroll = page.locator('#readerScroll');
        const search = page.locator('#readerSearch');
        const layoutFits = () => scroll.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
        const t = clock - 60000;
        const sourceId = source === 'sample' ? 'm-1' : 'permutation';
        const title = source === 'sample' ? 'Review readiness' : 'Permutation mission';
        const reason = source === 'sample' ? 'Write outside its locations' : 'Check permutation evidence';
        if (source === 'sample') {
          await page.goto(route('?display=table#/' + (scope === 'Coven' ? 'coven' : 'project/psyche-build')));
        } else {
          await page.goto(route('?display=table#/project/psyche-build'));
          await page.locator('#traceFile').setInputFiles(recording([
            {t, type:'mission.opened', mission:sourceId, name:title, brief:{atMost:{usd:4}}},
            {t, type:'mission.opened', mission:'planned', name:'Queued work'},
            {t, type:'mission.opened', mission:'active', name:'Ongoing work'},
            {t, type:'mission.opened', mission:'stalled', name:'Waiting work'},
            {t, type:'mission.opened', mission:'sealed', name:'Completed work', brief:{atLeast:{tests:1}}},
            {t, type:'mission.opened', mission:'broken', name:'Stopped work'},
            {t:t+1000, type:'council.seated', mission:sourceId, familiar:'astra'},
            {t:t+1000, type:'council.seated', mission:'active', familiar:'cody'},
            {t:t+1000, type:'council.seated', mission:'stalled', familiar:'echo'},
            {t:t+2000, type:'mission.progress', mission:sourceId, usd:5},
            {t:t+2000, type:'mission.progress', mission:'sealed', tests:1},
            {t:t+2000, type:'agent.spawned', mission:'active', agent:'active-agent', familiar:'cody'},
            {t:t+2000, type:'agent.spawned', mission:'stalled', agent:'stalled-agent', familiar:'echo'},
            {t:t+3000, type:'gate.requested', mission:sourceId, ask:'permutation-ask', title:reason, familiar:'astra'},
            {t:t+3000, type:'mission.paused', mission:'stalled', reason:'you'},
            {t:t+3000, type:'mission.paused', mission:'broken', reason:'limit'},
          ]));
          await row(page, sourceId).waitFor();
          if (scope === 'Coven') {
            const overview = page.locator('#atlasMobileMap').filter({visible:true}).or(page.locator('#atlasOverview').filter({visible:true}));
            await activate(overview.first(), touch);
          }
        }
        const current = row(page, sourceId);
        const recordedRows = workspace.locator('.reader-table tbody tr[data-project="psyche-build"]');
        await current.waitFor();
        assert.match(await page.locator('.reader-count').innerText(), scope === 'Coven' ? /^Coven ·/ : /^psyche-build ·/);
        assert.ok(await layoutFits());
        assert.equal(await current.locator('.reader-mission').innerText(), title);

        if (source === 'recording') {
          const toggle = workspace.locator('.reader-filter-toggle');
          if (await toggle.isVisible()) await activate(toggle, touch);
          const states = workspace.locator('#readerStateFilter');
          for (const [id, label] of [
            ['planned', 'Planned'], ['active', 'Active'], ['stalled', 'Stalled'],
            ['sealed', 'Sealed'], ['broken', 'Broken'], ['needsYou', 'Needs you'],
          ]) {
            await states.selectOption(id);
            assert.equal(await recordedRows.count(), 1);
            assert.equal(await recordedRows.getAttribute('data-mission'), id === 'needsYou' ? sourceId : id);
            const labels = await workspace.locator('.reader-table tbody .reader-state').allTextContents();
            assert.ok(labels.every(text => text === label));
          }
          await states.selectOption('');
          if (await toggle.isVisible()) await activate(toggle, touch);
        }

        // The reason visible underneath a title is also a search term.
        await search.fill(reason);
        assert.equal(await workspace.locator('.reader-table tbody tr').count(), 1);
        await search.fill('');
        await activate(workspace.getByRole('button', {name:/^Needs attention/}), touch);
        assert.ok(await current.isVisible());
        if (source === 'recording') {
          assert.deepEqual(await recordedRows.evaluateAll(rows =>
            rows.map(row => row.dataset.mission).sort()), ['broken', sourceId, 'stalled']);
          const details = current.locator('summary');
          if (await details.isVisible()) await activate(details, touch);
          assert.ok(await current.getByText('125%', {exact:true}).filter({visible:true}).isVisible());
        }
        const request = current.locator('.reader-request');
        await activate(request, touch);
        const dialog = page.locator('#reviewQueue');
        await dialog.waitFor();
        assert.equal(await dialog.locator('#queueHeading').innerText(), source === 'recording' ? reason : title);
        const inbox = await dialog.innerText();
        assert.ok(inbox.includes(reason));
        if (source === 'recording') assert.ok(inbox.includes(title) && inbox.includes('psyche-build'));
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.ok(await focused(request));

        await changeView('Timeline');
        await workspace.locator('.reader-event').first().waitFor();
        assert.ok(await layoutFits());
        await changeView('Compare');
        await workspace.locator('.reader-budget').first().waitFor();
        assert.ok(await layoutFits());
        await changeView('Map');
        assert.ok(await workspace.isHidden());
        await changeView('Table');
        await current.waitFor();
        assert.equal(await workspace.getByRole('button', {name:/^Needs attention/}).getAttribute('aria-pressed'), 'true');
        await activate(current.locator('.reader-mission'), touch);
        await page.locator('#missionDetailTitle').filter({hasText:title}).waitFor();
        assert.ok(await layoutFits());
        await activate(page.locator('#inspect [data-focus="close-details"]'), touch);
        assert.ok(await focused(current.locator('.reader-mission')));
      }));
    }
  }
}

test('a Coven Project filter stays with Coven when changing scope', async () => {
  await usePage({width:1440,height:900}, async page => {
    await page.goto(route('?display=table&missionProject=coven-cave#/coven'));
    assert.match(await page.locator('.reader-count').innerText(), /^Coven · 2 missions$/);
    await page.locator('#atlasProject').click();
    assert.match(await page.locator('.reader-count').innerText(), /^psyche-build · 4 missions$/);
    await row(page, 'm-1').waitFor();
    assert.equal(await page.locator('.reader-project-filter').isVisible(), false);
    await page.locator('#atlasOverview').click();
    assert.match(await page.locator('.reader-count').innerText(), /^Coven · 2 missions$/);
    assert.equal(await page.locator('.reader-filter-chips button').innerText(), 'Project · coven-cave ×');
  });
});


test('resizing the table preserves the equivalent keyboard control and row disclosure', async () => {
  await usePage({width:1440,height:900}, async page => {
    await page.goto(route('?display=table#/coven'));
    const projectSort = page.locator('[data-reader-sort="project"]');
    await projectSort.press('Enter');
    await page.setViewportSize({width:320,height:640});
    const compactSort = page.locator('#readerSort');
    await compactSort.waitFor();
    assert.equal(await compactSort.inputValue(), 'project');
    assert.ok(await focused(compactSort));
    await page.locator('#readerDirection').press('Enter');
    assert.match(await page.locator('#readerDirection').getAttribute('aria-label'), /ascending/);
    await page.setViewportSize({width:1440,height:900});
    await projectSort.waitFor();
    assert.ok(await focused(projectSort));
    assert.equal(await projectSort.locator('..').getAttribute('aria-sort'), 'descending');
    await page.setViewportSize({width:320,height:640});
    const summary = row(page, 'm-1').locator('summary');
    await summary.press('Enter');
    assert.ok(await summary.evaluate(el => el.parentElement.open));
    await page.setViewportSize({width:1440,height:900});
    await summary.waitFor({state:'detached'});
    assert.ok(await focused(row(page, 'm-1').locator('.reader-mission')));
    await page.setViewportSize({width:320,height:640});
    await summary.waitFor();
    assert.ok(await summary.evaluate(el => el.parentElement.open));
  });
});
