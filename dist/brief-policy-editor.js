/*
 * Shared editor for New mission and Edit brief. Changes stay in brief.success
 * until the enclosing mission form saves them.
 */
(function (root, factory) {
  const api = factory(root && root.CovenBriefPolicy);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenBriefPolicyEditor = api;
}(typeof window !== 'undefined' ? window : null, function (injected) {
'use strict';

function render(doc, brief, onChange, policyApi, openSections = new Map()) {
  const BP = policyApi || injected || (typeof require === 'function' ? require('./brief-policy.js') : null);
  const el = (tag, cls, text) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  // shadcn Field, Input and Textarea markup on these native controls (ui/src/islands/form-fields.tsx), where the
  // islands are loaded; the page keeps every node, data-id and listener. The node tests render without it.
  const view = doc.defaultView;
  const part = (node, name, site) => (view && view.CompassUI && view.CompassUI.formPart ? view.CompassUI.formPart(node, name, site) : node);
  const box = el('section', 'bp-editor');
  box.setAttribute('data-id', 'bp-editor');
  const head = el('header', 'bp-editor-head');
  const title = el('h4', null, 'Success criteria');
  title.id = 'nmCriteriaTitle';
  box.setAttribute('aria-labelledby', title.id);
  head.append(title, el('span', 'bp-editor-source', 'Local simulation'));
  box.appendChild(head);

  const button = (text, id, click) => {
    const control = el('button', 'btn sm', text);
    control.type = 'button';
    control.setAttribute('data-id', id);
    control.addEventListener('click', click);
    return control;
  };
  function redraw(focusId) {
    const parent = box.parentNode;
    if (!parent) return;
    const next = render(doc, brief, onChange, BP, openSections);
    parent.replaceChild(next, box);
    next.querySelector('[data-id="' + focusId + '"]')?.focus();
  }

  if (brief.success === undefined) {
    const start = el('div', 'bp-editor-empty');
    start.append(el('p', 'bp-fine', 'Deliverables and minimum targets are required. You can also set evidence, a quality score or attempt limits.'),
      button('Add criteria', 'bp-add', () => { brief.success = BP.draftSuccess(); redraw('bp-c-review'); onChange?.(); }));
    box.appendChild(start);
    return box;
  }

  const s = brief.success;
  const fields = new Map(), sections = [];
  // FieldError's markup; the list stays a polite live region (its role="alert" is not copied).
  const errors = part(el('ul', 'bp-editor-errors'), 'error', 'criteria-errors');
  errors.id = 'nmSuccessErrors';
  errors.setAttribute('aria-live', 'polite');
  errors.setAttribute('tabindex', '-1');
  const actions = el('footer', 'bp-editor-actions');
  actions.appendChild(button('Remove criteria', 'bp-remove', () => { delete brief.success; openSections.clear(); redraw('bp-add'); onChange?.(); }));
  // normBrief preserves unreadable criteria as an invalid marker. Keep Save blocked
  // and Review errors focusable until the author explicitly removes them.
  if (s?.invalid === true) {
    errors.appendChild(el('li', null, 'The saved criteria could not be read. Remove them to enter new criteria or choose another template.'));
    box.append(errors, actions);
    return box;
  }
  function changed() {
    refresh();
    onChange?.();
  }
  function details(key, name, read, keys) {
    const group = el('details', 'bp-editor-section');
    const summary = el('summary');
    const value = el('span', 'bp-editor-meta');
    const body = el('div', 'bp-editor-body');
    summary.append(el('span', 'bp-editor-label', name), value);
    group.open = openSections.get(key) === true;
    group.addEventListener('toggle', () => { if (group.isConnected) openSections.set(key, group.open); });
    group.append(summary, body);
    sections.push({group, value, read, keys});
    return {group, body};
  }
  function register(input, key, description) {
    if (description) input.setAttribute('aria-describedby', description);
    if (key) fields.set(key, {input, description});
  }
  function field(parent, {label, value, id, apply, key, type = 'number', min, max, unit, description, labelText}) {
    const input = el('input');
    input.type = type;
    input.setAttribute('data-id', id);
    if (min !== undefined) input.setAttribute('min', min);
    if (max !== undefined) input.setAttribute('max', max);
    let wrap;
    if (type === 'checkbox') {
      // A horizontal Field that is still the checkbox's label, so a press anywhere on the card toggles it.
      wrap = part(el('label', 'bp-editor-choice'), 'field-horizontal');
      input.checked = Boolean(value);
      wrap.append(input, el('span', null, label));
    } else {
      // A Field: its label names the input by id, as the wrapping label did.
      wrap = part(el('div', 'bp-editor-field'), 'field', 'criteria-field');
      input.id = 'nmCriteria-' + id;
      input.value = value == null ? '' : String(value);
      part(input, 'input', 'criteria-input');
      const caption = part(el('label', 'bp-editor-label', label), 'label', 'criteria-label');
      caption.setAttribute('for', input.id);
      const control = el('span', 'bp-editor-input');
      control.appendChild(input);
      if (unit) {
        const suffix = el('span', 'bp-editor-unit', unit);
        suffix.setAttribute('aria-hidden', 'true');
        control.appendChild(suffix);
      }
      wrap.append(caption, control);
      if (labelText) input.setAttribute('aria-label', labelText);
    }
    register(input, key, description);
    input.addEventListener(type === 'checkbox' ? 'change' : 'input', () => {
      apply(type === 'checkbox' ? input.checked : type === 'number' ? (input.value === '' ? NaN : Number(input.value)) : input.value);
      changed();
    });
    parent.appendChild(wrap);
  }

  const required = part(el('fieldset', 'bp-editor-required'), 'set', 'criteria-set');
  required.appendChild(part(el('legend', null, 'Required evidence'), 'legend', 'criteria-legend'));
  const checks = el('div', 'bp-editor-grid');
  for (const [key, label] of Object.entries(BP.SUCCESS_CONDITIONS)) {
    field(checks, {label, type: 'checkbox', value: s.conditions.includes(key), id: 'bp-c-' + key,
      apply(on) { s.conditions = Object.keys(BP.SUCCESS_CONDITIONS).filter(id => id === key ? on : s.conditions.includes(id)); }});
  }
  const custom = details('custom', 'Custom evidence', () => (s.custom?.length || 0) + ' of ' + BP.SUCCESS_BOUNDS.custom + ' added', ['custom']);
  const customField = part(el('div', 'bp-editor-custom'), 'field', 'criteria-field');
  const note = part(el('p', 'bp-fine', 'One condition per line. Each can be up to ' + BP.SUCCESS_BOUNDS.customLength + ' characters.'), 'description');
  note.id = 'nmCustomEvidenceHint';
  const input = part(el('textarea'), 'textarea', 'criteria-textarea');
  input.rows = 3;
  input.id = 'nmCriteria-bp-custom';
  input.placeholder = 'e.g. Changelog reviewed by the release owner';
  input.setAttribute('data-id', 'bp-custom');
  input.value = (s.custom || []).join('\n');
  register(input, 'custom', note.id);
  input.addEventListener('input', () => { s.custom = input.value.split('\n').map(line => line.trim()).filter(Boolean); changed(); });
  const customLabel = part(el('label', 'bp-editor-label', 'Evidence conditions'), 'label', 'criteria-label');
  customLabel.setAttribute('for', input.id);
  customField.append(customLabel, input, note);
  custom.body.append(customField);
  required.append(checks, custom.group);

  const rubric = details('rubric', 'Quality rubric', () => !s.rubric ? 'Off' : Number.isFinite(s.rubric.minScore) ? s.rubric.minScore + '% minimum' : 'Score required',
    ['rubric', 'minScore', ...Object.keys(BP.SUCCESS_CRITERIA).flatMap(id => [id + '.weight', id + '.floor'])]);
  const scores = el('div', 'bp-editor-scores');
  const rubricDraft = s.rubric || BP.draftSuccess().rubric;
  field(rubric.body, {label: 'Use quality rubric', type: 'checkbox', value: s.rubric, id: 'bp-rubric', key: 'rubric',
    apply(on) { s.rubric = on ? rubricDraft : null; drawScores(); }});
  rubric.body.appendChild(scores);
  function drawScores() {
    scores.textContent = '';
    if (!s.rubric) return;
    field(scores, {label: 'Minimum weighted score', id: 'bp-min', key: 'minScore', value: s.rubric.minScore,
      min: 0, max: 100, unit: '%', labelText: 'Minimum weighted score (%)', apply(v) { s.rubric.minScore = v; }});
    const cards = el('div', 'bp-editor-grid');
    for (const row of s.rubric.criteria) {
      const criterion = BP.SUCCESS_CRITERIA[row.id];
      const card = part(el('fieldset', 'bp-editor-criterion'), 'set', 'criteria-set');
      const inputs = el('div', 'bp-editor-grid');
      const scale = el('dl', 'bp-editor-scale');
      for (const [score, meaning] of Object.entries(criterion.anchors)) {
        const item = el('div');
        item.append(el('dt', null, score), el('dd', null, meaning));
        scale.appendChild(item);
      }
      field(inputs, {label: 'Weight', labelText: criterion.label + ' weight', id: 'bp-w-' + row.id, key: row.id + '.weight', value: row.weight,
        min: 1, max: BP.SUCCESS_BOUNDS.weight, apply(v) { row.weight = v; }});
      field(inputs, {label: 'Score floor', labelText: criterion.label + ' score floor (%)', id: 'bp-f-' + row.id, key: row.id + '.floor', value: row.floor,
        min: 0, max: 100, unit: '%', apply(v) { row.floor = v; }});
      card.append(part(el('legend', null, criterion.label), 'legend', 'criteria-legend'), inputs, scale);
      cards.appendChild(card);
    }
    scores.appendChild(cards);
  }
  drawScores();

  const limits = details('limits', 'Attempt limits', () => [
    Number.isFinite(s.maxAttempts) ? s.maxAttempts + (s.maxAttempts === 1 ? ' attempt' : ' attempts') : 'Attempts required',
    s.deadline && s.deadline.replace('T', ' ').replace(/Z$/, ' UTC'),
  ].filter(Boolean).join(' · '), ['maxAttempts', 'deadline']);
  const limitFields = el('div', 'bp-editor-grid');
  field(limitFields, {label: 'Total attempts', id: 'bp-attempts', key: 'maxAttempts', value: s.maxAttempts,
    min: 1, max: BP.SUCCESS_BOUNDS.attempts, apply(v) { s.maxAttempts = v; }});
  field(limitFields, {label: 'Deadline (UTC, optional)', id: 'bp-deadline', key: 'deadline', type: 'datetime-local', value: s.deadline?.replace(/Z$/, ''),
    apply(v) { s.deadline = v ? v + 'Z' : null; }});
  limits.body.append(limitFields, el('p', 'bp-fine', 'Resource limits apply across all attempts.'));

  const outcome = details('outcome', 'Outcome target', () => s.examples == null ? 'Off' : 'Evaluation unavailable', ['examples']);
  const count = el('div', 'bp-editor-target');
  let examplesDraft = s.examples ?? 4;
  field(outcome.body, {label: 'Require verified examples', type: 'checkbox', id: 'bp-target', value: s.examples != null,
    apply(on) { s.examples = on ? examplesDraft : null; drawTarget(); }});
  outcome.body.appendChild(count);
  function drawTarget() {
    count.textContent = '';
    if (s.examples == null) return;
    field(count, {label: 'Verified examples', id: 'bp-examples', key: 'examples', value: s.examples,
      min: 1, max: BP.SUCCESS_BOUNDS.examples, description: 'nmOutcomeHint', apply(v) { s.examples = examplesDraft = v; }});
    const hint = part(el('p', 'bp-fine', 'Outcome targets await evaluation support. The result stays unknown.'), 'description');
    hint.id = 'nmOutcomeHint';
    count.appendChild(hint);
  }
  drawTarget();

  const advanced = el('div', 'bp-editor-advanced');
  advanced.append(rubric.group, limits.group, outcome.group);
  box.append(required, advanced, actions, errors);
  refresh();
  return box;

  function refresh() {
    const result = BP.normalizeSuccess(s);
    const invalid = new Set((result.issues || []).map(issue => issue.field));
    const messages = [...new Set(result.errors || [])];
    const signature = messages.join('\n');
    if (errors.getAttribute('data-errors') !== signature) {
      errors.setAttribute('data-errors', signature);
      errors.textContent = '';
      for (const message of messages) errors.appendChild(el('li', null, message));
    }
    for (const [key, {input: control, description}] of fields) {
      const bad = invalid.has(key);
      control.setAttribute('aria-invalid', String(bad));
      control.setAttribute('aria-describedby', [description, bad && errors.id].filter(Boolean).join(' '));
    }
    for (const {group, value, read, keys} of sections) {
      const bad = keys.some(key => invalid.has(key));
      group.setAttribute('data-invalid', String(bad));
      value.textContent = bad ? 'Review input' : read();
    }
  }
}

return Object.freeze({render});
}));
