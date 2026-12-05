// The inspector owns the entry point. Playback remains in charge of map selection and time.
window.CovenHistoryView = function ({model, current, familiar, eventIcon, readSeal, showMoment, restoreInspector, importRecording, bookmark}) {
  const byId = id => document.getElementById(id);
  const dialog = byId('missionHistory'), back = byId('historyReturn'), list = byId('historyRows');
  const at = pos => state.project.trace[pos - 1];
  const {time, exact, headline: readableHeadline} = window.CovenEventPresentation;
  const moment = pos => pos === 0 ? 'Before the first event' : time(at(pos).t) + ' · ' + headline(at(pos));
  const pageSize = 25;
  let state = null, draft = null;
  const home = document.createComment('Mission History position');
  dialog.before(home);

  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(label, action) {
    const b = element('button', label, 'btn sm');
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  const detail = byId('historyDetail'), workspace = dialog.querySelector('.history-workspace');
  const feed = dialog.querySelector('.history-feed'), content = dialog.querySelector('.history-content');
  const wide = matchMedia('(min-width: 860px) and (min-height: 520px)');
  const titles = {
    'mission.opened': 'Mission opened', 'mission.closed': 'Mission closed', 'mission.renamed': 'Mission renamed',
    'mission.briefed': 'Brief updated', 'mission.paused': 'Mission paused', 'mission.resumed': 'Mission resumed',
    'mission.progress': 'Progress recorded', 'task.opened': 'Task opened', 'task.lead.added': 'Task lead added',
    'agent.assigned': 'Agent assignment recorded', 'agent.spawned': 'Agent joined', 'agent.retired': 'Agent retired',
    'agent.state': 'Agent activity updated', 'artifact.state': 'Deliverable updated', 'gate.requested': 'Decision requested',
    'gate.resolved': 'Decision recorded', 'familiar.report': 'Familiar reported', 'psyche.said': 'Psyche replied',
    'psyche.routed': 'Psyche routed a message', 'you.said': 'You sent a message', 'round.closed': 'Conversation closed',
    'project.stopped': 'Project stopped', 'project.resumed': 'Project resumed', 'project.renamed': 'Project renamed',
    'project.moved': 'Project moved', 'project.founded': 'Project created',
  };
  function eventTitle(event) { return titles[event.type] || (event.type === 'council.seated' ? 'Council seat recorded' : event.type); }
  function headline(event) {
    if (event.type === 'council.seated') return event.familiar ? familiar(event.familiar).name + ' joined the council' : 'Council seat recorded';
    const title = eventTitle(event);
    const subject = event.type === 'task.opened' ? event.name : event.type === 'gate.requested' ? event.title : event.agent;
    return readableHeadline(event, subject ? title + ' · ' + subject : title);
  }
  function setRangeOpen(open) {
    byId('historyRange').hidden = !open;
    byId('historyRangeToggle').setAttribute('aria-expanded', String(open));
    if (open) {
      draft = [state.start, state.end];
      byId('historyAdvanced').open = false;
      renderDraft();
    }
  }
  byId('historyRangeToggle').onclick = () => setRangeOpen(byId('historyRange').hidden);
  function placeDetail() {
    const selected = list.querySelector('[aria-expanded="true"]');
    const parent = state?.eventOnly || wide.matches || !selected ? workspace : selected.parentElement;
    if (detail.parentElement !== parent) {
      const focused = detail.contains(document.activeElement) && document.activeElement;
      parent.append(detail);
      if (focused) focused.focus({preventScroll: true});
    }
  }
  function inlineHost() {
    const host = byId('readerEventPane');
    return wide.matches && host?.parentElement.clientWidth >= 760 ? host : null;
  }
  function present(target) {
    const host = state.eventOnly && inlineHost();
    const inline = Boolean(host);
    const mode = inline ? 'inline' : state.eventOnly ? 'event' : 'history';
    if (dialog.open && dialog.dataset.mode !== mode) dialog.close();
    if (host && dialog.parentElement !== host) host.append(dialog);
    else if (!host && dialog.previousSibling !== home) home.after(dialog);
    dialog.dataset.mode = mode;
    if (!dialog.open) {
      target.autofocus = true;
      if (inline) dialog.show(); else dialog.showModal();
      target.autofocus = false;
    }
    window.CovenMobileUI?.sync();
    target.focus({preventScroll: true});
  }
  function adaptEventPane() {
    if (!dialog.open || !state.eventOnly || (dialog.dataset.mode === 'inline') === Boolean(inlineHost())) return;
    const focused = detail.contains(document.activeElement) && document.activeElement;
    present(focused || byId('historyEventTitle'));
  }
  wide.addEventListener('change', () => {
    if (!dialog.open) return;
    if (state.eventOnly) adaptEventPane();
    else if (wide.matches && detail.hidden) render();
    else placeDetail();
  });
  // The reader is mounted after History, so start observing its width only when it opens an event.
  const paneObserver = new ResizeObserver(adaptEventPane);
  const rangeKeys = ['start', 'end'];
  function renderDraft(source) {
    for (const [index, key] of rangeKeys.entries()) {
      const input = byId('history-' + key);
      const value = draft?.[index] ?? state[key];
      input.max = state.length;
      if (input !== source) input.value = Number.isFinite(value) ? value : '';
      byId('history-' + key + '-note').textContent =
        Number.isInteger(value) && value >= 0 && value <= state.length ? moment(value) : 'Choose an event from 0 to ' + state.length + '.';
    }
    byId('historyRangeError').hidden = true;
  }
  function stageBound(key, value) {
    if (byId('historyRange').hidden) setRangeOpen(true);
    draft[rangeKeys.indexOf(key)] = value;
    renderDraft();
  }
  for (const [index, key] of rangeKeys.entries()) {
    const input = byId('history-' + key);
    input.addEventListener('input', () => { draft[index] = input.valueAsNumber; renderDraft(input); });
    byId('history-' + key + '-cursor').onclick = () => {
      refreshEntries();
      stageBound(key, state.project.applied);
    };
  }
  byId('historyRangeReset').onclick = () => { draft = [0, state.length]; renderDraft(); };
  byId('historyRangeApply').onclick = () => {
    const [start, end] = draft;
    if (!draft.every(n => Number.isInteger(n) && n >= 0 && n <= state.length) || end < start) {
      const error = byId('historyRangeError');
      error.textContent = 'Choose valid event numbers with the end at or after the start.';
      error.hidden = false;
      return;
    }
    state.start = start;
    state.end = end;
    state.scroll = null;
    if (state.selected <= start || state.selected > end) state.selected = null;
    const visible = window.CovenMissionHistory.between(state.entries, start, end);
    state.page = Math.max(0, Math.floor(visible.findIndex(entry => entry.position === state.selected) / pageSize));
    setRangeOpen(false);
    render();
    byId('historyRangeToggle').focus();
  };
  function show(entry) {
    if (dialog.open) state.scroll = entry.position === state.selected ? {feed: feed.scrollTop, content: content.scrollTop, detail: detail.scrollTop} : null;
    else if (entry.position !== state.selected) state.scroll = null;
    state.selected = entry.position;
    const wasModal = dialog.open;
    if (wasModal) dialog.close();
    // Opening another Project on the map clears its previous inspector. Keep this investigation through that transition.
    const investigation = state;
    investigation.origin?.showMap?.();
    const exists = showMoment(investigation.project, investigation.mission, entry.time, entry.position);
    state = investigation;
    const summary = entry.changes.map(change => change.label + ' · ' + change.after).join('; ');
    byId('historyMapNote').textContent = 'Event ' + entry.position + ' · ' + entry.type + ' · ' +
      (summary || entry.details || time(entry.time)) + (exists ? '' : ' · Mission absent at this position.');
    const subject = byId('historySubject');
    const missionName = state.project.world.missions.get(state.mission)?.name || state.name || state.mission;
    const request = state.project.world.asks.get(at(entry.position).ask);
    subject.textContent = [missionName, request?.title].filter(Boolean).join(' · ');
    subject.hidden = !state.project.recorded;
    const index = state.entries.indexOf(entry);
    const previous = byId('historyBackEvent'), next = byId('historyForwardEvent');
    previous.disabled = index === 0;
    next.disabled = index === state.entries.length - 1;
    back.hidden = false;
    byId('historyBookmark').hidden = !state.project.recordingDigest;
    byId('bookmarkStatus').hidden = true;
    if (wasModal || document.activeElement === document.body) {
      const step = state.origin?.focusMapStep && [next, previous].find(button => !button.disabled);
      const target = step || byId('historyResume');
      target.focus({preventScroll: true});
    }
  }
  async function bookmarkMoment(position, status) {
    if (!state?.project.recordingDigest || !position) return;
    const {project, mission} = state;
    const missionPosition = project.trace.findIndex(event => event.type === 'mission.opened' && event.mission === mission) + 1;
    if (!missionPosition) return;
    const url = bookmark({scope: 'recording', digest: project.recordingDigest, missionPosition, position});
    status.hidden = false;
    status.textContent = 'Save the address in your browser bookmarks to return to this event.';
    try {
      await navigator.clipboard.writeText(url);
      if (location.href === url && status.isConnected) status.textContent = 'Moment link copied. Reopen it with the same recording.';
    } catch { /* The address bar remains usable when clipboard access is unavailable. */ }
  }
  byId('historyBookmark').onclick = () => bookmarkMoment(state?.selected, byId('bookmarkStatus'));
  function findBookmark(project, route) {
    const opener = project.trace[route.missionPosition - 1];
    if (opener?.type !== 'mission.opened' || !opener.mission || route.position > project.trace.length) return null;
    const entries = window.CovenMissionHistory.collect(model, project.trace, opener.mission, readSeal, {allEvents: true});
    const entry = entries.find(item => item.position === route.position);
    return entry && {mission: opener.mission, entries, entry};
  }
  function resumeBookmark(project, {mission, entries, entry}) {
    state = {project, mission, entries, length: project.trace.length, start: 0, end: project.trace.length,
      page: 0, selected: entry.position};
    show(entry);
    state.name = project.world.missions.get(mission)?.name || mission;
    byId('historyResume').focus();
  }
  for (const [id, delta] of [['historyBackEvent', -1], ['historyForwardEvent', 1]]) {
    byId(id).onclick = () => {
      const index = state.entries.findIndex(entry => entry.position === state.selected);
      const next = state.entries[index + delta];
      if (next) show(next);
    };
  }
  byId('historyLoad').onclick = () => byId('historyFile').click();
  byId('historyFile').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) await importRecording(file);
  };
  function selectEvent(entry, focusDetail = false) {
    const previous = list.querySelector('[aria-expanded="true"]');
    if (previous) previous.setAttribute('aria-expanded', 'false');
    const trigger = list.querySelector('[data-position="' + entry.position + '"]');
    trigger?.setAttribute('aria-expanded', 'true');
    state.selected = entry.position;
    const event = at(entry.position);
    const heading = element('h3', headline(event));
    heading.id = 'historyEventTitle'; heading.tabIndex = -1;
    const stamp = element('time', exact(entry.time).replace('T', ' ').replace(/Z$/, ' UTC'));
    if (Number.isFinite(entry.time)) stamp.dateTime = exact(entry.time);
    const meta = element('div', null, 'history-detail-meta');
    meta.append(stamp, element('span', 'Event #' + entry.position));
    detail.replaceChildren(heading, meta);
    if (entry.unknown) detail.append(element('p', entry.unknown, 'history-notice'));
    if (entry.changes.length) {
      const changes = element('dl', null, 'history-changes');
      for (const {label, before, after} of entry.changes) {
        const value = element('dd');
        value.append(element('span', before), document.createTextNode(' → '), element('b', after));
        changes.append(element('dt', label), value);
      }
      detail.append(changes);
    }
    const actor = [event.agent, event.familiar && familiar(event.familiar).name].filter(Boolean).join(' · ');
    if (actor) detail.append(element('p', actor, 'history-actor'));
    const activity = ['agent.state', 'agent.spawned', 'agent.retired'].includes(event.type);
    const description = activity ? event.doing : event.type === 'artifact.state' ? '' : entry.details;
    if (description && heading.textContent !== description) detail.append(element('p', description, 'history-fields'));
    if (entry.finalStatus === 'open') detail.append(element('p', state.project.skippedEvents ? 'Open after the last recognized event' :
      state.project.recorded ? 'Open at end of recording' : 'Open at latest event', 'history-notice'));
    if (entry.finalStatus === 'held' && !entry.relatedPosition) detail.append(element('p', 'Held when the mission closed'));
    const jump = button('Show on map', () => show(entry));
    jump.classList.add('history-map-action');
    jump.setAttribute('aria-label', 'Show event ' + entry.position + ' on map');
    const actions = element('div', null, 'history-actions');
    actions.append(jump);
    if (entry.relatedPosition) {
      const target = entry.relatedPosition;
      const link = button(entry.type === 'gate.requested' ? 'View resolution' : 'View request', () => show(state.entries.find(item => item.position === target)));
      link.title = 'Event ' + target;
      actions.append(link);
    }
    const source = element('details', null, 'history-source-event');
    const json = element('pre');
    const toggle = element('summary', 'Recorded event');
    toggle.append(element('small', entry.type, 'disclosure-preview'));
    source.append(toggle, element('p', exact(entry.time), 'history-exact'), json);
    const loadSource = () => { if (source.open && !json.textContent) json.textContent = JSON.stringify(event, null, 2); };
    const investigation = state;
    source.addEventListener('toggle', () => {
      loadSource();
      if (!source.isConnected || state !== investigation) return;
      state.expandedSource ??= new Set();
      if (source.open) state.expandedSource.add(entry.position); else state.expandedSource.delete(entry.position);
    });
    if (state.project.recordingDigest) {
      const status = element('p');
      status.hidden = true;
      status.setAttribute('role', 'status');
      source.append(button('Bookmark moment', () => bookmarkMoment(entry.position, status)), status);
    }
    source.open = state.expandedSource?.has(entry.position) ?? false;
    loadSource();
    function openHistory() {
      state.eventOnly = false;
      dialog.close();
      open(state.project, state.mission, state.name, state.origin);
    }
    if (state.eventOnly) actions.append(button('Mission history', openHistory));
    for (const key of rangeKeys) actions.append(button(key === 'start' ? 'Set start' : 'Set end', () => {
      if (state.eventOnly) openHistory();
      stageBound(key, entry.position);
      byId('historyRange').scrollIntoView({block: 'nearest'});
      byId('history-' + key + '-cursor').focus({preventScroll: true});
    }));
    detail.append(actions, source);
    detail.hidden = false;
    placeDetail();
    detail.scrollTop = 0;
    if (focusDetail) heading.focus();
  }
  function render() {
    const entire = state.start === 0 && state.end === state.length;
    const bounds = pos => pos ? time(at(pos).t) : 'Beginning';
    byId('historyRangeSummary').textContent = entire ? 'Entire recording' :
      bounds(state.start) + ' – ' + bounds(state.end);
    if (byId('historyRange').hidden) draft = null;
    renderDraft();
    if (state.eventOnly) {
      list.replaceChildren();
      const selected = state.entries.find(entry => entry.position === state.selected);
      if (selected) selectEvent(selected);
      return;
    }
    const entries = window.CovenMissionHistory.between(state.entries, state.start, state.end);
    const offset = state.page * pageSize, page = entries.slice(offset, offset + pageSize);
    byId('historyCount').textContent = state.end < state.start ? 'End must be at or after start.' :
      entries.length > pageSize ? 'Showing ' + (offset + 1) + '–' + (offset + page.length) + ' of ' + entries.length + ' matching events' :
      entries.length ? entries.length + (entries.length === 1 ? ' event' : ' events') : 'No mission events in this range.';
    workspace.append(detail); detail.hidden = true;
    list.replaceChildren();
    for (const entry of page) {
      const event = at(entry.position), group = entry.type.split('.')[0];
      const row = element('li');
      const trigger = button('', () => selectEvent(entry, true));
      trigger.className = 'history-event'; trigger.dataset.position = entry.position;
      trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', 'historyDetail');
      const mark = element('span', null, 'history-mark');
      mark.setAttribute('aria-hidden', 'true'); mark.innerHTML = eventIcon(group, event.familiar);
      if ((entry.type === 'mission.paused' && event.reason === 'limit') || (entry.type === 'gate.requested' && event.limit)) mark.classList.add('history-limit');
      const copy = element('span', null, 'history-event-copy');
      const metadata = element('span', null, 'history-event-meta');
      const clock = element('time', time(entry.time));
      if (Number.isFinite(entry.time)) clock.dateTime = exact(entry.time);
      const tied = at(entry.position - 1)?.t === entry.time || at(entry.position + 1)?.t === entry.time;
      metadata.append(clock);
      if (tied) metadata.append(element('span', '#' + entry.position));
      if (state.project.applied === entry.position) metadata.append(element('span', 'Replay position'));
      row.dataset.category = group;
      copy.append(element('strong', headline(event)), metadata);
      trigger.append(mark, copy); row.append(trigger); list.append(row);
    }
    const selected = page.find(entry => entry.position === state.selected) || (wide.matches && page[0]);
    if (selected) selectEvent(selected);
    byId('historyPrev').disabled = state.page === 0;
    byId('historyNext').disabled = offset + pageSize >= entries.length;
    byId('historyPages').hidden = entries.length <= pageSize;
  }
  function refreshEntries() {
    const {project, mission} = state;
    if (state.length === project.trace.length) return;
    const entire = state.start === 0 && state.end === state.length;
    state.entries = window.CovenMissionHistory.collect(model, project.trace, mission, readSeal, {allEvents: true});
    state.length = project.trace.length;
    if (entire) state.end = state.length;
  }
  function open(project, mission, name, origin = null) {
    const returning = !back.hidden && state?.project === project && state.mission === mission;
    if (!state || state.project !== project || state.mission !== mission) {
      state = {project, mission, start: 0, end: project.trace.length, page: 0, selected: null, length: -1};
    }
    if (origin && origin !== state.origin) {
      state.eventOnly = Boolean(origin.timeline);
      state.selected = origin.position;
      state.start = 0; state.end = project.trace.length;
    }
    state.origin = origin;
    refreshEntries();
    if (state.selected != null) {
      state.start = Math.min(state.start, state.selected - 1);
      state.end = Math.max(state.end, state.selected);
      const visible = window.CovenMissionHistory.between(state.entries, state.start, state.end);
      state.page = Math.max(0, Math.floor(visible.findIndex(entry => entry.position === state.selected) / pageSize));
    }
    state.name = name;
    byId('historyProject').textContent = project.key;
    byId('historyLabel').textContent = state.eventOnly ? 'Timeline event' : 'Mission history';
    byId('historyClose').textContent = origin ? origin.label || 'Back to Inbox' : 'Close';
    dialog.querySelector('.history-import').hidden = !!origin;
    byId('historyError').hidden = true;
    byId('historyTitle').textContent = name;
    if (!returning) {
      setRangeOpen(false);
      dialog.querySelector('.history-import').open = false;
      state.scroll = null;
    }
    byId('historySource').textContent = (project.recorded ? 'Imported recording' : project.sample ? 'Built-in sample · Local simulation' : 'Local simulation') + ' · ' + mission;
    byId('historyWarning').hidden = !project.skippedEvents;
    byId('historyWarning').textContent = project.skippedEvents ? 'Incomplete recording · ' + project.skippedEvents + ' unrecognized. Changes in skipped records are unknown.' : '';
    back.hidden = true;
    render();
    const target = returning && detail.querySelector('.history-map-action') ||
      (state.eventOnly ? byId('historyEventTitle') : origin && detail.querySelector('.history-map-action')) || byId('historyTitle');
    present(target);
    if (state.eventOnly) paneObserver.observe(byId('readerWorkspace'));
    if (returning && state.scroll) {
      feed.scrollTop = state.scroll.feed; content.scrollTop = state.scroll.content; detail.scrollTop = state.scroll.detail;
    } else if (origin || returning) {
      list.querySelector('[aria-expanded="true"]')?.scrollIntoView({block: 'nearest'});
      target.scrollIntoView({block: 'nearest'});
    } else { feed.scrollTop = 0; content.scrollTop = 0; }
  }
  function close() {
    dialog.close();
    if (state.origin) {
      const {resume} = state.origin;
      reset();
      resume();
    } else restoreInspector(state.mission);
  }
  byId('historyClose').onclick = close;
  dialog.addEventListener('cancel', ev => { ev.preventDefault(); close(); });
  dialog.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Escape' && dialog.dataset.mode === 'inline') { ev.preventDefault(); close(); }
  });
  byId('historyResume').onclick = () => {
    state.origin?.returnView?.();
    open(state.project, state.mission, state.name, state.origin);
  };
  for (const [id, delta] of [['historyPrev', -1], ['historyNext', 1]]) {
    byId(id).onclick = () => { state.page += delta; state.selected = null; state.scroll = null; render(); list.querySelector('button')?.focus(); };
  }
  function reset() {
    paneObserver.disconnect();
    if (dialog.open) dialog.close();
    home.after(dialog);
    back.hidden = true;
    state = null;
  }
  function syncPosition() {
    if (back.hidden || !state) return;
    const project = current();
    if (project !== state.project || project.applied !== state.selected || project.world.t !== at(state.selected).t ||
        project.sel !== (project.world.missions.has(state.mission) ? state.mission : null)) back.hidden = true;
  }
  return {open, reset, closeTimeline: () => { if (state?.origin?.timeline) reset(); }, syncPosition, findBookmark, resumeBookmark, eventTitle};
};
