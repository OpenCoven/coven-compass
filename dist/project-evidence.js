// Read only the selected Project's replay world. An absent health report says nothing about health.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenProjectEvidence = api;
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  const cache = new WeakMap();
  function summarize(project, queue) {
    const {world, applied, skippedEvents} = project;
    const previous = cache.get(project);
    if (previous && previous.world === world && previous.applied === applied && previous.skippedEvents === skippedEvents && previous.queue === queue) return previous.snapshot;

    // An imported recording that begins after founding may omit existing missions and agents.
    const complete = !skippedEvents && (!project.recorded || (applied > 0 && project.trace[0]?.type === 'project.founded'));
    let unhealthy = false, allHealthy = world.agents.size > 0;
    for (const agent of world.agents.values()) {
      if (agent.health === 'unhealthy') unhealthy = true;
      if (agent.health !== 'healthy') allHealthy = false;
    }
    const health = unhealthy ? 'Agent needs attention' : complete && allHealthy ? 'All agents healthy' : 'Health unknown';
    const priority = queue?.priority({[project.key]: project}, project.key);
    const blocker = priority ? approvalLabel(queue.attribution(project, priority.request)) : '';
    const snapshot = {health, blocker, complete, missions: world.missions.size, agents: world.agents.size};
    cache.set(project, {world, applied, skippedEvents, queue, snapshot});
    return snapshot;
  }
  function approvalLabel({approver}) {
    return 'Awaiting approval · ' + (approver === 'Not recorded' ? 'Approver not recorded' : approver);
  }
  function counts(summary) {
    const count = n => summary.complete ? String(n) : n ? 'Unknown (' + n + ' recorded)' : 'Unknown';
    return {missions: count(summary.missions), agents: count(summary.agents)};
  }

  function mount({getProject, current, scope, queue, familiar}) {
    const $ = id => document.getElementById(id);
    const summary = $('projectHealthSummary'), trigger = $('viewProjectEvidence');
    // The sheet is an island (ui/src/islands/project-evidence.tsx), in the page only while it is open. This
    // module draws it from a model and then fills its parts by ID.
    const model = {open: false, onSearch: () => filterMarks(), onClose: () => close()};
    const render = window.CompassUI.projectEvidence($('projectEvidenceHost'));
    let marks, blockers, search;
    const node = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    let pointed = '', openKey = '', opener, previousProject, previousSnapshot, dialogSnapshot, lastScope;
    function chosen() {
      return scope() === 'coven' && pointed && getProject(pointed) || current();
    }
    function filterMarks() {
      const terms = search.value.trim().toLowerCase().split(/\s+/);
      let visible = 0;
      for (const row of marks.children) {
        row.hidden = !terms.every(term => row.textContent.toLowerCase().includes(term));
        if (!row.hidden) visible++;
      }
      $('projectEvidenceTools').hidden = !marks.children.length;
      set($('projectEvidenceResult'), search.value.trim() ? visible + ' matching' : '');
      const empty = $('projectEvidenceNoMarks');
      empty.hidden = visible > 0;
      set(empty, marks.children.length ? 'No agents match your search.' : 'No agent marks in the available records.');
    }
    function drawMarks(project) {
      const world = project.world;
      const existing = new Map(Array.from(marks.children, row => [row.dataset.markId, row]));
      let anchor = marks.firstElementChild;
      for (const agent of world.agents.values()) {
        const id = String(agent.id), person = familiar(agent.fam);
        let row = existing.get(id);
        if (!row) {
          row = node('details'); row.dataset.markId = id;
          const label = node('summary');
          label.append(node('strong'), node('small'), node('span'));
          row.append(label, node('dl'));
        }
        const [identity, owner, status] = row.firstElementChild.children;
        const activity = {work:'Working', idle:'Idle', gate:'At gate'}[agent.state] || 'Unknown';
        set(identity, id);
        set(owner, person?.name || 'Familiar unknown');
        set(status, activity);
        if (status.dataset.activity !== agent.state) status.dataset.activity = agent.state;
        row.style.setProperty('--mark-color', person?.hue || 'var(--primary)');
        const mission = world.missions.get(agent.mission);
        const task = world.tasks.get(agent.task);
        const details = [['Mission', mission?.name || agent.mission || 'Unknown'],
          ['Health', agent.health || 'Unknown']];
        if (agent.task) details.push(['Task', task?.name || agent.task]);
        if (agent.doing && agent.doing !== activity) details.push(['Current work', agent.doing]);
        const body = row.lastElementChild, signature = JSON.stringify(details);
        if (body.dataset.details !== signature) {
          body.dataset.details = signature;
          body.replaceChildren(...details.flatMap(([name, value]) => [node('dt', name), node('dd', value)]));
        }
        if (row !== anchor) marks.insertBefore(row, anchor);
        anchor = row.nextElementSibling;
        existing.delete(id);
      }
      for (const row of existing.values()) {
        if (row.contains(document.activeElement)) $('closeProjectEvidence').focus({preventScroll:true});
        row.remove();
      }
      filterMarks();
    }
    function drawDialog(project, snapshot) {
      dialogSnapshot = snapshot;
      const tally = counts(snapshot);
      set($('projectEvidenceTitle'), project.key + ' evidence');
      set($('projectEvidenceMissions'), tally.missions);
      set($('projectEvidenceAgents'), tally.agents);
      const source = project.recorded ? 'Imported recording' : 'Local simulation';
      const coverage = project.skippedEvents ? ' · Some records could not be read' :
        !snapshot.complete ? ' · Founding not observed' : '';
      set($('projectEvidenceSource'), source + ' · Event ' + project.applied + ' of ' + project.trace.length + coverage);
      set($('projectEvidenceBrowseCount'), tally.agents);
      const pending = queue.pending(project.world);
      set($('projectEvidencePending'), String(pending.length) + (snapshot.complete ? '' : ' recorded'));
      const groups = new Map();
      for (const request of pending) {
        const key = request.mission;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(request);
      }
      const previouslyOpen = new Set(Array.from(blockers.querySelectorAll('details[open]'), el => el.dataset.request));
      const active = document.activeElement.closest('#projectEvidenceBlockers details')?.dataset.request;
      const scroller = blockers.closest('.project-evidence-body'), scroll = scroller.scrollTop;
      const fragment = document.createDocumentFragment();
      let restoreFocus;
      for (const [mission, requests] of groups) {
        const group = node('li');
        group.append(node('h4', project.world.missions.get(mission)?.name || mission || 'Mission unknown'));
        for (const request of requests) {
          const {approver, user, device} = queue.attribution(project, request);
          const row = node('details'), label = node('summary'), identity = node('span');
          identity.append(node('strong', request.title), node('small', approver === 'Not recorded' ? 'Approver not recorded' : approver));
          label.append(identity);
          row.dataset.request = String(request.id);
          row.open = previouslyOpen.has(row.dataset.request);
          const facts = node('dl');
          for (const [name, value] of [['Request', request.id], ['Evidence', request.detail || 'Not recorded'], ['User', user], ['Device', device]]) {
            facts.append(node('dt', name), node('dd', value));
          }
          row.append(label, facts);
          group.append(row);
          if (active === row.dataset.request) restoreFocus = label;
        }
        fragment.append(group);
      }
      if (!pending.length) fragment.append(node('li', snapshot.complete ? 'No pending requests.' : 'No confirmed pending requests in the available records.'));
      blockers.replaceChildren(fragment);
      if (active) (restoreFocus || $('closeProjectEvidence')).focus({preventScroll:true});
      scroller.scrollTop = scroll;
      drawMarks(project);
    }
    function update(preferred) {
      const nextScope = scope();
      if (lastScope !== nextScope) pointed = '';
      lastScope = nextScope;
      if (preferred && nextScope === 'coven') pointed = preferred;
      if (model.open) {
        const shown = getProject(openKey);
        if (!shown) close();
        else {
          const latest = summarize(shown, queue);
          if (dialogSnapshot !== latest) drawDialog(shown, latest);
        }
      }
      const project = chosen();
      if (!project) return;
      // The approval alert beside this bar may already name this Project's request. The bar then keeps
      // its own line for assistive technology only (.repeated in project-evidence.css).
      const alert = $('approvalPriority'), repeated = !alert.hidden && alert.dataset.project === project.key;
      const line = $('projectHealthBlocker');
      if (line.classList.contains('repeated') !== repeated) line.classList.toggle('repeated', repeated);
      const snapshot = summarize(project, queue);
      if (previousProject === project && previousSnapshot === snapshot) return;
      previousProject = project; previousSnapshot = snapshot;
      summary.dataset.project = project.key;
      set($('projectHealthName'), project.key);
      set($('projectHealthStatus'), snapshot.health);
      const blocker = $('projectHealthBlocker');
      blocker.hidden = !snapshot.blocker;
      set(blocker, snapshot.blocker);
      $('summary').title = [snapshot.health, snapshot.blocker].filter(Boolean).join(' · ');
    }
    function close() {
      if (!model.open) return;
      model.open = false; render(model);
      window.CovenMobileUI?.sync();
      const target = opener?.isConnected ? opener : opener?.dataset.id === 'cs-evidence' && document.querySelector('[data-id="cs-evidence"]');
      (target || trigger).focus({preventScroll:true});
    }
    function open(project, from) {
      opener = from; openKey = project.key;
      // A fresh sheet each time: an empty search, the agent list closed, nothing scrolled.
      if (model.open) { model.open = false; render(model); }
      model.open = true; render(model);
      window.CovenMobileUI?.sync();
      marks = $('projectEvidenceMarks'); blockers = $('projectEvidenceBlockers'); search = $('projectEvidenceSearch');
      drawDialog(project, summarize(project, queue));
      $('closeProjectEvidence').focus({preventScroll:true});
    }
    trigger.onclick = () => open(chosen(), trigger);
    update();
    return {update, open};
  }
  return {summarize, counts, mount};
});
