/*
 * Brief success policy view (#35 proposal). Builds one DOM panel from a CovenBriefPolicy evaluation.
 * The mission inspector (simulation) and the standalone ?source=fixture&scenario=brief-… view share it.
 *
 *   CovenBriefPolicyView.render(doc, {policy, result, summary, origin: 'simulation' | 'synthetic', note?})
 *
 * The panel keeps four states apart: the proposal (policy revision), execution, quality qualification
 * and accepted completion. Accepted completion is always "not recorded", because no input can make it
 * otherwise. All text is set with textContent; nothing from a fixture is parsed as HTML.
 */
(function (root, factory) {
  var api = factory(typeof module === 'object' && module.exports ? require('./brief-outcome.js') : root.CovenBriefOutcome);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenBriefPolicyView = api;
}(typeof window !== 'undefined' ? window : null, function (outcomes) {
'use strict';

const STATE_TEXT = {pass: 'Pass', fail: 'Fail', unknown: 'Unknown'};
const QUALIFICATION_TEXT = {met: 'Met', 'not-met': 'Not met', unknown: 'Unknown'};
const EXECUTION_TEXT = {'no-attempts': 'No attempt records', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
  running: 'Running', unknown: 'Unknown'};
const fmt = (k, v) => v === null || v === undefined ? 'unknown' : k === 'usd' ? '$' + (v % 1 ? v.toFixed(2) : v) : k === 'minutes' ? v + ' min' : v.toLocaleString('en-US');
const LIMIT_LABEL = {usd: 'Cost', minutes: 'Time', tokens: 'Tokens'};
const round = v => {
  const rounded = Math.round(v * 100) / 100;
  return String(Number.isFinite(rounded) && rounded !== 0 ? rounded : v);
};

function render(doc, input) {
  const o = input || {}, r = o.result, policy = o.policy, synthetic = o.origin === 'synthetic';
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
  const row = (parent, label, value, state) => {
    const d = el('div', 'bp-row' + (state ? ' is-' + state : '')); d.append(el('span', 'bp-k', label), el('b', 'bp-v', value)); parent.appendChild(d); return d;
  };
  const box = el('section', 'bp');
  box.setAttribute('aria-label', 'Success policy, proposal');
  box.dataset.origin = synthetic ? 'synthetic' : 'simulation';
  const head = el('div', 'bp-head');
  head.append(el('h3', 'bp-title', 'Success policy'), el('span', 'bp-badge', synthetic ? 'Synthetic fixture · proposal (#35)' : 'Simulation · proposal (#35)'));
  box.appendChild(head);
  if (!r) { box.appendChild(el('p', 'bp-note', 'No success policy could be derived.')); return box; }

  // Next permitted action: what the policy allows next. It is not a command, and Compass can't send it.
  const next = el('div', 'bp-next is-' + r.next.action);
  next.setAttribute('role', 'note');
  const reason = !synthetic && r.next.reason === 'evidence-missing'
    ? 'Current evidence is missing for one or more conditions.' : r.next.text;
  next.append(el('span', 'bp-k', synthetic ? 'Next permitted action' : 'Next step'),
    el('b', 'bp-action', r.next.label), el('p', 'bp-why', reason));
  if (synthetic) next.appendChild(el('p', 'bp-fine', 'Display only. Compass has no way to send this to Coven.'));
  const outstanding = r.conditions.find(condition => condition.state !== 'pass');
  if (outstanding) next.appendChild(el('p', 'bp-fine', outstanding.label + ' · ' + STATE_TEXT[outstanding.state]));
  box.appendChild(next);

  // Four states, kept apart.
  const ladder = el('dl', 'bp-ladder');
  const explanations = [];
  const step = (label, value, note, state) => {
    const entry = el('div', 'bp-step' + (state ? ' is-' + state : ''));
    entry.append(el('dt', null, label), el('dd', null, value));
    if (note) {
      if (state === 'met' && r.eligible) entry.appendChild(el('dd', 'bp-fine', note));
      else explanations.push([label, note]);
    }
    ladder.appendChild(entry);
  };
  step('Proposal', r.policyRevision ? 'Policy ' + r.policyRevision : 'No valid policy',
    synthetic ? 'A synthetic revision, not owner-approved.' : 'Derived from this Brief in the browser. Not a Psyche policy revision.');
  step('Execution', Object.prototype.hasOwnProperty.call(EXECUTION_TEXT, r.execution.state) ? EXECUTION_TEXT[r.execution.state] : r.execution.state,
    r.execution.attempts ? 'Latest of ' + r.execution.attempts + (r.execution.attempts === 1 ? ' attempt' : ' attempts') + '.' : synthetic ? null : 'The simulation records no attempts.');
  step('Quality qualification', QUALIFICATION_TEXT[r.qualification], r.eligible ? 'Eligible for acceptance. Not accepted.' : null, r.qualification);
  step('Accepted completion', 'Not recorded', r.acceptance.text.replace(/^Not recorded\.\s*/, ''), 'not-recorded');

  const detail = el('details', 'bp-rules');
  const toggle = el('summary', '', 'Policy details');
  toggle.appendChild(el('small', 'disclosure-preview', 'Rules and evidence'));
  toggle.dataset.focus = 'brief-policy-details';
  detail.appendChild(toggle);
  const body = el('div', 'bp-details-body');
  detail.appendChild(body);
  detail.open = synthetic;

  const section = (parent, title, aside) => {
    const s = el('section', 'bp-sec'), h = el('div', 'bp-sec-h');
    h.appendChild(el('h4', null, title));
    if (aside) h.appendChild(el('span', 'bp-count', aside));
    s.appendChild(h); parent.appendChild(s); return s;
  };

  // 1. Required conditions
  const met = r.conditions.filter(c => c.state === 'pass').length;
  const req = section(box, 'Required conditions', r.conditions.length ? met + ' of ' + r.conditions.length + ' pass' : '');
  if (!r.conditions.length) req.appendChild(el('p', 'bp-note', 'None required.'));
  const commonRule = r.conditions.length && r.conditions.every(c => c.remediable === r.conditions[0].remediable && !c.by.length);
  const failureRule = c => c.remediable ? 'A failure may be revised.' : 'A failure stops the mission.';
  r.conditions.forEach(c => {
    const d = row(req, c.label, STATE_TEXT[c.state], c.state);
    if (!commonRule) d.appendChild(el('span', 'bp-fine', failureRule(c) + (c.by.length ? ' From ' + c.by.join(', ') + '.' : '')));
  });
  if (commonRule) req.appendChild(el('p', 'bp-fine', failureRule(r.conditions[0])));
  if (!synthetic && r.conditions.length) req.appendChild(el('p', 'bp-note', 'The Brief\'s counters are simulated progress, not sealed evidence, so each condition stays unknown.'));

  box.append(ladder, detail);

  // 2. Quality rubric (optional)
  const rb = r.rubric;
  const rub = section(body, 'Quality rubric', rb.state === 'absent' ? 'optional' : STATE_TEXT[rb.state]);
  if (rb.state === 'absent') rub.appendChild(el('p', 'bp-note', 'None set. An absent rubric adds no requirement.'));
  else {
    row(rub, 'Score', (rb.score === null ? 'unknown' : round(rb.score)) + ' of ' + round(rb.scale.max) + ' · minimum ' + round(rb.minScore), rb.state);
    if (rb.belowMinimum && round(rb.score) === round(rb.minScore)) {
      rub.appendChild(el('p', 'bp-note', 'The unrounded score is below the minimum.'));
    }
    const pc = policy && policy.rubric ? policy.rubric.criteria : [];
    rb.criteria.forEach(c => {
      const d = row(rub, c.label, c.score === null ? 'unknown' : String(c.score), c.belowFloor ? 'fail' : c.score === null ? 'unknown' : '');
      const anchors = (pc.find(x => x.id === c.id) || {}).anchors || {};
      d.appendChild(el('span', 'bp-fine', 'Weight ' + c.weight + (c.floor !== null ? ' · floor ' + c.floor : '')
        + (c.belowFloor ? ' · below its floor' : '')));
      const grades = Object.keys(anchors).sort((a, b) => a - b);
      if (grades.length) {
        const scale = el('dl', 'bp-scale');
        grades.forEach(grade => {
          const item = el('div');
          item.append(el('dt', null, grade), el('dd', null, anchors[grade]));
          scale.appendChild(item);
        });
        d.appendChild(scale);
      }
    });
    rub.appendChild(el('p', 'bp-fine', 'Aggregation ' + rb.aggregation + (rb.by ? ', from ' + rb.by : '') + '. A score never outweighs a failed required condition or floor.'));
  }

  // 3. Iteration limits
  const L = r.limits;
  const lim = section(body, synthetic ? 'Iteration limits' : 'Limits across attempts', L && L.exhausted.length ? 'used up: ' + L.exhausted.join(', ') : '');
  if (L) {
    row(lim, 'Attempts', L.attempts.max === null ? L.attempts.used + ' · no limit set' : L.attempts.used + ' of ' + L.attempts.max,
      L.attempts.max !== null && L.attempts.used >= L.attempts.max ? 'fail' : '');
    if (L.attempts.max === null) lim.appendChild(el('p', 'bp-note', 'With no attempt limit, a failed gate can\'t lead to a revision.'));
    L.resources.forEach(x => {
      const d = row(lim, LIMIT_LABEL[x.k] || x.k, fmt(x.k, x.used) + ' of ' + fmt(x.k, x.max),
        x.used === null ? 'unknown' : x.used >= x.max ? 'fail' : '');
      if (Number.isFinite(x.used) && x.max > 0) {
        const meter = el('meter', 'bp-meter');
        meter.min = 0; meter.max = x.max; meter.value = Math.min(x.used, x.max);
        // The adjacent text always includes the actual usage, even over the cap.
        meter.setAttribute('aria-hidden', 'true');
        d.appendChild(meter);
      }
    });
    if (L.deadline) row(lim, 'Deadline', L.deadline, L.deadlinePassed ? 'fail' : '');
    if (L.unresolved.length) row(lim, 'Unresolved effects', L.unresolved.join(', '), 'fail');
    row(lim, 'When a limit runs out', r.onExhausted === 'stop' ? 'Stop' : 'Stop and escalate');
  }

  // 4. A sample comparison never changes the policy's qualification.
  const tg = section(body, 'Outcome targets', r.targets.state === 'absent' ? 'not set' : STATE_TEXT.unknown);
  const example = synthetic && o.comparison;
  if (example) {
    const labels = {met:'Met in fixture', below:'Below target in fixture', pending:'Pending', unknown:'Unknown'};
    const status = row(tg, 'Synthetic comparison', labels[example.state]);
    status.dataset.comparison = example.state;
    const qualification = r.qualification === 'not-met' ? 'unmet' : r.qualification === 'met' ? 'met' : 'unknown';
    tg.appendChild(el('p', 'bp-note', example.reason + ' Mission qualification remains ' + qualification + '.'));
    if (example.history) {
      row(tg, 'Target', example.rule);
      row(tg, 'Source and scope', example.source);
      row(tg, 'Candidate and attempt', example.candidate);
      for (const [index, item] of example.history.entries()) {
        const previous = index < example.history.length - 1;
        const reading = row(tg, (previous ? 'Superseded' : 'Selected') + ' · ' + item.revision,
          item.value || labels[item.state]);
        reading.appendChild(el('span', 'bp-fine', item.observedAt + ' · ' + item.evidence + ' · ' + item.digest));
      }
      if (example.history.length > 1) tg.appendChild(el('p', 'bp-note',
        'Correction requires review. The original evidence is unchanged. No mission was reopened.'));
    }
  } else if (r.targets.state === 'absent') {
    tg.appendChild(el('p', 'bp-note', 'Evidence-backed targets are proposed in #37.'));
  } else {
    for (const target of policy?.targets || []) {
      if (target?.label) row(tg, target.label, 'Unknown');
    }
    tg.appendChild(el('p', 'bp-note', 'No verified observation for this revision. Editing the target requires new evidence. Waiting uses no attempt.'));
  }

  // Provenance: every evaluation stays listed, with why it does or doesn't count.
  if (r.evaluations.length) {
    const ev = doc.createElement('details'); ev.className = 'bp-evals';
    const sm = el('summary', null, 'Evaluations (' + r.evaluations.length + ')'); ev.appendChild(sm);
    const reference = value => typeof value === 'string' && value.trim() ? value : '?';
    r.evaluations.forEach(e => {
      const d = el('div', 'bp-eval is-' + e.status);
      d.append(el('b', null, e.id + ' · ' + (e.status === 'current' ? 'counted' : 'not counted: ' + e.why)));
      const facts = el('dl', 'bp-facts');
      const fact = (name, value) => {
        const pair = el('div');
        pair.append(el('dt', null, name), el('dd', null, value));
        facts.appendChild(pair);
      };
      if (e.policyRevision) fact('Policy', reference(e.policyRevision));
      if (e.evaluator) fact('Evaluator', reference(e.evaluator.id) + (e.evaluator.method ? ' (' + reference(e.evaluator.method) + ')' : ''));
      if (e.candidate) fact('Candidate', reference(e.candidate.digest) + ' / ' + reference(e.candidate.attempt));
      const citations = e.evidence.filter(Boolean);
      if (citations.length) citations.forEach(x => fact('Evidence', [x.id, x.digest].map(reference).join(' / ')));
      else fact('Evidence', 'No evidence cited');
      d.appendChild(facts);
      ev.appendChild(d);
    });
    body.appendChild(ev);
  }
  if (o.summary || explanations.length) {
    const wording = el('div', 'bp-wording');
    wording.appendChild(el('h4', null, 'Policy wording'));
    if (o.summary) wording.appendChild(el('p', 'bp-summary', o.summary));
    explanations.forEach(([label, note]) => {
      const p = el('p', 'bp-fine'); p.append(el('b', '', label + '. '), note); wording.appendChild(p);
    });
    body.appendChild(wording);
  }
  if (o.note) box.appendChild(el('p', 'bp-fine', o.note));
  return box;
}

function retentionShortfall(report) {
  return outcomes ? outcomes.retentionShortfall(report) : null;
}

function retentionEvidence(doc, attempt, read, sourceRevision) {
  const card = doc.createElement('section');
  card.className = 'brief-card retention-evidence';
  const heading = doc.createElement('h3');
  heading.textContent = sourceRevision ? 'Retention example · synthetic' : 'Retention target · proposal';
  const guidance = doc.createElement('p');
  guidance.textContent = 'Check configured retention against the required days. The observation owner must confirm when this measurement is final.';
  const detail = doc.createElement('details');
  const toggle = doc.createElement('summary');
  toggle.textContent = 'Inspect evidence';
  toggle.dataset.focus = 'retention-evidence-' + attempt;
  const body = doc.createElement('div');
  body.setAttribute('role', 'status');
  let generation = 0;
  function clear() {
    generation++;
    body.replaceChildren();
    detail.open = false;
  }
  detail.addEventListener('toggle', async () => {
    const request = ++generation;
    body.replaceChildren();
    if (!detail.open) return;
    body.textContent = 'Checking the attempt…';
    let record;
    try { record = await read(); } catch { /* Keep unavailable reads unknown. */ }
    if (request !== generation || !detail.open || !card.isConnected) return;
    const verified = record?.attemptId === attempt && record.verdict === 'verified' &&
      typeof record.receiptDigest === 'string' && /^sha256:[0-9a-f]{64}$/.test(record.receiptDigest);
    const observed = verified && record.reportSource === 'mission-report' ? retentionShortfall(record.report) : null;
    const observation = doc.createElement('p');
    const days = n => n + (n === 1 ? ' day' : ' days');
    observation.textContent = observed
      ? days(observed.required) + ' required · ' + observed.configured + ' configured · ' + days(observed.shortfall) + ' short'
      : 'Retention shortfall unknown. A matching receipt-bound retention report is missing or unreadable.';
    const facts = doc.createElement('dl');
    for (const [key, value] of [
      ['Attempt', attempt], [sourceRevision ? 'Fixture receipt' : 'Execution receipt', verified ? record.receiptDigest : 'Verification unavailable'],
      ['Observation source', observed ? 'Coven mission report · days' : 'Not established'],
      ['Target qualification', 'Unknown until the owner establishes finality and correction rules'],
      ['Producer revision', sourceRevision || 'Not supplied by this reader'],
      ['Quality evaluation', 'Psyche evaluation for this candidate and policy revision not supplied'],
      ['Retry permission', 'Coven retry authorization not supplied'],
      ['Terminal acceptance', 'Coven acceptance receipt not supplied']
    ]) {
      const term = doc.createElement('dt'), description = doc.createElement('dd');
      term.textContent = key; description.textContent = value; facts.append(term, description);
    }
    body.replaceChildren(observation, facts);
  });
  detail.append(toggle, body); card.append(heading, guidance, detail);
  // The owner-local page clears sensitive content before revalidating visibility or ownership.
  card.addEventListener('retained-shelter', clear);
  return card;
}

return Object.freeze({render, retentionEvidence, retentionShortfall});
}));
