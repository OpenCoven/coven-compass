// Workspace parameters live in the query. The fragment belongs to mission navigation.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./reader-model.js') : root.CovenReaderModel);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CovenReaderNavigation = api;
})(globalThis, function (model) {
  'use strict';
  const displays = ['map', 'table', 'timeline', 'compare'];
  function read(url, preference) {
    const p = url.searchParams;
    const display = p.get('display') || (!url.hash && preference);
    let moment = null;
    try {
      const at = JSON.parse(p.get('at'));
      if (Array.isArray(at) && at.length === 3 && typeof at[0] === 'string' && Number.isSafeInteger(at[1]) && at[1] >= 0 && Number.isFinite(at[2])) moment = at;
    } catch { /* An invalid moment is reported by the workspace. */ }
    return {
      display: displays.includes(display) ? display : 'map',
      search: p.get('find') || '',
      sort: Object.hasOwn(model.fields, p.get('sort')) ? p.get('sort') : 'needs',
      descending: p.get('order') !== 'asc',
      measure: ['minutes', 'tokens'].includes(p.get('measure')) ? p.get('measure') : 'usd',
      familiar: p.get('owner') || null,
      projectFilter: p.get('missionProject') || '',
      stateFilter: p.get('missionState') || '',
      leadFilter: p.get('missionLead') || '',
      attentionOnly: p.get('attention') === '1',
      domain: p.get('domain') === 'coven' ? 'coven' : null,
      moment,
    };
  }
  function write(url, state) {
    const p = url.searchParams;
    p.set('display', state.display);
    for (const [key, value] of Object.entries({
      find: state.search, sort: state.sort !== 'needs' && state.sort,
      order: !state.descending && 'asc', measure: state.measure !== 'usd' && state.measure,
      missionProject: state.projectFilter, missionState: state.stateFilter, missionLead: state.leadFilter,
      attention: state.attentionOnly && '1', owner: state.familiar, domain: state.domain, at: state.moment && JSON.stringify(state.moment),
    })) {
      if (value) p.set(key, value); else p.delete(key);
    }
    return url;
  }
  function sources(url, moment) {
    const p = url.searchParams;
    if (!p.has('files') && !p.has('file')) return [];
    try {
      const records = p.has('files') ? JSON.parse(p.get('files')) : [[moment?.[0], p.get('file')]];
      if (!Array.isArray(records) || !records.every(pair => Array.isArray(pair) && pair.length === 2 &&
          typeof pair[0] === 'string' && pair[0].length && !(pair[0] in Object.prototype) &&
          typeof pair[1] === 'string' && /^[a-f0-9]{64}$/.test(pair[1]))) return null;
      return new Set(records.map(([key]) => key)).size === records.length ? records : null;
    } catch { return null; }
  }
  return {read, write, sources};
});
