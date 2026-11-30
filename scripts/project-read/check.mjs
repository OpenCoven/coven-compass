// Runs inside the disposable consumer so this import resolves the installed tarball.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {CaveClient, isCaveClientError} from '@opencoven/cave-client';

const root = process.argv[2];
const {fromProjectsList, describe} = createRequire(import.meta.url)(join(root, 'dist/projection-source.js'));
const [first, last] = JSON.parse(readFileSync(join(root, 'scripts/project-read/cave-pages.json'), 'utf8'));
const next = first.cursor.next;
const registry = new Map([['', first], [next, last]]);
const ids = ['delta', 'bravo', 'alpha'];
const requests = [];
let reply = cursor => registry.get(cursor);
let envelope;
const client = new CaveClient({transport: {
  async listProjects({cursor = '', limit}) {
    assert.equal(limit, 2);
    requests.push(cursor);
    envelope = reply(cursor);
    return structuredClone(envelope);
  },
}});

function reject(statusCode) {
  throw Object.assign(new Error('Synthetic read refusal'), {statusCode});
}

// The archived consumer supplies normalized pages to the existing fixture projection.
// A denied observation discards every collected page. Compass currently has a generic
// unavailable fixture view; the status alongside it comes from the packed SDK.
async function observe(respond, timing = {}) {
  reply = respond;
  requests.length = 0;
  const pages = Object.create(null);
  let cursor = '';
  let refusal = null;
  for (let pageNumber = 0; pageNumber < 2; pageNumber++) {
    let page;
    try {
      page = await client.listProjects(cursor ? {limit: 2, cursor} : {limit: 2});
    } catch (error) {
      if (!isCaveClientError(error)) throw error;
      if (cursor && error.statusCode === 400) break;
      if (![401, 403].includes(error.statusCode) && error.code !== 'invalid_response') throw error;
      refusal = error.statusCode ?? error.code;
      const projection = fromProjectsList({}, {connection: 'disconnected'});
      return {refusal, projection, view: describe(projection)};
    }
    pages[cursor] = {
      apiVersion: envelope.apiVersion,
      minimumClientVersion: envelope.minimumClientVersion,
      projects: page.data.map(({id, name, root}) => ({id, name, root})),
      nextCursor: page.cursor?.hasMore ? page.cursor.next : null,
    };
    if (!page.cursor?.hasMore) break;
    cursor = page.cursor.next;
    assert.ok(cursor && !Object.hasOwn(pages, cursor), 'expected a new continuation');
  }
  const projection = fromProjectsList(pages, timing);
  return {refusal, projection, view: describe(projection)};
}

async function check(name, run) {
  try {
    await run();
  } catch (cause) {
    throw new Error('First failed fixture check: ' + name, {cause});
  }
  console.log('PASS ' + name);
}

const readRegistry = cursor => registry.get(cursor);
const rowIds = view => view.rows.map(row => row.id);

await check('bounded SDK iterator follows the captured continuation', async () => {
  const found = [];
  for await (const row of client.iterateProjects({limit: 2, maxPages: 2})) found.push(row.id);
  assert.deepEqual(found, ids);
  assert.deepEqual(requests, ['', next]);
});

await check('complete registry, exact IDs and unknown observation time', async () => {
  const {projection, view} = await observe(readRegistry);
  assert.deepEqual(requests, ['', next]);
  assert.deepEqual(rowIds(view), ids);
  assert.equal(view.complete, true);
  assert.equal(view.reason, 'unknown_age');
  assert.equal(projection.freshness.observedAt, null);
  assert.ok(view.rows.every(row => row.missions === 'unknown' && row.agents === 'unknown'));
});

await check('denied refresh after success discards the previous rows', async () => {
  const {refusal, view} = await observe(() => reject(403));
  assert.equal(refusal, 403);
  assert.deepEqual(requests, ['']);
  assert.equal(view.state, 'unavailable');
  assert.deepEqual(view.rows, []);
});

await check('revocation on the second page discards the first page', async () => {
  const {refusal, view} = await observe(cursor => cursor ? reject(401) : first);
  assert.equal(refusal, 401);
  assert.deepEqual(requests, ['', next]);
  assert.equal(view.complete, false);
  assert.deepEqual(view.rows, []);
});

await check('rejected continuation preserves partial rows and unknown total', async () => {
  const {view} = await observe(cursor => cursor ? reject(400) : first);
  assert.deepEqual(requests, ['', next]);
  assert.deepEqual(rowIds(view), ids.slice(0, 2));
  assert.equal(view.complete, false);
  assert.equal(view.reason, 'incomplete');
  assert.match(view.message, /total is unknown/);
});

await check('reconnect starts at page one and completes with explicit fixture time', async () => {
  const {view, projection} = await observe(readRegistry, {observedAt: 1000, now: 1000, staleAfterMs: 10});
  assert.deepEqual(requests, ['', next]);
  assert.deepEqual(rowIds(view), ids);
  assert.equal(view.complete, true);
  assert.equal(view.state, 'fresh');
  assert.equal(projection.freshness.observedAt, new Date(1000).toISOString());
});

await check('empty terminal page, stale timestamp and disconnected source', async () => {
  const {view} = await observe(() => ({...last, cursor: {hasMore: false}, data: {projects: []}}));
  assert.equal(view.complete, true);
  assert.deepEqual(view.rows, []);
  const stale = await observe(readRegistry, {observedAt: 1, now: 10000, staleAfterMs: 1000});
  assert.equal(stale.view.reason, 'aged');
  const disconnected = describe(fromProjectsList({}, {connection: 'disconnected'}));
  assert.equal(disconnected.reason, 'disconnected');
  assert.deepEqual(disconnected.rows, []);
});

await check('SDK rejects a future API version', async () => {
  const {refusal, view} = await observe(() => ({...first, apiVersion: '9.0'}));
  assert.equal(refusal, 'invalid_response');
  assert.equal(view.state, 'unavailable');
  assert.deepEqual(view.rows, []);
});
