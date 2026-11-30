// Pass an already paired packed CaveClient for the dedicated one-Project registry.
// A new call always starts at the first page. Nothing from a failed read is retained.
import projection from '../dist/projection-source.js';

export async function captureProjectObservation(client, expectedRef, provenance) {
  const reference = {source: 'cave', ref: expectedRef};
  if (!projection.validPilotReference(reference)) throw new TypeError('A Cave Project reference is required');
  if (!projection.validObservationProvenance(provenance)) throw new TypeError('Exact producer and SDK revisions are required');
  let state = 'unavailable';
  let project = null;
  try {
    const page = await client.listProjects({limit: 2});
    if (page.cursor?.hasMore === true) state = 'incomplete';
    else if ((page.cursor === undefined || page.cursor?.hasMore === false) && Array.isArray(page.data)) {
      if (page.data.length === 0) state = 'complete';
      else if (page.data.length === 1 && page.data[0].id === expectedRef) {
        state = 'complete';
        project = reference;
      } else state = 'scope_mismatch';
    }
  } catch (error) {
    if ([401, 403].includes(error?.statusCode)) state = 'denied';
    else if (error?.code === 'reconcile_required') state = 'incomplete';
    else if (error?.code === 'incompatible_version' || error?.code === 'invalid_response') state = 'unsupported_response';
  }
  return {schema: projection.OBSERVATION_SCHEMA, observedAt: new Date().toISOString(), state, project, provenance: {...provenance}};
}
