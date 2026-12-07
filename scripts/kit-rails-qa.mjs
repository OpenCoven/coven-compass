// Run beside pinned Playwright with the Compass preview URL and chromium or webkit.
// The UI kit's rails (ui/src/kit/kit-app.tsx), after shadcn's sidebar-15 block: both rails toggle from buttons that
// always sit at the ends of the workspace header; the left rail opens with a project switcher, main nav and
// collapsible projects; the right rail is a shadcn Sidebar named "Psyche Orchestration" whose header is its tabs
// (Conversations, Inbox, Familiars), with no title row; rail headers share the
// workspace header's 48px line; a closed rail leaves no column; phones open the rails as sheets that hand focus back.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {chromium, webkit} from 'playwright';

const [base, engine] = process.argv.slice(2);
const url = new URL('ui/kit.html', base).href;
const browser = await {chromium, webkit}[engine].launch();
after(() => browser.close());
const focused = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
// Focus can move a frame after the render that follows a toggle, so wait for it to arrive.
async function expectFocus(page, id, message) {
  await page.waitForFunction(id => document.activeElement?.id === id, id, {timeout: 2000})
    .catch(async () => assert.equal(await focused(page), id, message));
}

async function open(viewport) {
  const page = await browser.newPage({viewport, hasTouch: viewport.width < 768, reducedMotion: 'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.locator('header').waitFor();
  return {page, errors};
}

const toggles = page => page.evaluate(() => {
  const header = document.querySelector('header'), box = header.getBoundingClientRect();
  const buttons = [...header.querySelectorAll('button')].filter(button => button.getBoundingClientRect().width);
  return ['compass-projects-trigger', 'compass-psyche-trigger'].map(id => {
    const toggle = document.getElementById(id), rect = toggle.getBoundingClientRect();
    const neighbour = id.includes('projects') ? toggle.nextElementSibling : toggle.previousElementSibling;
    return {name: toggle.getAttribute('aria-label'), text: toggle.innerText.replace(/\d/g, '').trim(), expanded: toggle.getAttribute('aria-expanded'),
      controls: toggle.getAttribute('aria-controls'), first: buttons[0] === toggle, last: buttons.at(-1) === toggle,
      separated: neighbour?.getAttribute('data-slot') === 'separator', middle: Math.abs((rect.top + rect.bottom) / 2 - (box.top + box.bottom) / 2)};
  });
});

test('desktop rails follow sidebar-15: header toggles, switcher, collapsible projects, aligned headers', async () => {
  const {page, errors} = await open({width: 1440, height: 900});
  try {
    // Both toggles always sit at the ends of the workspace header, beside a vertical separator.
    let state = await toggles(page);
    assert.deepEqual(state.map(t => [t.name, t.text, t.expanded, t.controls]), [
      ['Toggle Projects', '', 'true', 'compass-projects'], ['Toggle Psyche', '', 'true', 'compass-psyche']], 'icon-only toggles, both rails open');
    assert.ok(state[0].first && state[1].last, 'Projects toggles from the left end of the header, Psyche from the right');
    for (const t of state) {
      assert.ok(t.separated, t.name + ' sits beside a vertical separator');
      assert.ok(t.middle <= 1, t.name + ' is centred in the header');
    }

    // Rail headers sit on the workspace header's 48px line, each with a bottom border.
    await page.locator('#compass-projects img').first().evaluate(img => img.complete ? null : new Promise(resolve => img.addEventListener('load', resolve, {once: true})));
    const headers = await page.evaluate(() => {
      const line = document.querySelector('header').getBoundingClientRect().bottom;
      const projects = document.querySelector('#compass-projects [data-slot="sidebar-header"] > div');
      const rail = document.getElementById('compass-psyche'), psyche = rail.querySelector('[data-psyche-header]');
      return [projects, psyche].map(row => {
        const box = row.getBoundingClientRect(), mark = row.querySelector('img');
        return {text: row.innerText.replace(/\d/g, '').replace(/\s+/g, ' ').trim(), bottom: box.bottom - line, height: box.height, border: getComputedStyle(row).borderBottomWidth,
          mark: mark ? mark.complete && mark.naturalWidth > 0 && new URL(mark.src).pathname : row.querySelector('svg:not(.lucide-chevron-down)') ? 'icon' : null};
      }).concat([{railText: document.getElementById('compass-projects').innerText,
        psyche: {top: psyche.getBoundingClientRect().top === rail.getBoundingClientRect().top,
          title: rail.innerText.includes('Psyche Orchestration'), name: rail.getAttribute('aria-label'),
          tabs: psyche.querySelector('[role="tablist"]').getBoundingClientRect().width / psyche.getBoundingClientRect().width}}]);
    });
    assert.deepEqual(headers.slice(0, 2).map(h => h.text), ['Coven Compass', 'Conversations Inbox Familiars']);
    for (const h of headers.slice(0, 2)) {
      assert.equal(h.bottom, 0, h.text + ': its bottom border lines up with the workspace header');
      assert.equal(h.height, 48, h.text + ': the header row is 48px');
      assert.equal(h.border, '1px', h.text + ': it has a bottom border');
    }
    assert.equal(headers[0].mark, '/icons/compass.png', 'the switcher shows the Compass mark');
    // Psyche has no title row: its tabs are its header, at the top of the rail, and its name is for assistive tech.
    const psyche = headers[2].psyche;
    assert.equal(headers[1].mark, null, 'the Psyche tab row has no mark');
    assert.ok(psyche.top, 'the tab row is the top of the Psyche rail');
    assert.equal(psyche.title, false, 'no visible Psyche Orchestration title row');
    assert.equal(psyche.name, 'Psyche Orchestration', 'the rail is named Psyche Orchestration');
    assert.ok(psyche.tabs > 0.9, 'the tabs span the row: ' + psyche.tabs);
    assert.equal(/Local simulation/.test(headers[2].railText), false, 'the Projects rail does not say Local simulation');

    // The switcher lists the projects with shortcuts and sets the breadcrumb.
    await page.getByRole('button', {name: /Coven Compass/}).click();
    const menu = page.getByRole('menu');
    await menu.waitFor();
    assert.deepEqual(await menu.getByRole('menuitem').allInnerTexts().then(items => items.map(item => item.replace(/\s+/g, ' ').trim())),
      ['psyche-build ⌘1', 'coven-cave ⌘2', 'ui ⌘3', 'brand ⌘4', 'New project']);
    await menu.getByRole('menuitem', {name: /coven-cave/}).click();
    assert.equal(await page.locator('header [data-slot="breadcrumb-page"]').innerText(), 'coven-cave', 'the switcher sets the project');
    await page.locator('#compass-projects').getByRole('button', {name: 'psyche-build', exact: true}).click();
    assert.equal(await page.locator('header [data-slot="breadcrumb-page"]').innerText(), 'psyche-build');

    // Projects are collapsible items whose missions are sub-items.
    const missions = page.locator('#compass-projects [data-sidebar="menu-sub"] a');
    assert.equal(await missions.count(), 4, 'psyche-build opens with its missions');
    const chevron = page.getByRole('button', {name: 'Missions in psyche-build'});
    assert.equal(await chevron.getAttribute('aria-expanded'), 'true');
    await chevron.click();
    assert.equal(await chevron.getAttribute('aria-expanded'), 'false');
    assert.equal(await missions.count(), 0, 'collapsing hides the missions');
    await chevron.click();
    assert.equal(await missions.count(), 4);

    // Collapsing leaves no column; focus stays on the toggle, as with shadcn's SidebarTrigger. The toggles are
    // pressed from the keyboard here: WebKit does not focus a button on click, so only a key press says where
    // focus goes.
    await page.locator('#compass-projects-trigger').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('compass-projects').inert, null, {timeout: 2000});
    await expectFocus(page, 'compass-projects-trigger');
    await page.locator('#compass-psyche-trigger').focus();
    await page.keyboard.press('Enter');
    await page.locator('#compass-psyche').waitFor({state: 'detached'});
    await expectFocus(page, 'compass-psyche-trigger');
    await page.waitForFunction(() => document.querySelector('[data-slot="sidebar-inset"]').getBoundingClientRect().width === innerWidth, null, {timeout: 2000})
      .catch(() => assert.fail('the workspace takes the full width'));
    state = await toggles(page);
    assert.deepEqual(state.map(t => [t.name, t.expanded]), [['Toggle Projects', 'false'], ['Toggle Psyche, 3 pending requests', 'false']]);

    // The keyboard reopens Psyche; ⌘B reopens Projects; Inbox in the main nav opens Psyche on its inbox.
    await page.keyboard.press('Enter');
    await page.locator('#compass-psyche').waitFor();
    await page.locator('#compass-psyche-trigger').click();
    await page.locator('#compass-psyche').waitFor({state: 'detached'});
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b');
    assert.equal(await page.locator('#compass-projects').evaluate(node => node.inert), false, '⌘B reopens Projects');
    await page.locator('#compass-projects').getByRole('button', {name: /^Inbox/}).click();
    await page.locator('#compass-psyche').waitFor();
    const selected = await page.locator('#compass-psyche').getByRole('tab', {selected: true}).innerText();
    assert.equal(selected.replace(/\d/g, '').trim(), 'Inbox', 'Inbox opens Psyche on its inbox');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}]) {
  test(`phone rails open as sheets from the header toggles and hand focus back at ${viewport.width}×${viewport.height}`, async () => {
    const {page, errors} = await open(viewport);
    try {
      for (const [toggle, close, side] of [['compass-projects-trigger', 'compass-projects-close', 'left'], ['compass-psyche-trigger', 'compass-psyche-close', 'right']]) {
        assert.ok(await page.locator('header #' + toggle).isVisible(), toggle + ' is in the header');
        await page.locator('#' + toggle).tap();
        const sheet = page.getByRole('dialog');
        await sheet.waitFor();
        assert.equal(await page.getByRole('tooltip').count(), 0, 'no tooltip pops when the sheet opens');
        assert.ok(await sheet.evaluate(node => node.contains(document.activeElement)), 'the sheet takes focus');
        const layout = await page.locator('#' + close).evaluate((button, side) => {
          const sheet = button.closest('[role="dialog"]').getBoundingClientRect(), row = button.parentElement.getBoundingClientRect(), box = button.getBoundingClientRect();
          return {row: Math.round(row.height) === 48 && row.top - sheet.top <= 1, inner: side === 'left' ? sheet.right - box.right : box.left - sheet.left};
        }, side);
        assert.ok(layout.row, close + ' sits in the sheet\'s 48px top row');
        assert.ok(layout.inner >= 0 && layout.inner <= 16, close + ' is on the inner side: ' + layout.inner + 'px');
        if (side === 'left') {
          const overlap = await sheet.evaluate(node => [...node.querySelectorAll('[data-sidebar="menu-item"]')].some(item => {
            const shown = el => el.getBoundingClientRect().width && getComputedStyle(el).opacity !== '0';
            const badges = [...item.querySelectorAll(':scope > [data-sidebar="menu-badge"]')].filter(shown).map(el => el.getBoundingClientRect());
            const actions = [...item.querySelectorAll(':scope > [data-sidebar="menu-action"]')].filter(shown).map(el => el.getBoundingClientRect());
            return badges.some(b => actions.some(a => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
          }));
          assert.equal(overlap, false, 'no row action covers a count');
        }
        await page.locator('#' + close).tap();
        await sheet.waitFor({state: 'detached'});
        await expectFocus(page, toggle, 'focus returns to the toggle');
      }
      const overlap = await page.evaluate(() => {
        const key = document.querySelector('[aria-label$="delegated agents"]').parentElement.getBoundingClientRect();
        const camera = document.querySelector('[aria-label="Camera"]').getBoundingClientRect();
        return key.left < camera.right && key.right > camera.left && key.top < camera.bottom && key.bottom > camera.top;
      });
      assert.equal(overlap, false, 'the familiar key and the camera do not overlap');
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
}
