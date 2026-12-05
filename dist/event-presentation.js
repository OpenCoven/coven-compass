// Shared display formatting for Timeline and Mission History. Positions remain recording ordinals.
window.CovenEventPresentation = (() => {
  const clock = new Intl.DateTimeFormat(undefined, {hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
  const time = stamp => Number.isFinite(stamp) ? clock.format(stamp) : 'Unknown time';
  const exact = stamp => Number.isFinite(stamp) ? new Date(stamp).toISOString() : 'Unknown time';
  function headline(event, fallback) {
    if (event.type === 'agent.state' && event.agent) {
      const action = {idle: 'went idle', work: 'started working', gate: 'reached a gate'}[event.state];
      return action ? 'Agent ' + event.agent + ' ' + action : fallback;
    }
    if (event.type === 'agent.spawned' && event.agent) return 'Agent ' + event.agent + ' joined';
    if (event.type === 'agent.retired' && event.agent) return 'Agent ' + event.agent + ' retired';
    if (event.type === 'artifact.state' && event.state) {
      const name = typeof event.artifact === 'string' && event.artifact || 'Deliverable';
      return name.charAt(0).toUpperCase() + name.slice(1) + ' ' + event.state;
    }
    if (event.type === 'gate.requested' && event.title) return event.title;
    return fallback;
  }
  function category(event) {
    if ((event.type === 'gate.requested' && event.limit) || (event.type === 'mission.paused' && event.reason === 'limit')) return 'limit';
    return event.type.split('.')[0];
  }
  return {time, exact, headline, category};
})();
