// Map relationships use the replay world's council seats, task leads and assigned agents.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenFamiliarRelationships = api;
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';
  const participantCache = new WeakMap();
  function participants(project) {
    const w = project.world, cached = participantCache.get(project);
    if (cached && cached.world === w && cached.applied === project.applied) return cached.counts;
    const counts = new Map();
    for (const mission of w.missions.values()) for (const key of mission.seats) counts.set(key, 0);
    for (const task of w.tasks.values()) for (const key of task.leads) counts.set(key, 0);
    for (const agent of w.agents.values()) counts.set(agent.fam, (counts.get(agent.fam) || 0) + 1);
    participantCache.set(project, {world: w, applied: project.applied, counts});
    return counts;
  }
  function assignments(project, key) {
    const w = project.world, counts = new Map(), assigned = new Set(), tasks = new Map();
    for (const agent of w.agents.values()) {
      if (!agent.task) continue;
      counts.set(agent.task, (counts.get(agent.task) || 0) + 1);
      if (agent.fam === key) assigned.add(agent.task);
    }
    for (const task of w.tasks.values()) {
      if (!task.leads.includes(key) && !assigned.has(task.id)) continue;
      if (!tasks.has(task.mission)) tasks.set(task.mission, []);
      tasks.get(task.mission).push({id: task.id, name: task.name, agents: counts.get(task.id) || 0});
    }
    const rows = [];
    for (const mission of w.missions.values()) {
      const groups = tasks.get(mission.id) || [];
      if (!mission.seats.includes(key) && !groups.length) continue;
      rows.push({project: project.key, id: mission.id, name: mission.name, tasks: groups});
    }
    return rows;
  }

  let api, key, panel, title, summary, list, limit, more, selectedChip;
  let snapshots = new Map(), rows = [], membership = new Map(), generation = 0;
  const pageSize = 24;
  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function clear() {
    const origin = selectedChip;
    api.clear();
    origin?.focus({preventScroll: true});
  }
  function mount(options) {
    api = options;
    const chips = document.getElementById('atlasFamiliars');
    panel = element('section');
    panel.id = 'familiarRelationships'; panel.hidden = true;
    title = element('h2'); title.id = 'familiarRelationshipTitle'; title.tabIndex = -1;
    panel.setAttribute('aria-labelledby', title.id);
    const head = element('header');
    const close = element('button', 'Clear filter', 'btn sm');
    close.type = 'button'; close.dataset.clear = ''; close.addEventListener('click', clear);
    head.append(title, close);
    summary = element('p'); summary.setAttribute('role', 'status');
    list = element('ul');
    more = element('button', 'Show more missions', 'btn sm');
    more.type = 'button';
    more.addEventListener('click', () => {
      const firstNew = limit;
      limit += pageSize;
      render();
      list.children[firstNew]?.querySelector('button')?.focus();
    });
    panel.append(head, summary, list, more);
    chips.after(panel);
    for (const type of ['pointerdown', 'pointerup', 'click', 'wheel', 'dblclick']) panel.addEventListener(type, event => event.stopPropagation());
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); clear(); }
      event.stopPropagation();
    });
    chips.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' && event.target === selectedChip && !panel.hidden) {
        event.preventDefault(); event.stopPropagation(); (list.querySelector('button') || title).focus();
      }
    });
  }
  function render() {
    const name = api.familiar(key).name;
    title.textContent = name + '’s assignments';
    const count = rows.length;
    summary.textContent = count ? count + (count === 1 ? ' mission' : ' missions') : 'No missions for ' + name + ' in this view.';
    const previous = document.activeElement?.closest('#familiarRelationships [data-mission]');
    const items = document.createDocumentFragment();
    let restore = null;
    for (const row of rows.slice(0, limit)) {
      const li = element('li'), open = element('button');
      open.type = 'button'; open.dataset.project = row.project; open.dataset.mission = row.id;
      open.append(element('span', row.name), element('small', row.project));
      open.addEventListener('click', () => api.open(row.project, row.id));
      li.append(open);
      const groups = element('ul', null, 'relationship-tasks');
      for (const task of row.tasks) {
        const member = element('li', task.name + ' · ' + (task.agents ? task.agents + (task.agents === 1 ? ' agent' : ' agents') : 'Unstaffed'));
        member.dataset.task = task.id;
        groups.append(member);
      }
      if (!row.tasks.length) groups.append(element('li', 'No task groups recorded'));
      li.append(groups); items.append(li);
      if (previous && previous.dataset.project === row.project && previous.dataset.mission === row.id) restore = open;
    }
    list.replaceChildren(items);
    more.hidden = count <= limit;
    if (previous) (restore || title).focus({preventScroll: true});
  }
  function update() {
    if (!api) return;
    const next = api.highlighted();
    if (!next && !key) return;
    if (!next) {
      key = null; panel.hidden = true; delete panel.dataset.familiar;
      selectedChip?.removeAttribute('aria-controls'); selectedChip = null;
      snapshots.clear(); membership.clear(); rows = []; generation++;
      return;
    }
    const projects = api.scope() === 'coven' ? Object.values(api.projects) : [api.current()];
    const changed = key !== next || projects.length !== snapshots.size || projects.some(project => {
      const prior = snapshots.get(project);
      return !prior || prior.world !== project.world || prior.applied !== project.applied;
    });
    const familiar = api.familiar(next);
    panel.style.setProperty('--relationship-hue', familiar.hue);
    api.stage.style.setProperty('--relationship-hue', familiar.hue);
    if (!changed && title.textContent === familiar.name + '’s assignments') return;
    const switched = key !== next;
    if (switched) {
      selectedChip?.removeAttribute('aria-controls');
      selectedChip = Array.from(document.querySelectorAll('#atlasFamiliars [data-familiar]')).find(chip => chip.dataset.familiar === next);
      selectedChip?.setAttribute('aria-controls', panel.id);
      key = next; limit = pageSize;
    }
    snapshots = new Map(); membership = new Map(); rows = [];
    for (const project of projects) {
      const group = assignments(project, key);
      rows.push(...group);
      membership.set(project.key, new Set(group.map(row => row.id)));
      snapshots.set(project, {world: project.world, applied: project.applied});
    }
    generation++; panel.dataset.familiar = key; panel.hidden = false;
    render();
    if (switched) panel.scrollTop = 0;
  }
  function hasMission(project, mission) {
    return Boolean(membership.get(project)?.has(mission));
  }
  function markPreview(project, preview) {
    if (!key && !preview.relationshipGeneration) return;
    if (preview.relationshipGeneration === generation && preview.relationshipApplied === preview.applied) return;
    for (const [mission, item] of preview.missions) {
      if (key) item.node.dataset.familiarMatch = String(hasMission(project, mission));
      else delete item.node.dataset.familiarMatch;
    }
    preview.relationshipApplied = preview.applied;
    preview.relationshipGeneration = key ? generation : 0;
  }
  return {participants, assignments, mount, update, hasMission, markPreview};
});
