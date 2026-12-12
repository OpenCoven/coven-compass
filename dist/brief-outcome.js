/* #37 proposal. The fixture comparison cannot grade a mission or issue a receipt.
 * Only the three-line retention parser is shared with the retained reader. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./brief-policy.js') : root.CovenBriefPolicy);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenBriefOutcome = api;
}(typeof window !== 'undefined' ? window : null, function (policyModel) {
'use strict';

function retentionShortfall(report) {
  if (typeof report !== 'string') return null;
  const match = /^Required retention: (\d+) days\r?\nConfigured retention: (\d+) days\r?\nRetention shortfall: (\d+) days(?:\r?\n)?$/.exec(report);
  if (!match) return null;
  // Both producers format whole unsigned 32-bit days in decimal.
  const [required, configured, shortfall] = match.slice(1).map(Number);
  if (![required, configured, shortfall].every((n,i) => n <= 0xffffffff && String(n) === match[i+1]) ||
      shortfall !== Math.max(0, required - configured)) return null;
  return {required, configured, shortfall};
}

const text = value => typeof value === 'string' && value.trim() !== '';
const amount = value => typeof value === 'string' && /^[1-9]\d*$/.test(value);
const cents = value => value + (value === '1' ? ' USD cent' : ' USD cents');
const same = (a,b) => policyModel.canonical(a) === policyModel.canonical(b);
function time(value) {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().replace('.000Z','Z') === value ? ms : NaN;
}

// Each revision is a complete statement. The source manifest tells us which
// entries to expect, independently of delivery order or repeated pages.
function statement(target, observation) {
  const {expectedIds, events} = observation;
  const start = time(target.start), cutoff = time(target.cutoff);
  if (!Array.isArray(expectedIds) || !Array.isArray(events) ||
      !expectedIds.every(text) || new Set(expectedIds).size !== expectedIds.length ||
      !(start < cutoff && cutoff <= time(observation.observedAt))) return null;
  const entries = new Map(), refunds = new Map();
  for (const event of events) {
    if (!text(event?.id) || event.unit !== target.unit || event.scope !== target.scope ||
        event.settled !== true || !amount(event.amount) ||
        (event.kind === 'sale' ? event.refundOf !== undefined : event.kind !== 'refund' || !text(event.refundOf)) ||
        !(time(event.at) >= start && time(event.at) < cutoff)) return null;
    if (entries.has(event.id) && !same(entries.get(event.id), event)) return null;
    entries.set(event.id, event);
  }
  if (entries.size !== expectedIds.length || !expectedIds.every(id => entries.has(id))) return null;
  let net = 0n;
  for (const entry of entries.values()) {
    const units = BigInt(entry.amount);
    if (entry.refundOf === undefined) {
      net += units;
      continue;
    }
    const sale = entries.get(entry.refundOf);
    if (!sale || sale.refundOf !== undefined || time(sale.at) > time(entry.at)) return null;
    const total = (refunds.get(sale.id) || 0n) + units;
    if (total > BigInt(sale.amount)) return null;
    refunds.set(sale.id, total);
    net -= units;
  }
  return {value: cents(String(net)), met: net >= BigInt(target.minimum)};
}

function compareFixture(policy, record, observations, asOf) {
  const unknown = reason => ({state:'unknown', reason});
  if (!policyModel.normalizePolicy(policy).ok || policy.targets?.length !== 1) return unknown('The target policy is invalid.');
  const target = policy.targets[0], candidate = record?.candidate;
  const days = target?.id === 'retention-shortfall' && target.source === 'fixture-retention' &&
    target.sourceRevision === 'retention-report.1' && target.unit === 'days' && target.maximum === 0 &&
    Number.isInteger(target.required) && target.required > 0 && target.required <= 0xffffffff;
  const money = target?.id === 'settled-net' && target.source === 'fixture-account' &&
    target.sourceRevision === 'ledger-v1' && target.unit === 'USD cents' && amount(target.minimum);
  if ((!days && !money) || !text(target.scope) || !Number.isSafeInteger(target.maxAgeSeconds) ||
      target.maxAgeSeconds <= 0 || !Number.isFinite(asOf)) return unknown('The target or source version is unsupported.');
  const attempts = record?.attempts;
  if (!text(candidate?.digest) || !text(candidate.attempt) || !Array.isArray(attempts) ||
      attempts.at(-1)?.id !== candidate.attempt || attempts.at(-1).state !== 'completed' ||
      new Set(attempts.map(a => a?.id)).size !== attempts.length ||
      !attempts.every(a => text(a?.id) && a.effects === 'settled' && ['completed', 'failed'].includes(a.state))) {
    return unknown('The candidate or attempt history is incomplete.');
  }
  const ids = record.observationIds;
  if (!Array.isArray(ids) || !ids.length || !observations || !text(record.observationRevision)) {
    return unknown('No observation revision was selected.');
  }

  // Start from the selected revision and require a single connected lineage.
  // No implicit latest-by-time choice, partial history, forks or cycles.
  const revisions = new Map(), references = new Set(), digests = new Set();
  for (const id of ids) {
    if (!text(id) || !Object.hasOwn(observations, id)) return unknown('An observation identifier is missing.');
    if (revisions.has(id)) continue;
    const item = observations[id];
    if (item?.revision !== id || item.policyRevision !== policy.revision ||
        !same(item.candidate, candidate) || !same(item.target, target) ||
        !text(item.evidence?.id) || !text(item.evidence.digest)) {
      return unknown('The evidence does not match the target, policy, candidate or source.');
    }
    if (references.has(item.evidence.id) || digests.has(item.evidence.digest)) {
      return unknown('A correction needs its own evidence reference and digest.');
    }
    references.add(item.evidence.id);
    digests.add(item.evidence.digest);
    revisions.set(id, item);
  }
  const history = [];
  let id = record.observationRevision, newer = Infinity;
  while (id !== null) {
    const item = revisions.get(id);
    const at = time(item?.observedAt);
    if (!item || !(at <= asOf && at < newer)) return unknown('The correction history is missing or inconsistent.');
    revisions.delete(id);
    newer = at;
    let result = null;
    if (item.state === 'final' && item.complete === true) {
      if (days) {
        const snapshot = retentionShortfall(item.report);
        if (snapshot && snapshot.required === target.required) {
          result = {met:snapshot.shortfall === 0, value:snapshot.shortfall + (snapshot.shortfall === 1 ? ' day short' : ' days short')};
        }
      } else result = statement(target, item);
    }
    history.unshift({revision:id, observedAt:item.observedAt, evidence:item.evidence.id, digest:item.evidence.digest,
      value:result?.value, state:result ? (result.met ? 'met' : 'below') : item.state === 'pending' ? 'pending' : 'unknown'});
    id = item.supersedes;
  }
  if (revisions.size) return unknown('The selected revision does not resolve every correction.');
  const current = history.at(-1);
  const stale = (asOf - time(current.observedAt)) / 1000 > target.maxAgeSeconds;
  return {
    state:stale ? 'unknown' : current.state,
    reason:stale ? 'The observation is stale.' : current.state === 'unknown' ? 'The observation is unavailable or incomplete.' :
      current.state === 'pending' ? 'Waiting for the source to settle.' : 'Only the sample measurement was compared.',
    rule:days ? target.required + (target.required === 1 ? ' required day' : ' required days') + ' · zero shortfall' : 'At least ' + cents(target.minimum),
    source:target.source + ' · ' + target.sourceRevision + ' · ' + target.scope,
    candidate:candidate.digest + ' / ' + candidate.attempt,
    history,
  };
}

return Object.freeze({retentionShortfall, compareFixture});
}));
