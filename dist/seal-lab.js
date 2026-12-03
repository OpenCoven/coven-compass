/* Both labs use the same 2D renderers as the map, with an isolated sample council. */
(() => {
  'use strict';

  const council = [
    {key: 'astra', agents: 7}, {key: 'cody', agents: 10},
    {key: 'echo', agents: 6}, {key: 'charm', agents: 4},
  ];
  const missions = {
    planned: {label: 'Planned', progress: [0, 0, 0, 0], working: [0, 0, 0, 0], limit: 0},
    active: {label: 'Active', progress: [48, 82, 30, 25], working: [5, 8, 3, 2], limit: 57},
    needsYou: {label: 'Needs you', progress: [62, 92, 50, 40], working: [5, 8, 0, 2], limit: 72},
    stalled: {label: 'Stalled', progress: [62, 92, 50, 40], working: [5, 8, 3, 2], limit: 87},
    sealed: {label: 'Sealed', progress: [100, 100, 100, 100], working: [0, 0, 0, 0], limit: 72},
    broken: {label: 'Broken', progress: [62, 92, 50, 40], working: [0, 0, 0, 0], limit: 100},
  };
  const badges = {
    working: ['Working', 'active'], idle: ['Idle', 'active'], needsYou: ['Needs you', 'needsYou'],
    blocked: ['Blocked', 'broken'], unassigned: ['Unassigned', 'planned'],
  };
  const anatomy = {
    mission: [
      ['slice', 'Slice', 'A familiar’s share of assigned agents. Equal slices mean no assignments yet.'],
      ['progress', 'Bright arc', 'Progress on the selected familiar’s targets.'],
      ['outline', 'Outline', 'The mission state determines the pattern and color.'],
      ['limit', 'Coral arc', 'Token usage at or above the warning threshold.'],
    ],
    familiar: [
      ['identity', 'Glyph and color', 'Identify this familiar across every state.'],
      ['progress', 'Inner arc', 'Target progress, clockwise from the top.'],
      ['rim', 'Outer rim', 'Solid when working, dotted when idle, dashed when unassigned.'],
      ['attention', 'Attention marks', 'Paired pale marks show a request. Coral dashes show blocked work.'],
    ],
  };
  let api, dialog, seal, opener;
  const previews = {};
  let view = 'mission', selected = 0, selectedPart = null;
  const ui = {};
  const members = [];
  const scenarios = {mission: {}, familiar: {}};

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(cls, label, action) {
    const node = el('button', cls, label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }
  function disclosure(label, preview) {
    const node = el('details', 'csl-disclosure'), summary = el('summary', '', label);
    const value = el('small', 'disclosure-preview', preview), body = el('div', 'csl-disclosure-body');
    summary.append(value);
    node.append(summary, body);
    return {node, summary, value, body};
  }
  function changeText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function preset(scope, key, member = selected) {
    const base = scope === 'familiar' ? badges[key][1] : key;
    const source = missions[base];
    const values = {key, member, selected: member, base, progress: source.progress.slice(), working: source.working.slice(), limit: source.limit, request: null, transition: ''};
    previews[scope] = values;
    if (base === 'needsYou') {
      values.request = scope === 'familiar' ? member : 2;
      if (values.request !== 2) values.working[2] = missions.active.working[2];
      values.working[values.request] = 0;
    }
    if (scope === 'familiar' && key === 'idle') values.working[member] = 0;
  }
  function stateOf() {
    const {base, progress, working, limit} = previews[view];
    if (['planned', 'sealed', 'broken', 'needsYou'].includes(base)) return base;
    if (progress.every(value => value === 100)) return 'sealed';
    return limit / 100 >= api.WARN_AT || !working.some(Boolean) ? 'stalled' : 'active';
  }
  function specimen() {
    const values = previews[view];
    const state = stateOf();
    const assigned = state === 'planned' ? 0 : council.reduce((sum, member) => sum + member.agents, 0);
    let angle = -90;
    const wedges = council.map((member, i) => {
      const start = angle;
      angle += 360 * (assigned ? member.agents / assigned : 1 / council.length);
      return {
        k: member.key, a0: start, a1: angle,
        progress: values.progress[i] / 100,
        agents: assigned ? member.agents : 0,
        live: values.working[i],
        asking: i === values.request,
        blocked: state === 'broken',
      };
    });
    const burn = values.limit / 100;
    return {state, assigned, wedges, burn, warn: burn >= api.WARN_AT || state === 'broken'};
  }
  function explain(data, member, rim) {
    const identity = api.fam(member.k).name;
    if (view === 'familiar') return {
      'Needs you': identity + ' has a request in the Inbox. The outer rim shows paired marks.',
      Blocked: 'Work stopped at a limit. The outer rim turns coral and dashed.',
      Working: 'A solid rim shows that agents are working. The inner arc tracks targets.',
      Idle: 'Agents are assigned but idle. The outer rim uses dots.',
      Unassigned: 'No agents are assigned. The outer rim is faint and dashed.',
    }[rim];
    if (data.state === 'stalled') return data.warn
      ? 'Token usage crossed the warning threshold. The coral arc shows how much is used.'
      : 'No agents are working. The broken outline marks the pause.';
    if (data.state === 'needsYou') return api.fam(council[previews[view].request].key).name + ' has a request in the Inbox. The seal gains a double outline.';
    return {
      planned: 'No agents are assigned yet. The dashed outline marks a planned mission.',
      active: 'The solid outline marks active work.',
      sealed: 'Every target is met. The outline turns green and the inner ring gains dots.',
      broken: 'Work stopped at the token limit. Alternating dashes mark the stop.',
    }[data.state];
  }
  function memberShare(data, member) {
    return data.assigned ? Math.round(100 * member.agents / data.assigned) + '% share' : 'No assignments';
  }

  function updateLegend(data, member, identity, rim) {
    const values = previews[view];
    const familiar = view === 'familiar', active = ui.legend.node.open ? selectedPart : null;
    const progress = Math.round(member.progress * 100) + '%';
    const attention = rim === 'Needs you' || rim === 'Blocked';
    const label = {
      slice: memberShare(data, member), progress, outline: missions[data.state].label,
      limit: values.limit + '% used', identity: identity.name, rim,
      attention: attention ? rim : 'None',
    };
    for (const [key, part] of ui.parts[view]) {
      part.button.setAttribute('aria-pressed', String(active === key));
      changeText(part.value, label[key]);
    }

    const wedge = seal.wedges[selected];
    const marks = familiar ? [ui.glyph, ui.rings.progress, ui.badgeTrack, ui.rings.rim] :
      [...seal.wedges.flatMap(item => [item.share, item.progress]), ...ui.outlines, seal.limit];
    const highlighted = familiar ? {
      identity: [ui.glyph], progress: [ui.badgeTrack, ui.rings.progress], rim: [ui.rings.rim],
      attention: [ui.rings.rim],
    }[active] : {
      slice: [wedge.share], progress: [wedge.progress], outline: ui.outlines,
      limit: data.warn ? [seal.limit] : [],
    }[active];
    const previous = ui.dimmed;
    ui.dimmed = highlighted ? new Set(marks.filter(node => !highlighted.includes(node))) : new Set();
    for (const node of previous) if (!ui.dimmed.has(node)) node.classList.remove('csl-dim');
    for (const node of ui.dimmed) node.classList.add('csl-dim');

    ui.guide.style.display = 'none';
    const threshold = Math.round(api.WARN_AT * 100);
    let context = '';
    if (active === 'slice') context = data.assigned
      ? identity.name + ' · ' + member.agents + ' of ' + data.assigned + ' assigned agents.'
      : 'Equal slices show the planned council before agents are assigned.';
    if (active === 'progress') {
      context = identity.name + ' · ' + progress + ' target progress.';
      if (!familiar && member.progress === 0) {
        guide(wedge.progress, wedge.share, wedge.g.getAttribute('transform'));
        context += ' The dashed guide shows where the arc appears.';
      }
    }
    if (active === 'limit' && !data.warn) {
      guide(seal.limit);
      context = 'Warning starts at ' + threshold + '%. The dashed guide shows where the coral arc appears.';
    }
    if (active === 'attention' && !attention) context = 'Try Needs you or Blocked to see an attention pattern.';
    const part = ui.parts[view].get(active);
    changeText(ui.legendDescription, part ? part.description + (context ? ' ' + context : '') : '');
    changeText(ui.caption, part ? part.name + ' · ' + label[active] : 'Example preview');
  }

  function guide(mark, span = null, transform = null) {
    ui.guide.setAttribute('r', mark.getAttribute('r'));
    ui.guide.setAttribute('pathLength', mark.getAttribute('pathLength'));
    ui.guide.setAttribute('transform', transform || mark.getAttribute('transform') || '');
    const limit = span ? parseFloat(span.getAttribute('stroke-dasharray')) : 360;
    const dashes = [];
    for (let start = 0; start < limit; start += 8) dashes.push(Math.min(4, limit - start), Math.min(4, Math.max(0, limit - start - 4)));
    dashes.push(0, 360 - limit);
    ui.guide.setAttribute('stroke-dasharray', dashes.join(' '));
    ui.guide.style.display = '';
  }

  function adjust(field, next) {
    const values = previews[view];
    const before = stateOf();
    const oldWorking = values.working[selected], oldLimit = values.limit;
    const threshold = api.WARN_AT * 100;
    if (field === 'progress') values.progress[selected] = next;
    else if (field === 'working') values.working[selected] = next;
    else values.limit = next;
    let note = '';
    if (field === 'limit' && (oldLimit >= threshold) !== (next >= threshold)) {
      note = 'Token usage moved from ' + oldLimit + '% to ' + next + '%.';
    }
    if (field === 'working' && (oldWorking === 0 || next === 0)) {
      note = api.fam(council[selected].key).name + ' went from ' + oldWorking + ' to ' + next + ' working agents.';
    }
    if (field === 'progress' && before !== stateOf() && stateOf() === 'sealed') note = 'The final target reached 100%.';
    values.transition = note;
    refresh();
  }

  function refresh() {
    const values = previews[view];
    const data = specimen(), member = data.wedges[selected], identity = api.fam(member.k);
    const familiar = view === 'familiar';
    const description = api.drawFamiliarRings(ui.rings, member), rim = ui.rings.state;
    const status = familiar ? rim : missions[data.state].label;
    const working = data.wedges.reduce((sum, wedge) => sum + wedge.live, 0);
    const frozen = ['planned', 'sealed', 'broken'].includes(values.base);
    const requesting = member.asking;
    dialog.dataset.view = view;
    ui.face.style.setProperty('--hue', identity.hue);
    if (ui.glyph.dataset.key !== member.k) {
      ui.glyph.innerHTML = api.sigil(member.k);
      ui.glyph.dataset.key = member.k;
    }
    ui.face.style.display = familiar ? '' : 'none';
    ui.scene.style.display = familiar ? 'none' : '';
    ui.face.setAttribute('aria-label', identity.name + '. ' + description + '. ' + member.live + ' of ' + member.agents + ' agents working.');
    ui.scene.setAttribute('aria-label', 'Example mission. ' + status + '. ' + working + ' of ' + data.assigned + ' agents working. ' +
      data.wedges.map(wedge => api.fam(wedge.k).name + ' ' + Math.round(wedge.progress * 100) + '% target progress').join('. ') + '. ' +
      values.limit + '% of token limit used.');
    api.drawSeal(seal, data);
    updateLegend(data, member, identity, rim);

    ui.panel.setAttribute('aria-labelledby', 'csl-tab-' + view);
    ui.tabs.forEach(tab => {
      const on = tab.dataset.view === view;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    ui.scenario.value.textContent = familiar ? badges[values.key][0] : missions[values.key].label;
    ui.state.dataset.state = familiar ? rim : data.state;
    changeText(ui.state, status);
    changeText(ui.explanation, explain(data, member, rim));
    changeText(ui.transition, values.transition);
    ui.metricValues[0].textContent = familiar ? member.live + ' / ' + member.agents : working + ' / ' + data.assigned;
    ui.metricLabels[1].textContent = familiar ? 'Target progress' : 'Token limit used';
    ui.metricValues[1].textContent = (familiar ? values.progress[selected] : values.limit) + '%';
    ui.metricValues[1].classList.toggle('is-warning', !familiar && data.warn);
    ui.legend.value.textContent = familiar ? 'Glyph and rings' : 'Slices and outline';
    for (const scope of ['mission', 'familiar']) {
      ui.examples[scope].hidden = scope !== view;
      for (const [key, node] of Object.entries(scenarios[scope])) {
        node.setAttribute('aria-pressed', String(key === previews[scope].key));
      }
      ui.keys[scope].hidden = scope !== view;
    }
    members.forEach((item, i) => {
      const on = i === selected;
      item.button.setAttribute('aria-pressed', String(on));
      item.button.style.setProperty('--csl-hue', api.fam(council[i].key).hue);
      item.meter.hidden = familiar;
      item.meter.textContent = values.progress[i] + '%';
      item.meter.title = 'Target progress';
    });
    changeText(ui.memberSummary, identity.name + ' · ' + memberShare(data, member) + ' · ' + values.progress[selected] + '% target progress');
    ui.adjust.value.textContent = familiar ? identity.name + ' · Progress and agents' : 'Progress, agents and tokens';
    ui.inputs.style.setProperty('--csl-hue', identity.hue);
    ui.progress.value = values.progress[selected];
    ui.progressLabel.textContent = identity.name + ' target progress';
    ui.progressValue.textContent = values.progress[selected] + '%';
    ui.working.textContent = member.live;
    ui.working.setAttribute('aria-label', member.live + ' of ' + member.agents + ' agents working');
    ui.minus.disabled = frozen || requesting || member.live === 0;
    ui.plus.disabled = frozen || requesting || member.live === member.agents;
    ui.progress.disabled = frozen;
    ui.limitBlock.hidden = familiar;
    ui.limit.disabled = frozen;
    ui.limit.value = values.limit;
    ui.limitValue.textContent = values.limit + '%';
    ui.limitBlock.classList.toggle('is-warning', data.warn);
    ui.note.textContent = frozen ? 'Choose a working example to adjust these values.'
      : requesting ? 'This familiar is waiting on a decision.'
      : familiar ? '' : 'Warning at ' + Math.round(api.WARN_AT * 100) + '%.';
    ui.note.hidden = !ui.note.textContent;
  }

  function setView(next) {
    view = next;
    selected = previews[view].selected;
    selectedPart = null;
    ui.scenario.node.open = false;
    ui.adjust.node.open = false;
    ui.legend.node.open = false;
    ui.inspect.scrollTop = 0;
    refresh();
  }
  function choose(scope, key) {
    const before = ui.state.textContent;
    preset(scope, key);
    const label = scope === 'mission' ? missions[key].label : badges[key][0];
    if (before !== label) previews[scope].transition = before + ' → ' + label + ' example.';
    ui.scenario.node.open = false;
    refresh();
    ui.scenario.summary.focus({preventScroll: true});
  }

  function buildHeader() {
    const header = el('header', 'csl-header');
    const title = el('h2', '', 'Seal lab');
    title.id = 'cslTitle';
    const tabs = el('div', 'csl-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Lab preview');
    ui.tabs = [['mission', 'Mission seal'], ['familiar', 'Familiar badge']].map(([key, label]) => {
      const tab = button('csl-tab', label, () => setView(key));
      tab.id = 'csl-tab-' + key;
      tab.dataset.view = key;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'cslPanel');
      tabs.append(tab);
      return tab;
    });
    tabs.addEventListener('keydown', event => {
      const next = {ArrowRight: view === 'mission' ? 1 : 0, ArrowLeft: view === 'mission' ? 1 : 0, Home: 0, End: 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      ui.tabs[next].click();
      ui.tabs[next].focus();
    });
    const close = button('csl-close', '×', () => dialog.close());
    close.setAttribute('aria-label', 'Close Seal lab');
    header.append(title, tabs, close);
    return header;
  }
  function buildPreview() {
    const figure = el('figure', 'csl-specimen');
    ui.scene = api.svgEl('svg', {class: 'csl-scene', viewBox: '-50 -50 100 100', role: 'img'});
    seal = {g: api.svgEl('g', {}, ui.scene)};
    api.buildSeal(seal, specimen());
    ui.outlines = [...seal.g.querySelectorAll('.se-status, .se-status-inner')];
    ui.guide = api.svgEl('circle', {class: 'csl-guide', 'aria-hidden': 'true'}, ui.scene);
    ui.dimmed = new Set();
    ui.face = api.svgEl('svg', {class: 'csl-scene csl-face', viewBox: '-27 -27 54 54', role: 'img'});
    api.svgEl('circle', {r: 20, class: 'csl-face-base'}, ui.face);
    ui.rings = api.buildFamiliarRings(ui.face);
    ui.badgeTrack = ui.rings.g.querySelector('.fam-track');
    ui.glyph = api.svgEl('g', {class: 'csl-face-glyph', transform: 'scale(1.25)'}, ui.face);
    const caption = el('figcaption');
    ui.caption = el('span', '', 'Example preview');
    ui.legendDescription = el('p', 'csl-legend-reading');
    caption.setAttribute('role', 'status');
    caption.append(ui.caption, ui.legendDescription);
    figure.append(ui.scene, ui.face, caption);
    return figure;
  }
  function buildScenario() {
    ui.scenario = disclosure('Scenario');
    ui.examples = {};
    for (const [scope, options] of [['mission', missions], ['familiar', badges]]) {
      const group = el('div', 'csl-scenarios');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', scope === 'mission' ? 'Mission state examples' : 'Familiar activity examples');
      for (const [key, option] of Object.entries(options)) {
        const node = button('csl-state-btn', scope === 'mission' ? option.label : option[0], () => choose(scope, key));
        node.dataset.state = key;
        scenarios[scope][key] = node;
        group.append(node);
      }
      ui.examples[scope] = group;
      ui.scenario.body.append(group);
    }
    return ui.scenario.node;
  }
  function buildMembers() {
    const group = el('div', 'csl-members');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Familiar');
    council.forEach(({key}, i) => {
      const identity = api.fam(key);
      const node = button('', '', () => { selected = i; previews[view].selected = i; previews[view].transition = ''; refresh(); });
      node.style.setProperty('--csl-hue', identity.hue);
      node.setAttribute('aria-label', identity.name);
      const glyph = api.svgEl('svg', {viewBox: '-10 -10 20 20', 'aria-hidden': 'true'}, node);
      glyph.innerHTML = api.sigil(key);
      const meter = el('small', 'csl-member-progress');
      node.append(el('span', '', identity.name), meter);
      node.title = identity.name + (i === 0 ? ' · Mission lead' : '');
      group.append(node);
      members.push({button: node, meter});
    });
    return group;
  }
  function range(label, id, change) {
    const field = el('div', 'csl-range-field'), heading = el('div', 'csl-range-heading');
    const title = el('label', '', label), output = el('output');
    title.htmlFor = id;
    output.setAttribute('for', id);
    const input = el('input', 'csl-range');
    Object.assign(input, {id, type: 'range', min: 0, max: 100, step: 1});
    input.addEventListener('input', () => change(input.valueAsNumber));
    heading.append(title, output);
    field.append(heading, input);
    return {field, input, output, title};
  }
  function buildAdjustment() {
    ui.adjust = disclosure('Adjust preview');
    ui.inputs = el('div', 'csl-inputs');
    const progress = range('Target progress', 'cslProgress', value => adjust('progress', value));
    ui.progress = progress.input;
    ui.progressLabel = progress.title;
    ui.progressValue = progress.output;
    const stepper = el('div', 'csl-stepper');
    const move = delta => adjust('working', previews[view].working[selected] + delta);
    ui.minus = button('', '−', () => move(-1));
    ui.minus.setAttribute('aria-label', 'Fewer working agents');
    ui.plus = button('', '+', () => move(1));
    ui.plus.setAttribute('aria-label', 'More working agents');
    ui.working = el('output');
    stepper.append(ui.minus, ui.working, ui.plus);
    const working = el('div');
    working.append(el('span', 'csl-field-label', 'Working'), stepper);
    ui.inputs.append(progress.field, working);
    const limit = range('Token limit used', 'cslLimit', value => adjust('limit', value));
    ui.limit = limit.input;
    ui.limitValue = limit.output;
    ui.limitBlock = limit.field;
    ui.note = el('p', 'csl-note');
    const reset = button('csl-reset', 'Reset example', () => {
      const {key, member} = previews[view];
      selected = member;
      preset(view, key, member);
      refresh();
    });
    ui.adjust.body.append(ui.inputs, limit.field, ui.note, reset);
    return ui.adjust.node;
  }
  function buildLegend() {
    ui.legend = disclosure('Read the symbol');
    ui.keys = {};
    ui.parts = {};
    for (const [scope, entries] of Object.entries(anatomy)) {
      const list = el('div', 'csl-key');
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', scope === 'mission' ? 'Mission seal marks' : 'Familiar badge marks');
      const parts = new Map();
      for (const [key, name, description] of entries) {
        const control = button('csl-part', name, () => {
          selectedPart = selectedPart === key ? null : key;
          refresh();
        });
        const value = el('small');
        control.append(value);
        list.append(control);
        parts.set(key, {button: control, description, name, value});
      }
      ui.parts[scope] = parts;
      ui.keys[scope] = list;
      ui.legend.body.append(list);
    }
    ui.legend.node.addEventListener('toggle', refresh);
    return ui.legend.node;
  }
  function build() {
    dialog = el('dialog', 'csl-dialog');
    dialog.id = 'covenSealLab';
    dialog.setAttribute('aria-labelledby', 'cslTitle');
    const header = buildHeader();
    ui.panel = el('section', 'csl-panel');
    ui.panel.id = 'cslPanel';
    ui.panel.setAttribute('role', 'tabpanel');
    const inspect = ui.inspect = el('div', 'csl-inspect');
    const reading = el('div', 'csl-reading');
    reading.setAttribute('aria-live', 'polite');
    reading.setAttribute('aria-atomic', 'true');
    ui.state = el('h3', 'csl-status');
    ui.explanation = el('p', 'csl-explanation');
    ui.transition = el('p', 'csl-transition');
    reading.append(ui.state, ui.explanation, ui.transition);
    const metrics = el('dl', 'csl-metrics');
    ui.metricLabels = [];
    ui.metricValues = [];
    for (let i = 0; i < 2; i++) {
      const card = el('div'), label = el('dt', '', i === 0 ? 'Agents working' : ''), value = el('dd');
      card.append(label, value);
      ui.metricLabels.push(label);
      ui.metricValues.push(value);
      metrics.append(card);
    }
    ui.memberSummary = el('p', 'csl-member-summary');
    inspect.append(reading, metrics, buildMembers(), ui.memberSummary, buildScenario(), buildAdjustment(), buildLegend());
    ui.panel.append(buildPreview(), inspect);
    dialog.append(header, ui.panel);
    document.body.append(dialog);

    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') event.stopPropagation();
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      document.body.classList.remove('csl-open');
      if (opener?.isConnected) opener.focus({preventScroll: true});
      opener = null;
    });
    refresh();
  }

  function mount(renderer) {
    if (dialog) return;
    api = renderer;
    preset('mission', 'active');
    preset('familiar', 'working');
    build();
  }
  function open(invoker) {
    if (!dialog || dialog.open) return;
    opener = invoker || document.activeElement;
    selectedPart = null;
    for (const part of [ui.scenario, ui.adjust, ui.legend]) part.node.open = false;
    dialog.showModal();
    document.body.classList.add('csl-open');
    refresh();
    ui.inspect.scrollTop = 0;
    ui.tabs.find(tab => tab.dataset.view === view).focus({preventScroll: true});
  }
  window.CovenSealLab = Object.freeze({mount, open});
})();
