/*
 * The Coven daemon read: the projection source behind ?source=coven, and its page.
 *
 * Val's scoped D03 decision (#203) lets the Compass desktop app read the owner's local Coven daemon,
 * read-only. The app's Rust process does the reading (src-tauri/src/coven_read.rs) and exposes it as one
 * command, coven_snapshot, that takes no arguments. This module is the page side:
 *
 *   CovenRead.bridge(window)        the app's command as a function, or null in a browser
 *   CovenRead.createSource(options) {kind: 'coven', read(), current(), watch(listener)}: the projection seam
 *   CovenRead.renderStandalone(doc, options)
 *
 * Rules:
 *   - This module makes no request of any kind. It never calls fetch, XMLHttpRequest, WebSocket or
 *     EventSource. In a browser there is no command, so the read is unavailable ('desktop_only') and
 *     nothing is called at all.
 *   - The command is called with no arguments. Nothing on the page can choose a path, a URL or a socket.
 *   - What comes back is untrusted input: coven-projection.js validates it before anything is shown.
 *   - A failed read replaces what was shown. Rows from an earlier read are never kept on screen as
 *     current, and nothing falls back to the simulation or a fixture.
 *
 * Contract, field map and states: docs/handoff/17-coven-read-adapter.md.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CovenRead = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var COMMAND = 'coven_snapshot';
  var POLL_MS = 10000;
  // After a daemon changed mid-read, read again sooner: the page says it is reading again.
  var RECONCILE_MS = 1000;
  // The Rust side bounds its own reads. This only ends a command that never settles.
  var BRIDGE_TIMEOUT_MS = 45000;
  var TITLE = 'Coven Compass · Local Coven daemon';

  /** The desktop app's command, or null when this page is not inside the app. */
  function bridge(win) {
    var core = win && win.__TAURI__ && win.__TAURI__.core;
    if (!core || typeof core.invoke !== 'function') return null;
    return function () { return core.invoke(COMMAND); };
  }

  function diagnostic(error) {
    var text = typeof error === 'string' ? error : error && typeof error.message === 'string' ? error.message : '';
    return text ? text.slice(0, 200) : null;
  }

  /**
   * options.model    CovenDaemonProjection (required)
   * options.invoke   the command, from bridge(); null or absent means "not in the desktop app"
   * options.now, options.staleAfterMs, options.timers ({set, clear}), options.timeoutMs: for tests
   */
  function createSource(options) {
    var o = options || {}, model = o.model, invoke = typeof o.invoke === 'function' ? o.invoke : null;
    if (!model || typeof model.project !== 'function' || typeof model.unavailable !== 'function') {
      throw new TypeError('createSource needs the CovenDaemonProjection model');
    }
    var now = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    var timers = o.timers || {set: function (fn, ms) { return setTimeout(fn, ms); }, clear: function (id) { clearTimeout(id); }};
    var timeoutMs = typeof o.timeoutMs === 'number' ? o.timeoutMs : BRIDGE_TIMEOUT_MS;
    var snapshot = null;       // the last good snapshot, while it is the thing on screen
    var failure = null;        // the projection of the last failed read, while it is the thing on screen
    var previousInstance = null, shownInstance = null;
    var pending = null;

    /** What to show right now: the last result, aged against the clock. Null before the first read. */
    function current() {
      if (!invoke) return model.unavailable('desktop_only');
      if (failure) return failure;
      if (!snapshot) return null;
      return model.project(snapshot, {now: now(), staleAfterMs: o.staleAfterMs, previousInstance: previousInstance});
    }

    function fail(projection) { snapshot = null; failure = projection; return projection; }

    function settle(value) {
      if (!model.validSnapshot(value)) return fail(model.unavailable('bridge_failed', 'The snapshot was not in the expected form.'));
      if (value.state !== 'ok') return fail(model.project(value, {now: now()}));
      failure = null;
      snapshot = value;
      // Compare with the last daemon that was shown, even when failed reads came between.
      previousInstance = shownInstance;
      if (typeof value.daemon.instance === 'string') shownInstance = value.daemon.instance;
      return current();
    }

    function read() {
      if (!invoke) return Promise.resolve(model.unavailable('desktop_only'));
      if (pending) return pending;
      var timer = null;
      var call = new Promise(function (resolve, reject) {
        timer = timers.set(function () { reject(new Error('The command did not settle in time.')); }, timeoutMs);
        try { Promise.resolve(invoke()).then(resolve, reject); } catch (error) { reject(error); }
      });
      pending = call.then(settle).catch(function (error) {
        return fail(model.unavailable('bridge_failed', diagnostic(error)));
      }).then(function (projection) {
        timers.clear(timer);
        pending = null;
        return projection;
      });
      return pending;
    }

    /**
     * Poll and age. Calls listener(projection) after every read, and once more when a read that was shown
     * as fresh passes the freshness window before the next read lands. Returns a function that stops it.
     * In a browser the listener is called once with the desktop-only state and no timer is ever set.
     */
    function watch(listener, intervalMs) {
      var interval = typeof intervalMs === 'number' && intervalMs > 0 ? intervalMs : POLL_MS;
      var stopped = false, pollTimer = null, ageTimer = null;
      function emit(projection) {
        if (ageTimer !== null) { timers.clear(ageTimer); ageTimer = null; }
        var f = projection.freshness;
        if (projection.availability.state !== 'unavailable' && projection.availability.reason !== 'aged'
            && typeof f.ageMs === 'number' && typeof f.staleAfterMs === 'number') {
          ageTimer = timers.set(function () {
            ageTimer = null;
            var aged = current();
            if (!stopped && aged) emit(aged);
          }, Math.max(f.staleAfterMs - f.ageMs, 0) + 1);
        }
        listener(projection);
      }
      function poll() {
        pollTimer = null;
        read().then(function (projection) {
          if (stopped) return;
          emit(projection);
          if (!invoke) return;
          pollTimer = timers.set(poll, projection.availability.state === 'reconciling' ? Math.min(RECONCILE_MS, interval) : interval);
        });
      }
      poll();
      return function stop() {
        stopped = true;
        if (pollTimer !== null) timers.clear(pollTimer);
        if (ageTimer !== null) timers.clear(ageTimer);
        pollTimer = ageTimer = null;
      };
    }

    return {kind: 'coven', read: read, current: current, watch: watch};
  }

  var STYLE = [
    'body[data-projection-mode=coven]{margin:0;background:var(--background,#f6f4ef);color:var(--foreground,#1d1b16);font:15px/1.5 var(--f-body,system-ui,sans-serif)}',
    '.coven-read{box-sizing:border-box;max-width:960px;margin:0 auto;padding:24px 16px 48px;overflow-wrap:anywhere}',
    '.coven-read h1{font:400 28px/1.2 var(--f-display,Georgia,serif);margin:0 0 4px}',
    '.coven-read .cr-muted{color:var(--muted-foreground,#6b675e);margin:0 0 16px}',
    '.coven-read .cr-status{border:1px solid var(--border-strong,#c9c3b6);border-radius:var(--radius,10px);padding:12px 14px;margin:0 0 16px;background:var(--card,#fff)}',
    '.coven-read .cr-status[data-state=unavailable],.coven-read .cr-status[data-state=stale],.coven-read .cr-status[data-state=reconciling]{border-color:var(--attention,#c2410c)}',
    '.coven-read .cr-badge{display:inline-block;font:500 12px/1 var(--f-mono,ui-monospace,monospace);text-transform:uppercase;letter-spacing:.04em;margin-right:8px}',
    '.coven-read .cr-status p{margin:6px 0 0}',
    '.coven-read code{font:13px var(--f-mono,ui-monospace,monospace)}',
    '.coven-read a{color:inherit}',
  ].join('\n');

  var STATE_LABELS = {fresh: 'Coven daemon · fresh', stale: 'Coven daemon · stale', reconciling: 'Coven daemon · reconciling',
    unavailable: 'Unavailable', loading: 'Reading'};

  function element(doc, tag, props, children) {
    var node = doc.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      if (key === 'text') node.textContent = props[key];
      else node.setAttribute(key, props[key]);
    });
    (children || []).forEach(function (child) { if (child) node.appendChild(child); });
    return node;
  }

  function drawStatus(doc, status, projection) {
    var a = projection ? projection.availability : {state: 'loading', message: 'Reading the local Coven daemon…', hint: null, detail: null, reason: null};
    status.setAttribute('data-state', a.state === 'loading' ? 'unavailable' : a.state);
    if (a.reason) status.setAttribute('data-reason', a.reason); else status.removeAttribute('data-reason');
    status.textContent = '';
    status.appendChild(element(doc, 'span', {'class': 'cr-badge', text: STATE_LABELS[a.state] || a.state}));
    status.appendChild(doc.createTextNode(a.message));
    if (a.hint) status.appendChild(element(doc, 'p', {'class': 'cr-hint', text: a.hint}));
    if (a.detail) status.appendChild(element(doc, 'p', {'class': 'cr-muted cr-detail', text: 'Diagnostic: ' + a.detail}));
  }

  /**
   * Browser only. Replaces the simulation UI with the daemon read. Called by
   * CovenProjection.renderStandalone for ?source=coven. options.register receives the source.
   */
  function renderStandalone(doc, options) {
    var o = options || {}, win = doc.defaultView;
    doc.body.setAttribute('data-projection-mode', 'coven');
    var app = doc.getElementById('app');
    if (app) app.hidden = true;
    doc.head.appendChild(element(doc, 'style', {text: STYLE}));
    var source = createSource({model: o.model, invoke: o.invoke !== undefined ? o.invoke : bridge(win), now: o.now,
      staleAfterMs: o.staleAfterMs, timers: o.timers, timeoutMs: o.timeoutMs});
    if (typeof o.register === 'function') o.register(source);
    var status = element(doc, 'div', {'class': 'cr-status', role: 'status', 'aria-live': 'polite', 'data-state': 'unavailable'});
    doc.body.appendChild(element(doc, 'main', {'class': 'coven-read', 'aria-labelledby': 'projectionTitle'}, [
      element(doc, 'h1', {id: 'projectionTitle', text: TITLE}),
      element(doc, 'p', {'class': 'cr-muted', text: 'Projection source: coven. Read-only. The simulation is not running in this mode.'}),
      status,
      element(doc, 'p', {}, [element(doc, 'a', {href: '?source=simulation', text: 'Return to simulation'})]),
    ]));
    drawStatus(doc, status, null);
    return source.read().then(function (projection) {
      drawStatus(doc, status, projection);
      return projection;
    });
  }

  return Object.freeze({COMMAND: COMMAND, POLL_MS: POLL_MS, RECONCILE_MS: RECONCILE_MS, BRIDGE_TIMEOUT_MS: BRIDGE_TIMEOUT_MS, TITLE: TITLE,
    bridge: bridge, createSource: createSource, renderStandalone: renderStandalone});
}));
