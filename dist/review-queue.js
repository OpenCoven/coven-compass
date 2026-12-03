// Project-local IDs may repeat. The stable tuple identifies a request at the current replay position.
(function (root) {
  function pending(world) {
    return Array.from(world.asks.values()).filter(request => request.status === 'open');
  }
  function rows(projects, familiarName, scope) {
    const result = [];
    for (const project of (scope ? [scope.project] : Object.keys(projects).sort())) {
      if (!Object.hasOwn(projects, project)) continue;
      const {world} = projects[project];
      for (const q of pending(world)) {
        if (scope && scope.kind !== 'project' && q.mission !== scope.mission) continue;
        result.push({
          key: JSON.stringify([project, q.id]), project, id: q.id, title: q.title, isLimit: Boolean(q.limit),
          mission: world.missions.get(q.mission)?.name || q.mission || '',
          familiar: q.fam ? familiarName(q.fam) : ''
        });
      }
    }
    return result;
  }
  // The oldest unresolved approval goes first. Opaque IDs provide reproducible ties across Projects.
  function priority(projects, onlyProject) {
    let result = null;
    for (const key of onlyProject == null ? Object.keys(projects) : [onlyProject]) {
      const project = projects[key];
      if (!project) continue;
      for (const request of project.world.asks.values()) {
        if (request.status !== 'open') continue;
        const time = Number.isFinite(request.t) ? request.t : Infinity;
        if (!result || time < result.time || (time === result.time && (key < result.key || (key === result.key && request.id < result.request.id)))) {
          result = {key, project, request, time};
        }
      }
    }
    return result;
  }
  function attribution(project, request) {
    const opening = project.trace.find((event, index) => index < project.applied && event.type === 'gate.requested' &&
      event.ask === request.id && event.mission === request.mission && event.t === request.t);
    const value = field => typeof opening?.[field] === 'string' && opening[field].trim() ? opening[field].trim() : 'Not recorded';
    return {user: value('user'), device: value('device'), approver: value('approver')};
  }
  // Positions count applied events. Refuse a link if the request's history is not unique.
  function decisionAt(trace, applied, request) {
    if (!request?.mission || request.status === 'open') return null;
    let opened = false, result = null;
    for (let i = 0; i < applied; i++) {
      const event = trace[i];
      if (opened && !result && event.type === 'mission.closed' && event.mission === request.mission) return null;
      if (event.ask !== request.id) continue;
      if (event.type === 'gate.requested') {
        if (opened || event.mission !== request.mission) return null;
        opened = true;
      } else if (event.type === 'gate.resolved') {
        if (!opened || result || (event.mission != null && event.mission !== request.mission)) return null;
        const decision = event.decision;
        if (decision !== 'held' && decision !== 'allowed_once' && decision !== 'allowed') return null;
        if (request.status !== (decision === 'held' ? 'held' : 'allowed')) return null;
        result = {position: i + 1, decision};
      }
    }
    return result;
  }
  const api = {pending, rows, decisionAt, priority, attribution};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CovenReviewQueue = api;
})(globalThis);
