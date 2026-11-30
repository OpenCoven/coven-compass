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

const steps = [];
for (const [file, state] of [['one', 'complete'], ['wrong-scope', 'denied'], ['one', 'complete'], ['revoked', 'denied'], ['repaired', 'complete']]) {
  const filename = path.resolve(captures, file + '.json');
  const record = JSON.parse(await readFile(filename, 'utf8'));
  assert.equal(record.state, state);
  steps.push({filename, record});
}
const project = steps[0].record.project;
assert.equal(project.source, 'cave');
assert.ok(project.ref);
verifyServed();
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const viewport of [{width:1440,height:900}, {width:390,height:844}]) {
      const page = await browser.newPage({viewport});
      page.setDefaultTimeout(5000);
      await page.goto(new URL('?source=observation', url).href);
      const picker = page.getByLabel('Project observation file');
      const historical = page.getByText(/historical file is read locally/i);
      await historical.waitFor();
      for (const {filename, record} of steps) {
        await picker.setInputFiles(filename);
        const status = page.getByRole('status').filter({hasText:record.observedAt});
        await status.waitFor();
        const text = await status.innerText();
        const present = record.state === 'complete';
        assert.match(text, present ? /complete registry read/i : /denied the read/i);
        assert.equal((await page.locator('body').innerText()).includes(project.ref), present);
        assert.ok(await historical.isVisible());
        const projection = await page.evaluate(() => window.CovenProjection.current().read());
        assert.equal(projection.complete, present);
        assert.equal(projection.freshness.observedAt, record.observedAt);
        assert.deepEqual(projection.projects.map(row => row.reference), present ? [project] : []);
      }
      console.log(engine.name(), browser.version(), viewport.width, viewport.height, 'capture sequence passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
verifyServed();
