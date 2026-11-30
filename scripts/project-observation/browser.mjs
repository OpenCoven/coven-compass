// Exercise real redacted files in the normal viewer using an external Playwright install.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const [preview, captures, playwrightInstall] = process.argv.slice(2);
if (!preview || !captures || !playwrightInstall) {
  throw new Error('Usage: node scripts/project-observation/browser.mjs PREVIEW_URL CAPTURES_DIR PLAYWRIGHT_DIR');
}
const root = fileURLToPath(new URL('../../', import.meta.url));
const url = new URL(preview);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw Error('Use a loopback preview for the pilot captures');
const {chromium, webkit} = createRequire(path.resolve(playwrightInstall, 'package.json'))('playwright');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'}).trim();
function verifyServed() {
  execFileSync(process.execPath, ['scripts/verify-served.mjs', url.href, revision], {cwd:root, stdio:'inherit'});
}

const example = JSON.parse(await readFile(new URL('../../examples/project-capture.json', import.meta.url)));
function upload(name, text) {
  return {name, mimeType:'application/json', buffer:Buffer.from(text)};
}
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

async function readFileInViewer(view, step) {
  await view.getByLabel('Project observation file').setInputFiles(step.file);
  const status = view.getByRole('status');
  await status.getByText(step.record.observedAt, {exact:true}).waitFor();
  const text = await status.innerText();
  assert.match(text, step.record.state === 'complete' ? /complete registry read/i : /denied the read/i);
  assert.equal(text.includes(project.ref), step.record.state === 'complete');
  assert.ok(text.includes(step.record.provenance.producerRevision));
  assert.ok(text.includes(step.record.provenance.sdkRevision));
}

async function exerciseFiles(page, view, standalone) {
  await view.getByText(/historical file is read locally/i).waitFor();
  assert.match(await view.innerText(), /JSON Lines|\.jsonl/i);
  assert.match(await view.innerText(), /operator-supplied.*Mission, attempt and Castle data are unavailable/i);
  const picker = view.getByLabel('Project observation file');
  const status = view.getByRole('status');
  await readFileInViewer(view, steps[0]);
  assert.equal(await picker.evaluate(input => input.files[0].name), steps[0].file.name);
  const before = await status.innerText();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), picker.press('Enter')]);
  await chooser.setFiles([]);
  assert.equal(await status.innerText(), before, 'empty chooser result preserves the previous read');
  for (const step of steps.slice(1)) {
    await readFileInViewer(view, step);
    if (standalone) {
      const projection = await page.evaluate(() => window.CovenProjection.current().read());
      assert.equal(projection.complete, step.record.state === 'complete');
      assert.equal(projection.freshness.observedAt, step.record.observedAt);
      assert.deepEqual(projection.projects.map(row => row.reference), step.record.project ? [project] : []);
    }
  }
  await picker.evaluate(input => input.addEventListener('change', () => {
    input.dataset.atReplacement = input.closest('.capture-view').querySelector('[role=status]').textContent;
  }, {once:true}));
  await picker.setInputFiles(upload('invalid.json', '{'));
  assert.equal(await picker.getAttribute('data-at-replacement'), 'Reading observation…');
  await status.getByText(/Invalid observation file/).waitFor();
  assert.ok(!(await view.innerText()).includes(project.ref));
  await readFileInViewer(view, steps[0]);
}

async function exerciseMap(page, viewport) {
  await page.goto(url.href);
  const browse = page.getByRole('button', {name:'Browse Projects'});
  const capture = page.getByRole('button', {name:'Open Project capture'});
  const dialog = page.getByRole('dialog', {name:'Project capture'});
  await browse.press('Enter');
  await capture.press('Enter');
  await exerciseFiles(page, dialog, false);
  assert.equal(await page.evaluate(() => window.CovenProjection.current().kind), 'simulation');
  await dialog.getByRole('button', {name:'Return to map'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.ok(await browse.evaluate(el => el === document.activeElement));
  await browse.click();
  await page.getByRole('searchbox', {name:'Search projects or missions'}).fill('Review readiness');
  await page.locator('.atlas-search-mission').filter({hasText:'Review readiness'}).click();
  if (viewport.width < 1100) await page.getByRole('button', {name:'Show card',exact:true}).click();
  const missionUrl = page.url();
  assert.match(missionUrl, /project\/psyche-build\/mission\/m-1/);
  const title = page.locator(viewport.width < 1100 ? '#missionSummaryTitle' : '#missionDetailTitle');
  await title.waitFor();
  await title.focus();
  await browse.click();
  await capture.click();
  await readFileInViewer(dialog, steps[0]);
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  assert.equal(page.url(), missionUrl);
  assert.ok(await title.evaluate(el => el === document.activeElement), 'return focus to mission');
  await page.goForward();
  await dialog.waitFor();
  assert.ok(!(await dialog.innerText()).includes(project.ref), 'Forward reopens an empty picker');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(page.url(), missionUrl);
}

verifyServed();
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const viewport of [{width:1440,height:900}, {width:390,height:844}, {width:740,height:360}]) {
      const page = await browser.newPage({viewport});
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await exerciseMap(page, viewport);
      await page.goto(new URL('?source=observation', url).href);
      await exerciseFiles(page, page.getByRole('main'), true);
      await page.getByRole('link', {name:'Return to simulation'}).click();
      await page.getByRole('button', {name:'Browse Projects'}).waitFor();
      assert.deepEqual(errors, []);
      console.log(engine.name(), browser.version(), viewport.width, viewport.height, 'map, mission, recovery and direct entry passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
verifyServed();
