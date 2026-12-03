// Run beside external Playwright: PREVIEW_URL chromium|webkit WIDTHxHEIGHT CHECKOUT_JOURNEY_MODULE.
import {chromium, webkit} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [preview, engine, size, journey] = process.argv.slice(2);
const {exerciseCapture, loadCaptureSteps, viewports} = await import(pathToFileURL(resolve(journey)));
const viewport = viewports[size];
if (!viewport) throw Error('Unknown capture viewport: ' + size);
const steps = await loadCaptureSteps('--example');
const browser = await ({chromium, webkit})[engine].launch();
try {
  await exerciseCapture(browser, viewport, new URL(preview), steps);
} finally {
  await browser.close();
}
