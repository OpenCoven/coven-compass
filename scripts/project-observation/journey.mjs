import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

function upload(name, text) {
  return {name, mimeType:'application/json', buffer:Buffer.from(text)};
}

export async function loadCaptureSteps(captures) {
  const example = JSON.parse(await readFile(new URL('../../examples/project-capture.json', import.meta.url)));
  const steps = [];
  for (const [file, state] of [['one', 'complete'], ['wrong-scope', 'denied'], ['one', 'complete'], ['revoked', 'denied'], ['repaired', 'complete']]) {
    const record = captures === '--example' ? {...example, state, project:state === 'complete' ? example.project : null}
      : JSON.parse(await readFile(path.resolve(captures, file + '.json'), 'utf8'));
    assert.equal(record.state, state);
    steps.push({file:upload(file + '.json', JSON.stringify(record)), record});
  }
  const project = steps[0].record.project;
  assert.equal(project.source, 'cave');
  assert.ok(project.ref);
  return steps;
}

async function readFileInViewer(view, step, project) {
  await view.getByLabel('Project observation file').setInputFiles(step.file);
  const status = view.getByRole('status');
  await status.getByText(step.record.observedAt, {exact:true}).waitFor();
  const text = await status.innerText();
  assert.match(text, step.record.state === 'complete' ? /complete registry read/i : /denied the read/i);
  assert.equal(text.includes(project.ref), step.record.state === 'complete');
  assert.ok(text.includes(step.record.provenance.producerRevision));
  assert.ok(text.includes(step.record.provenance.sdkRevision));
}

async function exerciseFiles(page, view, steps, standalone) {
  const project = steps[0].record.project;
  await view.getByText(/historical file is read locally/i).waitFor();
  assert.match(await view.innerText(), /JSON Lines|\.jsonl/i);
  assert.match(await view.innerText(), /operator-supplied.*Mission, attempt and Castle data are unavailable/i);
  const picker = view.getByLabel('Project observation file');
  const status = view.getByRole('status');
  await readFileInViewer(view, steps[0], project);
  assert.equal(await picker.evaluate(input => input.files[0].name), steps[0].file.name);
  const before = await status.innerText();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), picker.press('Enter')]);
  await chooser.setFiles([]);
  assert.equal(await status.innerText(), before, 'empty chooser result preserves the previous read');
  for (const step of steps.slice(1)) {
    await readFileInViewer(view, step, project);
    if (standalone) {
      const projection = await page.evaluate(() => window.CovenProjection.current().read());
      assert.equal(projection.complete, step.record.state === 'complete');
      assert.equal(projection.freshness.observedAt, step.record.observedAt);
      assert.deepEqual(projection.projects.map(row => row.reference), step.record.project ? [project] : []);
    }
  }
  const replay = await readFile(new URL('../../tests/recordings/mission-history.jsonl', import.meta.url), 'utf8');
  for (const invalid of [upload('invalid.json', '{'), upload('mission-history.jsonl', replay)]) {
    await picker.evaluate(input => input.addEventListener('change', () => {
      input.dataset.atReplacement = input.closest('.capture-view').querySelector('[role=status]').textContent;
    }, {once:true}));
    await picker.setInputFiles(invalid);
    assert.equal(await picker.getAttribute('data-at-replacement'), 'Reading observation…');
    await status.getByText(/Invalid observation file/).waitFor();
    assert.ok(!(await view.innerText()).includes(project.ref));
    await readFileInViewer(view, steps[0], project);
  }
}

async function exerciseMap(page, viewport, url, steps) {
  const project = steps[0].record.project;
  await page.goto(url.href);
  const browse = page.getByRole('button', {name:'Browse Projects'});
  const capture = page.getByRole('button', {name:'Open Project capture'});
  const dialog = page.getByRole('dialog', {name:'Project capture'});
  await browse.press('Enter');
  await capture.press('Enter');
  await readFileInViewer(dialog, steps[0], project);
  assert.equal(await page.evaluate(() => window.CovenProjection.current().kind), 'simulation');
  await dialog.getByRole('button', {name:'Return to map'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.ok(await browse.evaluate(el => el === document.activeElement));
  await browse.click();
  await page.getByRole('searchbox', {name:'Search projects or missions'}).fill('readiness');
  await page.locator('.atlas-search-mission').filter({hasText:'Review readiness'}).click();
  if (viewport.width < 1100) await page.getByRole('button', {name:'Show card',exact:true}).click();
  const missionUrl = page.url();
  assert.match(missionUrl, /project\/psyche-build\/mission\/m-1/);
  const titleSelector = viewport.width < 1100 ? '#missionSummaryTitle' : '#missionDetailTitle';
  const title = page.locator(titleSelector);
  // The inspector redraws its title now and then, keeping focus on the new one. Find the title and compare it with
  // the focused element in one step: a locator found first and compared later can hold the title a redraw replaced.
  const titleFocused = () => page.evaluate(selector => document.activeElement === document.querySelector(selector), titleSelector);
  await title.waitFor();
  await title.focus();
  await browse.click();
  await capture.click();
  await exerciseFiles(page, dialog, steps, false);
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  assert.equal(page.url(), missionUrl);
  assert.ok(await titleFocused(), 'return focus to mission');
  await page.goForward();
  await dialog.waitFor();
  assert.ok(!(await dialog.innerText()).includes(project.ref), 'Forward clears the previous Project');
  assert.equal(await dialog.getByLabel('Project observation file').evaluate(input => input.files.length), 0, 'Forward reopens an empty picker');
  await dialog.getByRole('button', {name:'Return to map'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.ok(await titleFocused(), 'explicit return restores mission focus');
  await page.goForward();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(page.url(), missionUrl);
  assert.ok(await titleFocused(), 'Escape restores mission focus');
  if (viewport.width < 1100) await page.getByRole('button', {name:'Open details', exact:true}).click();
  await page.locator('#missionDetailTitle').waitFor();
  const back = page.getByRole('button', {name:'Back to search results'});
  assert.equal(await back.count(), 1, 'the mission inspector must remember the originating Projects search');
  await back.click();
  const search = page.getByRole('searchbox', {name:'Search projects or missions'});
  await search.waitFor();
  assert.equal(await search.inputValue(), 'readiness');
  const result = page.locator('.atlas-search-mission[data-project="psyche-build"][data-mission="m-1"]');
  assert.ok(await result.evaluate(el => el === document.activeElement), 'return focus to the original search result');
}

export const viewports = {
  '1440x900': {width:1440, height:900},
  '390x844': {width:390, height:844},
  '740x360': {width:740, height:360},
};

export async function exerciseCapture(browser, viewport, url, steps) {
  const page = await browser.newPage({viewport});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await exerciseMap(page, viewport, url, steps);
    await page.goto(new URL('?source=observation', url).href);
    await exerciseFiles(page, page.getByRole('main'), steps, true);
    await page.getByRole('link', {name:'Return to simulation'}).click();
    await page.getByRole('button', {name:'Browse Projects'}).waitFor();
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), browser.version(), viewport.width, viewport.height, 'map, mission, search return, recovery and direct entry passed');
  } finally {
    await page.close();
  }
}
