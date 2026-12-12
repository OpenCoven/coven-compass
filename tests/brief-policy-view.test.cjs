'use strict';
// The Brief success policy panel (#35 proposal), rendered into a DOM facade: no browser or layout.
// It checks that the four states stay separate, that acceptance is never shown as recorded, and how the
// simulation inspector and the Brief form wire the panel in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../dist/brief-policy.js');
const V = require('../dist/brief-policy-view.js');
const P = require('../dist/projection-source.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const fixture = JSON.parse(read('dist/fixtures/brief-policy-cases.json'));
const index = read('dist/index.html');

// A minimal element: enough of the DOM for the view, and a way to read the tree back as text.
function element(tag) {
  const node = {tagName: tag.toUpperCase(), className: '', children: [], attributes: {}, dataset: {}, _text: '',
    get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); },
    set textContent(v) { this._text = String(v); this.children = []; },
    appendChild(c) { this.children.push(c); return c; },
    append(...cs) { cs.forEach(c => this.children.push(typeof c === 'string' ? text(c) : c)); },
    setAttribute(k, v) { this.attributes[k] = String(v); },
  };
  return node;
}
const text = s => ({tagName: '#text', children: [], textContent: s});
const doc = {createElement: element, createTextNode: text};
const all = (n, out = []) => { out.push(n); (n.children || []).forEach(c => all(c, out)); return out; };
const byClass = (n, cls) => all(n).filter(x => (' ' + (x.className || '') + ' ').includes(' ' + cls + ' '));
const words = n => n.textContent.replace(/\s+/g, ' ').trim();

function renderCase(id) {
  const p = P.fromBriefCases(fixture, id, B);
  return V.render(doc, {policy: p.brief.policy, result: p.brief.result, summary: p.brief.policySummary, origin: 'synthetic'});
}

test('every synthetic case shows the four states apart, with acceptance not recorded', () => {
  for (const id of Object.keys(fixture.cases)) {
    const panel = renderCase(id);
    const steps = byClass(panel, 'bp-step').map(s => words(s.children[0]));
    assert.deepEqual(steps, ['Proposal', 'Execution', 'Quality qualification', 'Accepted completion'], id);
    const accepted = byClass(panel, 'bp-step')[3];
    assert.match(words(accepted), /^Accepted completion Not recorded/, id);
    assert.match(words(panel), /Synthetic fixture · proposal \(#35\)/, id);
    assert.doesNotMatch(words(panel).replace(/Accepted completion/g, ''), /\bAccepted\b/, id + ' never presents acceptance as a state');
  }
});

test('the panel shows the four policy sections, the summary and the next permitted action', () => {
  const panel = renderCase('brief-rubric-fail');
  assert.deepEqual(byClass(panel, 'bp-sec').map(s => words(s.children[0].children[0])),
    ['Required conditions', 'Quality rubric', 'Iteration limits', 'Outcome targets']);
  assert.match(words(byClass(panel, 'bp-summary')[0]), /^Eligible for acceptance only when/);
  const next = byClass(panel, 'bp-next')[0];
  assert.match(next.className, /is-request-bounded-revision/);
  assert.match(words(next), /Request a bounded revision/);
  assert.match(words(next), /Display only/);
  assert.match(words(panel), /#37/);
});

test('the inspector leads with the action and its conditions before disclosing policy wording', () => {
  const brief = P.fromBriefCases(fixture, 'brief-rubric-fail', B).brief;
  const panel = V.render(doc, {policy: brief.policy, result: brief.result, summary: brief.policySummary, origin: 'simulation'});
  const [header, action, conditions, states, details] = panel.children;
  assert.equal(header.className, 'bp-head');
  assert.match(action.className, /bp-next/);
  assert.equal(conditions.children[0].children[0].textContent, 'Required conditions');
  assert.equal(states.tagName, 'DL');
  assert.equal(details.open, false);
  assert.equal(byClass(details, 'bp-summary')[0].textContent, brief.policySummary);
  assert.equal(byClass(conditions, 'bp-count').length, 1);
});

test('resource meters distinguish missing and zero usage and retain actual over-limit totals', () => {
  const brief = P.fromBriefCases(fixture, 'brief-budget-exhausted', B).brief;
  const resources = [{k: 'usd', used: null, max: 8}, {k: 'minutes', used: 0, max: 60}, {k: 'tokens', used: 150, max: 100}];
  const result = {...brief.result, limits: {...brief.result.limits, resources}};
  const panel = V.render(doc, {result, policy: brief.policy, origin: 'synthetic'});
  const rows = byClass(panel, 'bp-row');
  const limit = label => rows.find(row => row.children[0].textContent === label);
  assert.equal(byClass(limit('Cost'), 'bp-meter').length, 0);
  assert.equal(byClass(limit('Time'), 'bp-meter')[0].value, 0);
  const meter = byClass(limit('Tokens'), 'bp-meter')[0];
  assert.equal(meter.value, meter.max);
  assert.equal(meter.max, 100);
  assert.match(words(limit('Tokens')), /150 of 100/);
});

test('an eligible case reads as eligible but not accepted', () => {
  const quality = byClass(renderCase('brief-rubric-pass'), 'bp-step')[2];
  assert.match(quality.className, /is-met/);
  assert.match(words(quality), /Eligible for acceptance\. Not accepted\./);
});

test('stale and ignored evaluations stay listed with why they do not count', () => {
  const panel = renderCase('brief-stale-evaluation');
  const rows = byClass(panel, 'bp-eval').map(words);
  assert.equal(rows.length, 2);
  assert.match(rows[0], /ver_1 · not counted: graded against another policy revision/);
  assert.match(rows[1], /ver_2 · not counted: graded a different candidate/);
  assert.match(words(byClass(renderCase('brief-missing-evidence'), 'bp-evals')[0]), /ver_2 · not counted: cites no sealed evidence/);
});

test('the simulation panel says its counters are not sealed evidence', () => {
  const brief = {deliver: [{kind: 'report', formats: ['md'], langs: []}], atLeast: {tests: 40}, atMost: {usd: 8}, measure: []};
  const pol = B.fromBrief(brief);
  const panel = V.render(doc, {policy: pol, result: B.evaluate(pol, {candidate: null, attempts: [], evaluations: []}, null), summary: B.summarize(pol), origin: 'simulation'});
  assert.match(words(panel), /Simulation · proposal \(#35\)/);
  assert.match(words(panel), /simulated progress, not sealed evidence/);
  assert.match(words(panel), /Wait for evidence/);
  assert.match(words(panel), /no limit set/);
  assert.match(words(byClass(panel, 'bp-step')[1]), /No attempt records/);
});

test('fixture text is never parsed as HTML', () => {
  assert.doesNotMatch(read('dist/brief-policy-view.js').replace(/^\s*\*.*$/gm, ''), /innerHTML|insertAdjacentHTML/);
});

test('the inspector and Brief form wire in the panel with no evaluations and no acceptance', () => {
  assert.ok(index.indexOf('<script src="brief-policy-view.js"></script>') > index.indexOf('<script src="brief-policy.js"></script>'));
  assert.match(index, /<link rel="stylesheet" href="brief-policy\.css">/);
  const call = index.slice(index.indexOf('const BP = window.CovenBriefPolicy'), index.indexOf("origin: 'simulation'}));") + 30);
  assert.match(call, /evaluate\(pol, \{candidate: null, attempts: \[\], evaluations: \[\], authorization: null, cancelled: false\}, null\)/);
  assert.doesNotMatch(call, /acceptance|accepted/i);
  assert.match(index, /done\.id = 'nmDone'/);
  assert.match(index, /BP\.summaryClauses\(policy\)/);
  const policy = B.fromBrief({deliver: [], atLeast: {}, atMost: {usd: 2}});
  assert.equal(B.summaryClauses(policy).join(' '), B.summarize(policy));
});

test('retention arithmetic requires one consistent report in days and preserves confirmed zero', () => {
  const {retentionShortfall} = require('../dist/brief-policy-view.js');
  const report = (configured, shortfall) => 'Required retention: 30 days\nConfigured retention: ' + configured + ' days\nRetention shortfall: ' + shortfall + ' days';
  for (const [configured, shortfall] of [[21, 9], [30, 0], [0, 30]]) {
    assert.deepEqual(retentionShortfall(report(configured, shortfall)), {required:30, configured, shortfall});
  }
  for (const invalid of [null, report(21, 0), report(21, 9).repeat(2), report(21, 9).replace('days', 'hours')]) {
    assert.equal(retentionShortfall(invalid), null);
  }
});

test('Brief status never borrows a familiar color, and pass stays neutral with a check', () => {
  const css = fs.readFileSync(path.join(__dirname, '../dist/brief-policy.css'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
  assert.doesNotMatch(css, /--fam-/);
  const pass = /--pass:#([0-9A-F]{6})/i.exec(html)[1].match(/../g).map(h => parseInt(h, 16));
  assert.ok(Math.max(...pass) - Math.min(...pass) <= 8, 'pass is a neutral grey, not a hue');
  assert.match(css, /\.bp-step\.is-met dd:first-of-type::before \{ content: '\\2713/);
  assert.match(css, /\.is-pass \.bp-v::before/);
});

test('a rounded tie explains the weighted shortfall without hiding the exact gate result', () => {
  const {policy, record} = fixture.cases['brief-rubric-pass'];
  const rubric = {scale: {min: 0, max: 1}, minScore: 1, aggregation: 'weighted-mean/1',
    criteria: ['clarity', 'accuracy'].map((id, i) => ({id, label: id, weight: i ? 1 : 1e17, anchors: {0: 'Low', 1: 'High'}}))};
  const input = {...fixture.policies[policy], rubric};
  const grade = accuracy => {
    const evaluations = [{...record.evaluations[0], scores: {clarity: 1, accuracy}}];
    const result = B.evaluate(input, {...record, evaluations}, Date.parse(fixture.asOf));
    return words(V.render(doc, {policy: input, result, origin: 'synthetic'}));
  };
  assert.match(grade(0), /The unrounded score is below the minimum/);
  assert.doesNotMatch(grade(1), /below the minimum/);
});

test('unreadable provenance stays visible as missing information without coercion', () => {
  const {policy, record} = fixture.cases['brief-rubric-pass'];
  const invalid = {toString: null};
  const evaluations = [{id: 'bad-ref', policyRevision: invalid, candidate: {digest: invalid, attempt: invalid},
    evaluator: {id: invalid, method: invalid}, evidence: [{id: invalid, digest: invalid}]}];
  const attempts = [{id: invalid, state: 'constructor', effects: 'unresolved'}];
  const input = fixture.policies[policy];
  const result = B.evaluate(input, {...record, attempts, evaluations}, Date.parse(fixture.asOf));
  const panel = words(V.render(doc, {policy: input, result, origin: 'synthetic'}));
  assert.match(panel, /bad-ref · not counted/);
  assert.match(panel, /Evidence \? \/ \?/);
  assert.doesNotMatch(panel, /function Object|\[object Object\]/);
});

test('finite rubric bounds and nonzero scores survive display rounding', () => {
  const {policy, record} = fixture.cases['brief-rubric-pass'];
  for (const [score, minScore, max] of [[1e307, 2e307, 3e307], [1e-7, 2e-7, 3e-7]]) {
    const rubric = {scale: {min: 0, max}, minScore, aggregation: 'weighted-mean/1',
      criteria: [{id: 'accuracy', label: 'Accuracy', weight: 1, anchors: {0: 'Low', [max]: 'High'}}]};
    const input = {...fixture.policies[policy], rubric};
    const evaluations = [{...record.evaluations[0], scores: {accuracy: score}}];
    const result = B.evaluate(input, {...record, evaluations}, Date.parse(fixture.asOf));
    const panel = words(V.render(doc, {policy: input, result, origin: 'synthetic'}));
    assert.ok(panel.includes('Score ' + score + ' of ' + max + ' · minimum ' + minScore), panel);
  }
});

test('the policy panel separates synthetic measurements from mission gates and shows correction history', () => {
  const brief = P.fromBriefCases(fixture, 'brief-outcome-refund', B).brief;
  const fixturePanel = V.render(doc, {...brief, origin:'synthetic'});
  assert.match(words(fixturePanel), /Synthetic comparison Below target in fixture/);
  assert.match(words(fixturePanel), /Superseded · batch-1 50000 USD cents.*Selected · batch-2 49500 USD cents/);
  assert.match(words(fixturePanel), /Correction requires review/);
  assert.match(words(fixturePanel), /Quality qualification Unknown.*Accepted completion Not recorded/);
  const simulation = V.render(doc, {...brief, origin:'simulation'});
  assert.doesNotMatch(words(simulation), /Synthetic comparison|batch-1|batch-2/);
  const policy = B.fromBrief({success:{...B.draftSuccess(), examples:7}});
  const panel = V.render(doc, {policy, origin:'simulation', result:B.evaluate(policy, {}, null)});
  assert.match(words(panel), /At least 7 verified examples Unknown/);
  assert.match(words(panel), /No verified observation for this revision/);
});

test('a sample meeting its target cannot mask a failed required review', () => {
  const f = structuredClone(fixture), id = 'brief-outcome-met';
  const {record, policy} = f.cases[id];
  const p = f.policies[policy];
  p.required = [{id:'hard', label:'Review'}];
  record.evaluations = [{id:'review', evaluator:{id:'fixture',method:'manual'}, evidence:[{id:'proof',digest:'demo'}],
    policyRevision:p.revision, candidate:record.candidate, conditions:{hard:'fail'}}];
  const brief = P.fromBriefCases(f, id, B).brief;
  const panel = words(V.render(doc, {...brief, origin:'synthetic'}));
  assert.equal(brief.result.eligible, false);
  assert.match(panel, /Stop and escalate.*Quality qualification Not met.*Accepted completion Not recorded/);
  assert.match(panel, /Synthetic comparison Met in fixture.*Mission qualification remains unmet\./);
  assert.doesNotMatch(panel, /Mission qualification remains unknown/);
  const original = P.fromBriefCases(fixture, id, B).brief;
  assert.match(words(V.render(doc, {...original, origin:'synthetic'})), /Mission qualification remains unknown\./);
});

test('a retained report needs a string receipt digest and labels one day correctly', async () => {
  const render = async receiptDigest => {
    const document = {createElement: tag => Object.assign(element(tag), {
      isConnected:true,
      addEventListener(event, fn) { this[event] = fn; },
      replaceChildren(...children) { this.textContent = ''; this.append(...children); }
    })};
    const card = V.retentionEvidence(document, 'a', () => ({
      attemptId:'a', verdict:'verified', reportSource:'mission-report', receiptDigest,
      report:'Required retention: 1 days\nConfigured retention: 0 days\nRetention shortfall: 1 days'
    }));
    const details = card.children.find(node => node.tagName === 'DETAILS');
    details.open = true;
    await details.toggle();
    return words(card);
  };
  const digest = 'sha256:' + '0'.repeat(64);
  for (const invalid of [[digest], {toString:null}]) {
    assert.match(await render(invalid), /Retention shortfall unknown.*Verification unavailable/);
  }
  assert.match(await render(digest), /1 day required · 0 configured · 1 day short/);
});
