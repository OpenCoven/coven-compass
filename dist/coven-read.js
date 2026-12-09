/*
 * The Coven daemon read: the projection source behind ?source=coven, and its page.
 *
 * Val's scoped D03 decision (#203) lets the Compass desktop app read the owner's local Coven daemon,
 * read-only. The app's Rust process does the reading (src-tauri/src/coven_read.rs) and exposes it as one
 * command, coven_snapshot, that takes no arguments. This module is the page side:
 *
 *   CovenRead.bridge(window)        the app's command as a function, or null in a browser
 *   CovenRead.createSource(options) {kind: 'coven', read(), current(), watch(listener) → {stop, refresh}}: the projection seam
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
     * as fresh passes the freshness window before the next read lands. Returns {stop, refresh}: refresh reads
     * now and restarts the interval from that read, so a reread asked for by hand keeps the same schedule.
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
        if (pollTimer !== null) { timers.clear(pollTimer); pollTimer = null; }
        return read().then(function (projection) {
          if (stopped) return projection;
          emit(projection);
          if (!invoke) return projection;
          if (pollTimer !== null) timers.clear(pollTimer);
          pollTimer = timers.set(poll, projection.availability.state === 'reconciling' ? Math.min(RECONCILE_MS, interval) : interval);
          return projection;
        });
      }
      function stop() {
        stopped = true;
        if (pollTimer !== null) timers.clear(pollTimer);
        if (ageTimer !== null) timers.clear(ageTimer);
        pollTimer = ageTimer = null;
      }
      poll();
      return {stop: stop, refresh: poll};
    }

    return {kind: 'coven', read: read, current: current, watch: watch};
  }

  var STYLE = [
    'body[data-projection-mode=coven]{margin:0;background:var(--background,#f6f4ef);color:var(--foreground,#1d1b16);font:15px/1.5 var(--f-body,system-ui,sans-serif)}',
    '.coven-read{box-sizing:border-box;max-width:1180px;margin:0 auto;padding:24px 16px 48px;overflow-wrap:break-word}',
    '.coven-read h1{font:400 28px/1.2 var(--f-display,Georgia,serif);margin:0 0 4px}',
    '.coven-read h2{font:500 18px/1.3 var(--f-body,system-ui,sans-serif);margin:28px 0 8px}',
    '.coven-read p{margin:0 0 10px}',
    '.coven-read .cr-muted{color:var(--muted-foreground,#6b675e)}',
    '.coven-read .cr-status{border:1px solid var(--border-strong,#c9c3b6);border-radius:var(--radius,10px);padding:12px 14px;margin:12px 0;background:var(--card,#fff)}',
    '.coven-read .cr-status[data-state=unavailable],.coven-read .cr-status[data-state=stale],.coven-read .cr-status[data-state=reconciling]{border-color:var(--attention,#c2410c)}',
    '.coven-read .cr-badge{display:inline-block;font:500 12px/1 var(--f-mono,ui-monospace,monospace);text-transform:uppercase;letter-spacing:.04em;margin-right:8px}',
    '.coven-read .cr-status p{margin:6px 0 0}',
    '.coven-read .cr-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:0 0 4px}',
    '.coven-read .cr-button{font:inherit;min-height:44px;padding:8px 16px;border:1px solid var(--border-strong,#c9c3b6);border-radius:var(--radius,10px);background:var(--card,#fff);color:inherit;cursor:pointer}',
    '.coven-read .cr-button:focus-visible,.coven-read a:focus-visible{outline:2px solid var(--ring,#1d1b16);outline-offset:2px}',
    '.coven-read a{color:inherit;display:inline-block;padding:10px 0}',
    '.coven-read code,.coven-read .cr-mono{font:13px var(--f-mono,ui-monospace,monospace);overflow-wrap:anywhere}',
    '.coven-read .cr-status,.coven-read .cr-missing{overflow-wrap:anywhere}',
    '.coven-read .cr-missing{color:var(--muted-foreground,#6b675e);font-style:italic}',
    '.coven-read dl{display:grid;grid-template-columns:minmax(10em,18em) 1fr;gap:4px 16px;margin:0}',
    '.coven-read dt{color:var(--muted-foreground,#6b675e)}',
    '.coven-read dd{margin:0}',
    '.coven-read .cr-scroll{overflow-x:auto}',
    '.coven-read .cr-table{width:100%;border-collapse:collapse}',
    '.coven-read .cr-table caption{text-align:left;padding:0 0 6px;color:var(--muted-foreground,#6b675e)}',
    '.coven-read .cr-table th,.coven-read .cr-table td{text-align:left;vertical-align:top;padding:6px 10px 6px 0;border-bottom:1px solid var(--border,#e4dfd4)}',
    '.coven-read .cr-table th{font-weight:500;white-space:nowrap}',
    '@media (max-width:760px){.coven-read dl{grid-template-columns:1fr;gap:0}.coven-read dd{margin:0 0 8px}'
      + '.coven-read .cr-table,.coven-read .cr-table caption,.coven-read .cr-table tbody,.coven-read .cr-table tr,.coven-read .cr-table td{display:block}'
      + '.coven-read .cr-table .cr-head{display:none}.coven-read .cr-table tr{border-bottom:1px solid var(--border,#e4dfd4);padding:8px 0}'
      + '.coven-read .cr-table td{border:0;padding:2px 0;display:grid;grid-template-columns:8.5em 1fr;gap:8px}'
      + '.coven-read .cr-table td::before{content:attr(data-label);color:var(--muted-foreground,#6b675e)}}',
  ].join('\n');

  /**
   * Apply the page's rules. The desktop app's content policy refuses a style element made by script
   * (its style-src carries build-time hashes, which switch 'unsafe-inline' off). A constructed sheet holds
   * the same rules through the CSS object model, which the policy allows, and it fetches nothing.
   */
  function applyStyle(doc) {
    var win = doc.defaultView;
    try {
      if (win && typeof win.CSSStyleSheet === 'function' && 'adoptedStyleSheets' in doc) {
        var sheet = new win.CSSStyleSheet();
        sheet.replaceSync(STYLE);
        doc.adoptedStyleSheets = Array.prototype.slice.call(doc.adoptedStyleSheets).concat([sheet]);
        return 'constructed';
      }
    } catch (error) { /* fall through to the element */ }
    doc.head.appendChild(element(doc, 'style', {text: STYLE}));
    return 'element';
  }

  var STATE_LABELS = {fresh: 'Coven daemon · fresh', stale: 'Coven daemon · stale', reconciling: 'Coven daemon · reconciling',
    unavailable: 'Unavailable', loading: 'Reading'};
  var NOT_AVAILABLE = 'Not available from this daemon';
  // Chapter 17, section 6: what the simulation shows that these reads cannot supply.
  var NOT_SUPPLIED = ['Projects and their IDs', 'Which sessions belong to one Project', 'Castles', 'Missions, Briefs, tasks and attempts',
    'Requests that need you, decisions and approvers', 'Agents inside a mission, seats and councils', 'Seal quantities: progress, shares and limits',
    'Event timeline and replay'];

  function element(doc, tag, props, children) {
    var node = doc.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      if (key === 'text') node.textContent = props[key];
      else node.setAttribute(key, props[key]);
    });
    (children || []).forEach(function (child) { if (child) node.appendChild(child); });
    return node;
  }

  /** A value for a cell: the daemon's value as text, or the field map's wording for a missing one. */
  function shown(value, whenMissing) {
    return value === null || value === undefined ? {text: whenMissing, missing: true} : {text: String(value), missing: false};
  }
  function missing(text) { return {text: text, missing: true}; }
  function valueNode(doc, value, mono) {
    return element(doc, 'span', value.missing ? {'class': 'cr-missing', text: value.text} : mono ? {'class': 'cr-mono', text: value.text} : {text: value.text});
  }
  function words(reason) { return typeof reason === 'string' ? reason.replace(/_/g, ' ') : 'no reason given'; }
  function clock(iso) { return typeof iso === 'string' && iso.length >= 19 ? iso.slice(11, 19) + ' UTC' : 'an unknown time'; }

  function definitions(doc, rows) {
    var list = element(doc, 'dl');
    rows.forEach(function (row) {
      list.appendChild(element(doc, 'dt', {text: row[0]}));
      list.appendChild(element(doc, 'dd', {}, [valueNode(doc, row[1], row[2])]));
    });
    return list;
  }

  function table(doc, caption, headings, rows) {
    var node = element(doc, 'table', {'class': 'cr-table'}, [element(doc, 'caption', {text: caption})]);
    node.appendChild(element(doc, 'tr', {'class': 'cr-head'}, headings.map(function (heading) {
      return element(doc, 'th', {scope: 'col', text: heading});
    })));
    rows.forEach(function (row) {
      node.appendChild(element(doc, 'tr', {}, row.map(function (value, index) {
        return element(doc, 'td', {'data-label': headings[index]}, [valueNode(doc, value.value || value, value.mono)]);
      })));
    });
    return element(doc, 'div', {'class': 'cr-scroll'}, [node]);
  }

  function section(doc, id, title, children) {
    return element(doc, 'section', {'aria-labelledby': id, 'data-section': id}, [element(doc, 'h2', {id: id, text: title})].concat(children));
  }
  function note(doc, text) { return element(doc, 'p', {'class': 'cr-muted', text: text}); }
  function mono(value) { return {value: value, mono: true}; }

  function statusText(session) {
    if (session.kind === 'unrecognized') return session.status + ' (unrecognized)';
    return session.status;
  }
  function supervision(external) {
    if (external === null) return missing('Not reported');
    return shown(external ? 'Reported to Coven, not supervised by it' : 'Supervised by Coven');
  }
  function byStatus(checkout) {
    var parts = Object.keys(checkout.byStatus).filter(function (status) { return checkout.byStatus[status] > 0; })
      .map(function (status) { return status + ' ' + checkout.byStatus[status]; });
    if (checkout.unrecognized > 0) parts.push('unrecognized ' + checkout.unrecognized);
    return parts.join(', ');
  }

  /** How rows are qualified in every caption, so last-known rows never read as current. */
  function qualifier(projection) {
    var a = projection.availability;
    if (a.state === 'stale' && (a.reason === 'aged' || a.reason === 'clock_skew')) return ' (last known, not current)';
    return '';
  }

  function drawBody(doc, body, p) {
    body.textContent = '';
    // An unavailable or reconciling read has no daemon: nothing is drawn, and nothing stands in for it.
    if (!p || !p.daemon) return;
    var q = qualifier(p), sessions = p.sessions, familiars = p.familiars, totals = p.totals;

    body.appendChild(section(doc, 'crDaemon', 'Daemon' + q, [definitions(doc, [
      ['Contract', shown(p.daemon.apiVersion), true],
      ['Coven build', shown(p.daemon.covenVersion, 'Not reported'), true],
      ['Daemon started', shown(p.daemon.startedAt, 'Not reported'), true],
      ['Instance', shown(p.daemon.instance, 'Not reported'), true],
    ])]));

    var daemonFamiliars = totals.daemon && totals.daemon.activeFamiliars !== null && totals.daemon.totalFamiliars !== null
      ? shown(totals.daemon.activeFamiliars + ' of ' + totals.daemon.totalFamiliars) : missing('Not reported');
    var notCounted = sessions.status !== 'ok' ? missing('Not counted: the session list was not read')
      : missing('Not counted: the session list is incomplete');
    body.appendChild(section(doc, 'crTotals', 'Totals' + q, [definitions(doc, [
      ['Open sessions, as the daemon counts them', totals.daemon ? shown(totals.daemon.openSessions, 'Not reported') : missing('Not read (' + words(totals.daemonReason) + ')')],
      ['Familiars active, as the daemon counts them', totals.daemon ? daemonFamiliars : missing('Not read (' + words(totals.daemonReason) + ')')],
      ['Sessions in the list, counted by Compass', totals.counted ? shown(totals.counted.sessions) : notCounted],
      ['Open sessions in the list, counted by Compass', totals.counted ? shown(totals.counted.open) : notCounted],
      ['Checkouts in the list, counted by Compass', totals.counted ? shown(totals.counted.checkouts) : notCounted],
    ])]));

    body.appendChild(section(doc, 'crProjects', 'Projects', [
      element(doc, 'p', {'data-project-identity': p.projectIdentity,
        text: 'Project identity: not issued. This daemon has no Project route, so this page shows no Project, no Project ID and no Castle.'}),
      note(doc, 'The groups below are checkouts: sessions that share the exact root path the daemon reported. A checkout is not a Project.'),
    ]));

    if (sessions.status !== 'ok') {
      var unread = 'The session list was not read: ' + words(sessions.reason) + '.' + (sessions.detail ? ' Diagnostic: ' + sessions.detail : '');
      body.appendChild(section(doc, 'crCheckouts', 'Checkouts', [element(doc, 'p', {'class': 'cr-missing', text: NOT_AVAILABLE + '. ' + unread})]));
      body.appendChild(section(doc, 'crSessions', 'Sessions', [element(doc, 'p', {'class': 'cr-missing', text: NOT_AVAILABLE + '. ' + unread})]));
    } else {
      var partial = sessions.complete ? '' : ' (incomplete: ' + words(sessions.reason) + ')';
      body.appendChild(section(doc, 'crCheckouts', 'Checkouts' + q, [
        p.checkouts.length === 0 ? note(doc, sessions.complete ? 'The daemon lists no sessions, so there are no checkouts.' : 'No checkout was read before the list stopped.')
          : table(doc, 'Sessions grouped by the exact root the daemon reported' + partial + q, ['Checkout root', 'Sessions', 'Open', 'By status'], p.checkouts.map(function (checkout) {
            return [mono(shown(checkout.root)), shown(checkout.sessions), shown(checkout.open), shown(byStatus(checkout))];
          })),
      ]));
      body.appendChild(section(doc, 'crSessions', 'Sessions' + q, [
        sessions.items.length === 0 ? note(doc, sessions.complete ? 'The daemon lists no sessions.' : 'No session was read before the list stopped.')
          : table(doc, 'Sessions in the daemon\u2019s order' + partial + q, ['Title', 'Session', 'Status', 'Harness', 'Checkout root', 'Familiar', 'Supervision', 'Psyche binding', 'Exit code', 'Updated'],
            sessions.items.map(function (session) {
              return [shown(session.title, 'Untitled'), mono(shown(session.id)), shown(statusText(session)), shown(session.harness),
                mono(shown(session.projectRoot)), shown(session.familiarId, 'None recorded'), supervision(session.external),
                shown(session.bound ? 'Bound' : 'Not bound'), shown(session.exitCode, 'None recorded'), mono(shown(session.updatedAt, 'Not reported'))];
            })),
        note(doc, '“killed” is the ledger’s final state for a session and is not proof that a process stopped. '
          + '“running” on a session Coven does not supervise is a report, not an observation.'),
      ]));
    }

    if (familiars.status !== 'ok') {
      body.appendChild(section(doc, 'crFamiliars', 'Familiars', [element(doc, 'p', {'class': 'cr-missing',
        text: NOT_AVAILABLE + '. The familiar roster was not read: ' + words(familiars.reason) + '.' + (familiars.detail ? ' Diagnostic: ' + familiars.detail : '')})]));
    } else {
      body.appendChild(section(doc, 'crFamiliars', 'Familiars' + q, [
        familiars.items.length === 0 ? note(doc, 'The daemon lists no familiars.')
          : table(doc, 'The daemon\u2019s familiar roster' + q, ['Familiar', 'ID', 'Role', 'Status', 'Active sessions', 'Last seen'], familiars.items.map(function (familiar) {
            return [shown(familiar.displayName, familiar.id), mono(shown(familiar.id)), shown(familiar.role, 'None recorded'),
              shown(familiar.status, 'Not reported'), shown(familiar.activeSessions, 'Not reported'), shown(familiar.lastSeen, 'Not recorded')];
          })),
      ]));
    }

    body.appendChild(section(doc, 'crNotSupplied', 'Not available from this daemon', [
      note(doc, 'The simulation shows these. These reads cannot supply them, and none is estimated here.'),
      definitions(doc, NOT_SUPPLIED.map(function (name) { return [name, missing(NOT_AVAILABLE)]; })),
    ]));
  }

  function drawStatus(doc, status, projection, restartNote) {
    var a = projection ? projection.availability : {state: 'loading', message: 'Reading the local Coven daemon…', hint: null, detail: null, reason: null};
    status.setAttribute('data-state', a.state === 'loading' ? 'unavailable' : a.state);
    if (a.reason) status.setAttribute('data-reason', a.reason); else status.removeAttribute('data-reason');
    status.textContent = '';
    status.appendChild(element(doc, 'span', {'class': 'cr-badge', text: STATE_LABELS[a.state] || a.state}));
    status.appendChild(doc.createTextNode(a.message));
    if (a.hint) status.appendChild(element(doc, 'p', {'class': 'cr-hint', text: a.hint}));
    if (restartNote) status.appendChild(element(doc, 'p', {'class': 'cr-restart', text: restartNote}));
    if (a.detail) status.appendChild(element(doc, 'p', {'class': 'cr-muted cr-detail', text: 'Diagnostic: ' + a.detail}));
  }

  /**
   * Browser only. Replaces the simulation UI with the daemon read and keeps it current. Called by
   * CovenProjection.renderStandalone for ?source=coven. options.register receives the source, and
   * options.onView receives {stop, refresh}. Resolves with the first projection drawn.
   */
  function renderStandalone(doc, options) {
    var o = options || {}, win = doc.defaultView;
    doc.body.setAttribute('data-projection-mode', 'coven');
    var app = doc.getElementById('app');
    if (app) app.hidden = true;
    doc.body.setAttribute('data-projection-style', applyStyle(doc));
    var invoke = o.invoke !== undefined ? o.invoke : bridge(win);
    var source = createSource({model: o.model, invoke: invoke, now: o.now, staleAfterMs: o.staleAfterMs, timers: o.timers, timeoutMs: o.timeoutMs});
    if (typeof o.register === 'function') o.register(source);

    var status = element(doc, 'div', {'class': 'cr-status', role: 'status', 'aria-live': 'polite', 'data-state': 'unavailable'});
    var age = element(doc, 'p', {'class': 'cr-muted cr-age', id: 'crAge'});
    var body = element(doc, 'div', {'class': 'cr-body'});
    var refresh = invoke ? element(doc, 'button', {type: 'button', 'class': 'cr-button', id: 'crRefresh', text: 'Read again'}) : null;
    doc.body.appendChild(element(doc, 'main', {'class': 'coven-read', 'aria-labelledby': 'projectionTitle'}, [
      element(doc, 'h1', {id: 'projectionTitle', text: TITLE}),
      element(doc, 'p', {'class': 'cr-muted', text: 'Projection source: coven. Read-only: this page sends nothing to the daemon but reads. The simulation is not running in this mode.'}),
      status,
      age,
      element(doc, 'div', {'class': 'cr-actions'}, [refresh, element(doc, 'a', {href: '?source=simulation', text: 'Return to simulation'})]),
      body,
    ]));

    // The live region is rewritten only when what it says changes, and the tables only when their rows do,
    // so a poll that finds nothing new announces nothing and moves nothing.
    var statusKey = null, bodyKey = null, restartNote = null;
    function draw(projection) {
      var hasRows = !!(projection && projection.daemon);
      if (!hasRows) restartNote = null;
      else if (projection.restarted) {
        restartNote = 'The daemon restarted. The read that finished at ' + clock(projection.freshness.observedAt) + ' was the first from the new daemon. Nothing from the earlier daemon is shown.';
      }
      var a = projection ? projection.availability : null;
      var nextStatus = JSON.stringify(a ? [a.state, a.reason, a.message, a.hint, a.detail, restartNote] : null);
      if (nextStatus !== statusKey) { statusKey = nextStatus; drawStatus(doc, status, projection, restartNote); }
      var nextBody = JSON.stringify(hasRows ? [projection.daemon, projection.sessions, projection.familiars, projection.checkouts, projection.totals, qualifier(projection)] : null);
      if (nextBody !== bodyKey) { bodyKey = nextBody; drawBody(doc, body, projection); }
      doc.body.setAttribute('data-projection-state', a ? a.state : 'loading');
      age.textContent = !projection ? '' : !invoke ? 'No read is made in a browser.'
        : hasRows ? 'Last read finished at ' + clock(projection.freshness.observedAt) + '. Reads again every ' + Math.round(POLL_MS / 1000) + ' s.'
        : 'No read is shown. Reads again every ' + Math.round((a.state === 'reconciling' ? RECONCILE_MS : POLL_MS) / 1000) + ' s.';
    }

    draw(null);
    return new Promise(function (resolve) {
      var watching = source.watch(function (projection) { draw(projection); resolve(projection); });
      if (refresh && typeof refresh.addEventListener === 'function') refresh.addEventListener('click', function () { return watching.refresh(); });
      if (win && typeof win.addEventListener === 'function') win.addEventListener('pagehide', watching.stop);
      if (typeof o.onView === 'function') o.onView({stop: watching.stop, refresh: watching.refresh, source: source});
    });
  }

  return Object.freeze({COMMAND: COMMAND, POLL_MS: POLL_MS, RECONCILE_MS: RECONCILE_MS, BRIDGE_TIMEOUT_MS: BRIDGE_TIMEOUT_MS, TITLE: TITLE,
    bridge: bridge, createSource: createSource, renderStandalone: renderStandalone});
}));
