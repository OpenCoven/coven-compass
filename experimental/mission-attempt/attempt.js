'use strict';

function createInspection(read, render) {
  let generation = 0;
  function clear() {
    generation++;
    render('Execution verification unavailable.', null);
  }
  async function open(selection) {
    clear();
    const current = generation;
    if (!selection) return;
    try {
      const result = await read(selection);
      if (generation !== current || !result ||
          result.principalId !== selection.principalId ||
          result.missionId !== selection.missionId ||
          result.attemptId !== selection.attemptId) return;
      if (result.verdict === 'unresolved') {
        render('Acknowledgment unresolved.', null);
      } else if (result.verdict === 'verified' &&
          /^sha256:[0-9a-f]{64}$/.test(result.receiptDigest) &&
          typeof result.report === 'string') {
        render('Execution receipt verified.', result);
      }
    } catch {
      // The view was cleared before the read.
    }
  }
  return {clear, open};
}

if (typeof module !== 'undefined') module.exports = {createInspection};
if (typeof window !== 'undefined') {
  const element = id => document.getElementById(id);
  const storageKey = 'compass-attempt-access';
  let access;
  try { access = sessionStorage.getItem(storageKey); } catch { /* Session storage can be unavailable. */ }
  const inspector = createInspection(async selection => {
    if (!access) return null;
    const response = await fetch('/api/mission-attempt?' + new URLSearchParams(selection), {
      method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: {Accept: 'application/json', Authorization: 'Bearer ' + access}
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) return null;
    return response.json();
  }, (status, result) => {
    element('status').textContent = status;
    element('mission').textContent = result?.missionId ?? '';
    element('attempt').textContent = result?.attemptId ?? '';
    element('digest').textContent = result?.receiptDigest ?? '';
    element('report').textContent = result?.report ?? '';
    element('details').hidden = !result;
  });
  function refresh() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (location.hostname !== '127.0.0.1' || document.hidden) return inspector.clear();
    if (params.has('access')) {
      const supplied = params.getAll('access');
      access = supplied.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(supplied[0]) ? supplied[0] : null;
      try {
        if (access) sessionStorage.setItem(storageKey, access);
        else sessionStorage.removeItem(storageKey);
      } catch { /* The current page can still use the in-memory session. */ }
      params.delete('access');
      const clean = new URL(location.href);
      clean.hash = params.toString();
      history.replaceState(history.state, '', clean);
    }
    const keys = ['principalId', 'missionId', 'attemptId'];
    const valid = keys.every(key => params.getAll(key).length === 1 &&
      /^[!-~]{1,255}$/.test(params.get(key)));
    if (!valid) return inspector.clear();
    return inspector.open(Object.fromEntries(keys.map(key => [key, params.get(key)])));
  }
  addEventListener('pagehide', inspector.clear);
  addEventListener('pageshow', refresh);
  addEventListener('hashchange', refresh);
  document.addEventListener('visibilitychange', refresh);
}
