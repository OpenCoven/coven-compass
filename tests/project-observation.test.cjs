const test = require('node:test');
const assert = require('node:assert/strict');
const projection = require('../dist/projection-source.js');
const provenance = {producerRevision: 'a'.repeat(40), sdkRevision: 'b'.repeat(40)};
const row = {id: 'opaque', root: '/private/path', name: 'hidden'};

test('capture reads a bounded registry from the beginning and releases only a complete exact reference', async () => {
  const {captureProjectObservation} = await import('../scripts/capture-project-observation.mjs');
  const read = async (page, expected) => {
    const client = {async listProjects(options) {
      assert.deepEqual(options, {limit: 2});
      if (page instanceof Error) throw page;
      return page;
    }};
    const record = await captureProjectObservation(client, 'opaque', provenance);
    assert.equal(record.state, expected);
    assert.equal(record.project?.ref ?? null, page.data?.length === 1 && expected === 'complete' ? 'opaque' : null);
    assert.ok(projection.observationText(record));
    assert.doesNotMatch(JSON.stringify(record), /private\/path|hidden/);
    return record;
  };
  await read({data: [row]}, 'complete');
  await read({data: [], cursor: {hasMore: false}}, 'complete');
  await read({data: [row], cursor: {hasMore: true, next: 'opaque-cursor'}}, 'incomplete');
  await read({data: [row, row]}, 'scope_mismatch');
  await read({data: [{id: 'other'}]}, 'scope_mismatch');
  await read(Object.assign(Error(), {statusCode: 403}), 'denied');
  await read(Object.assign(Error(), {code: 'reconcile_required'}), 'incomplete');
  await read(Object.assign(Error(), {code: 'invalid_response'}), 'unsupported_response');
  await read(Error(), 'unavailable');
  const record = await read({data: [row]}, 'complete');
  for (const invalid of [{...record, state: 'denied'}, {...record, provenance: {}}, {...record, observedAt: 'yesterday'},
    {...record, project: {...record.project, root: 'unexpected'}}, {...record, private: 'unexpected'}]) {
    assert.equal(projection.observationText(invalid), null);
  }
});
