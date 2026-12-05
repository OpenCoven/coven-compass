// Mission fields at the selected replay position. The DOM and the replay cursor stay with the page.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenReaderModel = api;
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  const number = new Intl.NumberFormat('en-US', {maximumFractionDigits: 20});
  const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 20});
  const numeric = n => Number.isFinite(n) && n >= 0 ? n : null;
  function formatMinutes(n) {
    // Replay timestamps have millisecond precision. Preserve those milliseconds in the label.
    if (Number.isInteger(n) || Number.isInteger(n * 1000)) return number.format(n) + ' min';
    const ms = Math.round(n * 60000), wholeMinutes = Math.floor(ms / 60000);
    return (wholeMinutes ? wholeMinutes + ' min ' : '') + number.format((ms % 60000) / 1000) + ' s';
  }
  function compactMinutes(n) {
    if (n === 0) return '0 min';
    if (n < 1) return '<1 min';
    const minutes = Math.floor(n), hours = Math.floor(minutes / 60), remainder = minutes % 60;
    return hours ? number.format(hours) + ' h' + (remainder ? ' ' + remainder + ' min' : '') : minutes + ' min';
  }
  const resourceFields = {
    usd: {label: 'Budget', unit: 'USD', format: n => money.format(n), read: (_w, m) => m.prog?.usd},
    tokens: {label: 'Tokens', unit: 'tokens', format: n => number.format(n), read: (_w, m) => m.prog?.tokens},
    minutes: {label: 'Time', unit: 'minutes', format: formatMinutes, compact: compactMinutes, read: (w, m) =>
      Number.isFinite(w.t) && Number.isFinite(m.t0) ? Math.max(0, w.t - m.t0) / 60000 : null},
    agents: {label: 'Subagents', unit: 'subagents', format: n => number.format(n), read: (_w, m) => m.spawned}
  };
  function usage(world, mission, key) {
    return numeric(Object.hasOwn(resourceFields, key) ? resourceFields[key].read(world, mission) : mission.prog?.[key]);
  }
  function resources(world, mission) {
    const result = {};
    for (const [key, field] of Object.entries(resourceFields)) {
      const used = usage(world, mission, key), cap = numeric(mission.brief?.atMost?.[key]);
      const limit = cap > 0 ? cap : null, ratio = limit !== null && used !== null ? used / limit : null;
      const percent = ratio === null ? null : Math.round(100 * ratio);
      const usedText = used === null ? 'Usage unknown' : field.format(used);
      const limitText = limit === null ? 'Limit unset' : field.format(limit);
      const text = usedText + ' / ' + limitText + (percent === null ? '' : ' · ' + percent + '%');
      result[key] = {key, label: field.label, unit: field.unit, used, limit, ratio, percent, text, usedText, limitText};
    }
    return result;
  }
  function nearest(row) {
    let closest = null;
    for (const key of Object.keys(resourceFields)) {
      const metric = row.resources?.[key];
      if (metric?.ratio != null && (!closest || metric.ratio > closest.ratio)) closest = metric;
    }
    return closest;
  }
  function nearestText(row) {
    const metric = nearest(row);
    if (metric) return metric.label + ' · ' + metric.percent + '%';
    return Object.values(row.resources || {}).some(value => value.limit != null) ? 'Usage unknown' : 'Limit unset';
  }

  function pressure(row) {
    const metric = nearest(row);
    if (metric) return {metric, text: metric.ratio > 1 ? 'Over limit' : ''};
    const unknown = row.partial || Object.values(row.resources || {}).some(resource => resource.limit != null);
    return {metric: null, text: unknown ? 'Unknown' : 'No limit'};
  }
  function attention(row) {
    return row.needs > 0 || Boolean(row.blocker);
  }
  function matchesFilters(row, {projectFilter, stateFilter, leadFilter} = {}) {
    return (!projectFilter || row.project === projectFilter) &&
      (!stateFilter || row.state === stateFilter) && (!leadFilter || row.leadKey === leadFilter);
  }

  function textField(label, value, missing) {
    return {label, unit: 'text', value: row => value(row) || null, text: row => value(row) || missing};
  }
  const fields = {
    name: textField('Mission', row => row.name, 'Unnamed mission'),
    project: textField('Project', row => row.project, 'Unknown Project'),
    lead: textField('Lead familiar', row => row.lead, 'Unassigned'),
    state: textField('State', row => row.stateLabel, 'Unknown state'),
    needs: {label: 'Pending requests', unit: 'requests', value: row => numeric(row.needs),
      text: row => numeric(row.needs) === null ? 'Unknown' : String(row.needs)},
    nearest: {label: 'Nearest limit', unit: 'fraction of limit', value: row => nearest(row)?.ratio ?? null, text: nearestText}
  };

  const collator = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
  const compareId = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  function query(rows, {search = '', sort = 'needs', direction = 'desc', triage = false} = {}) {
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const sortField = Object.hasOwn(fields, sort) ? fields[sort] : null;
    const value = sortField?.value || (Object.hasOwn(resourceFields, sort) ? row => row.resources?.[sort]?.ratio : fields.needs.value);
    const selected = [];
    for (const row of rows) {
      if (terms.length) {
        const values = [row.id, row.council, row.state, ...Object.values(fields).map(field => field.text(row))];
        if (triage) values.push(row.requestTitle, row.blocker, pressure(row).text,
          row.needs === 0 ? 'None' : row.needs > 0 ? row.needs + ' to review' : 'Unknown');
        const words = values.join(' ').toLowerCase();
        if (!terms.every(term => words.includes(term))) continue;
      }
      selected.push({row, value: value(row)});
    }
    selected.sort((a, b) => {
      if (triage && sort === 'needs' && direction === 'desc' && attention(a.row) !== attention(b.row)) {
        return Number(attention(b.row)) - Number(attention(a.row));
      }
      // Missing values always follow known values. Use the raw IDs for deterministic ties even with duplicate names.
      if ((a.value == null) !== (b.value == null)) return a.value == null ? 1 : -1;
      const order = typeof a.value === 'string' ? collator.compare(a.value, b.value) : compareId(a.value, b.value);
      return order * (direction === 'asc' ? 1 : -1) || compareId(a.row.project, b.row.project) || compareId(a.row.id, b.row.id);
    });
    return selected.map(item => item.row);
  }

  // Include the recorded inputs to a mission's state (progress, deliverables and agent activity).
  // Each position is the number of applied records, including records outside the visible lanes.
  const eventLabels = {
    'mission.opened': 'Mission opened', 'mission.closed': 'Mission closed', 'mission.renamed': 'Mission renamed',
    'mission.paused': 'Mission paused', 'mission.resumed': 'Mission resumed', 'mission.briefed': 'Brief updated',
    'mission.progress': 'Progress recorded', 'artifact.state': 'Deliverable updated', 'agent.spawned': 'Agent joined',
    'agent.retired': 'Agent retired', 'agent.state': 'Agent activity updated', 'council.seated': 'Council seat recorded',
    'gate.requested': 'Request opened', 'gate.resolved': 'Request resolved', 'project.stopped': 'Project stopped',
    'project.resumed': 'Project resumed'
  };
  function timeline(project, model) {
    const world = model.newWorld(), entries = [];
    function add(event, position, mission, detail = '') {
      entries.push({mission: mission.id, name: mission.name, position, t: event.t, type: event.type, label: eventLabels[event.type], detail});
    }
    for (let i = 0; i < project.applied && i < project.trace.length; i++) {
      const event = project.trace[i], position = i + 1, type = event.type;
      world.t = event.t;
      const request = world.asks.get(event.ask), priorStatus = request?.status;
      const agent = world.agents.get(event.agent);
      const id = type === 'gate.resolved' ? request?.mission : (agent?.mission ?? event.mission);
      const before = world.missions.get(id), stopped = world.stopped;
      model.apply(world, event);
      if (!Object.hasOwn(eventLabels, type)) continue;
      if (type === 'project.stopped' || type === 'project.resumed') {
        if (stopped !== world.stopped) for (const mission of world.missions.values()) add(event, position, mission);
        continue;
      }
      const mission = world.missions.get(id) || before;
      if (!mission) continue;
      let detail = '';
      if (type === 'gate.requested') {
        const opened = world.asks.get(event.ask);
        if (request || !opened) continue;
        detail = opened.title;
      } else if (type === 'gate.resolved') {
        if (priorStatus !== 'open' || request.status === 'open') continue;
        detail = (request.status === 'held' ? 'Held' : 'Allowed') + ' · ' + request.title;
      } else if (type === 'agent.spawned' || type === 'agent.state' || type === 'agent.retired') {
        if (type === 'agent.spawned' ? agent || !world.agents.has(event.agent) : !agent) continue;
        detail = [event.agent, event.doing || event.state].filter(Boolean).join(' · ');
      } else {
        detail = event.name || event.reason || event.familiar || [event.artifact, event.state].filter(Boolean).join(' · ');
      }
      add(event, position, mission, detail);
    }
    return entries;
  }
  return {resourceFields, usage, resources, nearest, pressure, attention, matchesFilters, fields, query, timeline};
});
