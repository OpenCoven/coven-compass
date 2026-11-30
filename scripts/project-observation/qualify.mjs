// Usage: node scripts/project-observation/qualify.mjs CAVE_BUILD SDK_BUILD PACKED_CONSUMER NEW_EVIDENCE_DIR [--pagination-control]
// Build clean pinned checkouts and install their SDK tarballs in the consumer before running.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {captureProjectObservation} from '../capture-project-observation.mjs';

const args = process.argv.slice(2);
const paginationControl = args.at(-1) === '--pagination-control';
if (paginationControl) args.pop();
assert.equal(args.length, 4, 'Expected Cave build, SDK build, packed consumer and new evidence directory');
const [cave, sdk, consumer, evidence] = args.map(arg => path.resolve(arg));
function revision(checkout) {
  const git = (...args) => execFileSync('git', ['-C', checkout, ...args], {encoding: 'utf8'}).trim();
  assert.equal(git('status', '--porcelain', '--untracked-files=normal'), '', 'Use a clean build checkout');
  return git('rev-parse', 'HEAD');
}
const provenance = {producerRevision: revision(cave), sdkRevision: revision(sdk)};
const requireFromConsumer = createRequire(path.join(consumer, 'package.json'));
const packageDigests = {};
async function loadPacked(name, sourceDir) {
  const entry = await fs.realpath(requireFromConsumer.resolve(name));
  const install = await fs.realpath(path.join(consumer, 'node_modules'));
  assert.ok(entry.startsWith(install + path.sep), 'Use packages installed inside the disposable consumer');
  const dist = path.dirname(entry);
  for (const file of await fs.readdir(path.join(sdk, 'packages', sourceDir, 'dist'))) {
    if (!file.endsWith('.js')) continue;
    const installed = await fs.readFile(path.join(dist, file));
    assert.ok(installed.equals(await fs.readFile(path.join(sdk, 'packages', sourceDir, 'dist', file))), 'Installed SDK differs from its build');
    packageDigests[name + '/' + file] = createHash('sha256').update(installed).digest('hex');
  }
  return import(pathToFileURL(entry));
}
const {createDiscoveredCaveClient} = await loadPacked('@opencoven/cave-client', 'cave');
const {createMemorySecretStore, createSecretStoreReference} = await loadPacked('@opencoven/sdk-core', 'core');
const {freePort, startCave, stopCave, seedIsolatedCaveHomes} = await import(pathToFileURL(path.join(cave, 'scripts/client-v1-conformance.mjs')));
process.umask(0o077);
await fs.mkdir(evidence);
const port = await freePort();
const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'compass-pilot-')));
let server;
let stage = 'initialization';
try {
  const {covenHomeDir, caveHomeDir} = await seedIsolatedCaveHomes(root);
  await fs.chmod(caveHomeDir, 0o700);
  const folder = path.join(root, 'pilot-folder');
  await fs.mkdir(folder);
  // The producer helper inherits this process's environment when it starts its child.
  for (const key of Object.keys(process.env)) {
    if (/^(COVEN_|CAVE_|PSYCHE_)/.test(key)) delete process.env[key];
  }
  Object.assign(process.env, {
    COVEN_SOCKET: path.join(root, 'no-daemon.sock'), COVEN_BIN: path.join(root, 'no-daemon'),
    COVEN_CAVE_ENV_FILE: path.join(root, 'no-env'), COVEN_VAULT_FILE: path.join(root, 'no-vault'),
    COVEN_WORKSPACE_ROOT: folder, COVEN_WORKSPACES_ROOT: root,
    CAVE_PROJECTS_PATH_OVERRIDE: path.join(caveHomeDir, 'projects.json'),
    CAVE_PROJECT_PERMISSIONS_PATH_OVERRIDE: path.join(caveHomeDir, 'permissions.json'),
  });
  const adminToken = randomBytes(32).toString('hex');
  const input = {port, adminToken, covenHomeDir, caveHomeDir, authorityMode: 'enforce'};
  const checks = [];
  const newClient = () => createDiscoveredCaveClient({
    discovery: {root: caveHomeDir},
    credentials: {store: createMemorySecretStore(), reference: createSecretStoreReference('compass.pilot')},
  });
  async function admin(method, route, body) {
    const response = await fetch(server.origin + route, {
      method, redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {'x-coven-cave-token': adminToken, origin: server.origin, 'content-type': 'application/json'},
      body: JSON.stringify(body),
    });
    assert.ok(response.ok, 'Dedicated operator action failed');
    return response.json();
  }
  async function pair(client, scope) {
    const session = await client.createPairing({appName: 'Compass pilot qualification', installationId: 'compass-pilot', scopes: [scope]});
    await admin('POST', '/api/client/v1/admin/pairing-requests/' + session.requestId + '/decision', {decision: 'approved'});
    await session.poll();
    return session.exchange();
  }
  async function revoke(credential) {
    const response = await admin('DELETE', '/api/client/v1/admin/credentials/' + credential.id, {reason: 'Dedicated Compass qualification finished'});
    assert.equal(typeof response.data.credential.revokedAt, 'number');
  }
  async function observe(label, client, ref, state, present) {
    stage = label;
    const observation = await captureProjectObservation(client, ref, provenance);
    assert.equal(observation.state, state);
    assert.deepEqual(observation.project, present ? {source: 'cave', ref} : null);
    await fs.writeFile(path.join(evidence, label + '.json'), JSON.stringify(observation, null, 2) + '\n');
    checks.push({label, state, projectPresent: present});
  }
  async function qualifyPaginationControl() {
    stage = 'register synthetic pagination controls';
    const refs = new Set();
    for (const label of ['alpha', 'bravo', 'charlie']) {
      const controlFolder = path.join(folder, label);
      await fs.mkdir(controlFolder);
      const {project} = await admin('POST', '/api/projects', {name: label, root: controlFolder});
      refs.add(project.id);
    }
    assert.equal(refs.size, 3);
    const client = newClient();
    const credential = await pair(client, 'chat:read');
    stage = 'first page and continuation';
    const first = await client.listProjects({limit: 2});
    const firstIds = first.data.map(row => row.id);
    assert.equal(new Set(firstIds).size, 2);
    assert.ok(firstIds.every(id => refs.has(id)));
    assert.equal(first.cursor.hasMore, true);
    assert.ok(first.cursor.next);
    checks.push({label: 'real-first-page', rows: firstIds.length, continuationPresent: true});
    await observe('partial-withheld', client, firstIds[0], 'incomplete', false);
    stage = 'revoke between pages';
    await revoke(credential);
    await assert.rejects(client.listProjects({limit: 2, cursor: first.cursor.next}), e => e.statusCode === 401);
    checks.push({label: 'revoked-continuation', status: 401});
    await observe('revoked-withheld', client, firstIds[0], 'denied', false);
    stage = 'recover from first page under fresh pairing';
    const recovered = newClient();
    const replacement = await pair(recovered, 'chat:read');
    const restart = await recovered.listProjects({limit: 2});
    assert.deepEqual(restart.data.map(row => row.id), firstIds);
    assert.equal(restart.cursor.hasMore, true);
    assert.ok(restart.cursor.next);
    const terminal = await recovered.listProjects({limit: 2, cursor: restart.cursor.next});
    assert.equal(terminal.data.length, 1);
    assert.equal(terminal.cursor.hasMore, false);
    assert.deepEqual(new Set([...firstIds, terminal.data[0].id]), refs);
    checks.push({label: 'fresh-pairing-restarted-at-first-page', pageSizes: [restart.data.length, terminal.data.length], exactRegisteredSet: true});
    await observe('recovered-registry-withheld', recovered, firstIds[0], 'incomplete', false);
    await revoke(replacement);
  }
  async function qualifySingleProject() {
    const client = newClient();
    const readCredential = await pair(client, 'chat:read');
    await observe('empty', client, 'pilot-control', 'complete', false);
    const {project} = await admin('POST', '/api/projects', {name: 'Compass dedicated pilot', root: folder});
    await observe('one', client, project.id, 'complete', true);
    await observe('different-expected', client, 'different-pilot', 'scope_mismatch', false);
    const other = newClient();
    const otherCredential = await pair(other, 'chat:write');
    await assert.rejects(other.listProjects(), e => e.statusCode === 403);
    await observe('wrong-scope', other, project.id, 'denied', false);
    await revoke(otherCredential);
    await revoke(readCredential);
    await assert.rejects(client.listProjects(), e => e.statusCode === 401);
    // Use another explicitly paired reader to observe revocation at the capture boundary itself.
    const revokedClient = newClient();
    await revoke(await pair(revokedClient, 'chat:read'));
    await observe('revoked', revokedClient, project.id, 'denied', false);
    const repaired = newClient();
    const repairedCredential = await pair(repaired, 'chat:read');
    await observe('repaired', repaired, project.id, 'complete', true);
    stage = 'obsolete cursor';
    const obsolete = Buffer.from(JSON.stringify({v: 0, s: 'retired', i: 'retired'})).toString('base64url');
    await assert.rejects(repaired.listProjects({cursor: obsolete}), e => e.statusCode === 400 && e.normalized?.code === 'invalid_request');
    checks.push({label: 'obsolete-cursor', status: 400, code: 'invalid_request'});
    await observe('fresh-after-cursor', repaired, project.id, 'complete', true);
    await stopCave(server, port);
    server = undefined;
    await observe('disconnected', repaired, project.id, 'unavailable', false);
    server = await startCave(input);
    await observe('post-restart', repaired, project.id, 'incomplete', false);
    await revoke(repairedCredential);
    const afterGap = newClient();
    const finalCredential = await pair(afterGap, 'chat:read');
    await observe('fresh-after-gap', afterGap, project.id, 'complete', true);
    await revoke(finalCredential);
  }
  stage = 'start dedicated authority';
  server = await startCave(input);
  if (paginationControl) await qualifyPaginationControl();
  else await qualifySingleProject();
  await fs.writeFile(path.join(evidence, 'receipt.json'), JSON.stringify({provenance, packageDigests, authorityMode: 'enforce', ...(paginationControl && {registry: 'separate disposable three-Project control'}), checks}, null, 2) + '\n');
  console.log('Dedicated Cave Project observation passed (' + checks.length + ' checks)');
} catch {
  // Full SDK and HTTP errors may contain credential or private producer fields.
  console.error('Project qualification failed during ' + stage);
  process.exitCode = 1;
} finally {
  try {
    if (server) await stopCave(server, port);
  } finally {
    await fs.rm(root, {recursive: true, force: true});
  }
}
