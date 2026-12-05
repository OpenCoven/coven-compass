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
    const summary = $('projectHealthSummary'), trigger = $('viewProjectEvidence'), dialog = $('projectEvidence');
    const marks = $('projectEvidenceMarks'), blockers = $('projectEvidenceBlockers');
    const search = $('projectEvidenceSearch');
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
      search.parentElement.hidden = !marks.children.length;
      set($('projectEvidenceResult'), search.value.trim() ? visible + ' matching' : '');
      const empty = $('projectEvidenceNoMarks');
      empty.hidden = visible > 0;
      set(empty, marks.children.length ? 'No agents match your search.' : 'No agent marks in the available records.');
    }
    search.addEventListener('input', filterMarks);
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
      set($('projectEvidenceSource'), project.skippedEvents ? 'Incomplete recording · Some records could not be read.' :
        project.recorded && !snapshot.complete ? 'Incomplete recording · Project founding has not been observed.' :
        project.recorded ? 'Imported recording · Current replay position' : 'Local simulation · Current replay position');
      const fragment = document.createDocumentFragment();
      const pending = queue.pending(project.world);
      set($('projectEvidencePending'), pending.length ? pending.length + ' pending' : '');
      for (const request of pending) {
        const attribution = queue.attribution(project, request), item = node('li'), mission = project.world.missions.get(request.mission);
        const status = node('span', approvalLabel(attribution));
        status.className = 'evidence-approval';
        item.append(node('strong', request.title), status,
          node('small', (mission?.name || request.mission || 'Mission unknown') + ' · Request ' + request.id));
        fragment.append(item);
      }
      if (!pending.length) fragment.append(node('li', project.skippedEvents ? 'No confirmed pending requests in the available records.' : 'No pending requests recorded.'));
      blockers.replaceChildren(fragment);
      drawMarks(project);
    }
    function update(preferred) {
      const nextScope = scope();
      if (lastScope !== nextScope) pointed = '';
      lastScope = nextScope;
      if (preferred && nextScope === 'coven') pointed = preferred;
      if (dialog.open) {
        const shown = getProject(openKey);
        if (!shown) close();
        else {
          const latest = summarize(shown, queue);
          if (dialogSnapshot !== latest) drawDialog(shown, latest);
        }
      }
      const project = chosen();
      if (!project) return;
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
      dialog.close();
      const target = opener?.isConnected ? opener : opener?.dataset.id === 'cs-evidence' && document.querySelector('[data-id="cs-evidence"]');
      (target || trigger).focus({preventScroll:true});
    }
    function open(project, from) {
      opener = from; openKey = project.key;
      search.value = '';
      marks.replaceChildren(); drawDialog(project, summarize(project, queue)); dialog.showModal();
      $('closeProjectEvidence').focus({preventScroll:true});
    }
    trigger.onclick = () => open(chosen(), trigger);
    $('closeProjectEvidence').onclick = close;
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('keydown', event => event.stopPropagation());
    update();
    return {update, open};
  }
  return {summarize, counts, mount};
});
