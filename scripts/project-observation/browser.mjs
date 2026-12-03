// Exercise real redacted files in the normal viewer using an external Playwright install.
import {execFileSync} from 'node:child_process';
import {exerciseCapture, loadCaptureSteps, viewports} from './journey.mjs';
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

const steps = await loadCaptureSteps(captures);
verifyServed();
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const viewport of Object.values(viewports)) await exerciseCapture(browser, viewport, url, steps);
  } finally {
    await browser.close();
  }
}
verifyServed();
