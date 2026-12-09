// @generated from src/coven-projection.ts
// Maps one snapshot of the owner's local Coven daemon (schema coven-compass.daemon-snapshot/1, produced by
// the desktop app's coven_snapshot command) to a Compass projection. Pure: no DOM, no timers, no requests.
// The contract, the field map and the states are in docs/handoff/17-coven-read-adapter.md.
//
// Rules this module keeps:
//   - The snapshot is untrusted input. A value of the wrong shape makes the whole read unavailable.
//   - `projects` is always empty. The daemon issues no Project identity (D01, Coven #1833), so sessions are
//     grouped by the exact root string the daemon sent and called checkouts. Nothing here derives an ID.
//   - A value the daemon did not report stays null. A reported zero stays zero.
//   - A failed read is unavailable with a reason. There is no fallback to sample data.
//   - A message depends on the state and its reason only, never on the age, so a page can announce a change
//     of state once. The age is in `freshness`.
type DaemonState = 'fresh' | 'stale' | 'reconciling' | 'unavailable';
type SessionKind = 'open' | 'terminal' | 'unrecognized';
interface DaemonSession {
  id: string; title: string | null; projectRoot: string; harness: string; status: string; kind: SessionKind;
  exitCode: number | null; familiarId: string | null; external: boolean | null; bound: boolean;
  createdAt: string | null; updatedAt: string | null;
}
interface DaemonFamiliar {
  id: string; displayName: string | null; role: string | null; status: string | null;
  activeSessions: number | null; lastSeen: string | null;
}
interface DaemonCheckout {
  root: string; sessions: number; open: number; unrecognized: number; byStatus: Record<string, number>;
}
interface DaemonRead<T> { status: 'ok' | 'unavailable'; reason: string | null; detail: string | null; complete: boolean; items: T[] }
interface DaemonProjection {
  schema: 'coven-compass.projection/1';
  source: { kind: 'coven'; label: string; authoritative: false };
  availability: { state: DaemonState; reason: string | null; message: string; hint: string | null; detail: string | null };
  freshness: { observedAt: string | null; ageMs: number | null; staleAfterMs: number | null };
  complete: boolean;
  projects: never[];
  projectIdentity: 'not_issued';
  restarted: boolean;
  daemon: { apiVersion: string; covenVersion: string | null; startedAt: string | null; instance: string | null } | null;
  sessions: DaemonRead<DaemonSession> | null;
  familiars: DaemonRead<DaemonFamiliar> | null;
  checkouts: DaemonCheckout[];
  totals: {
    daemon: { openSessions: number | null; activeFamiliars: number | null; totalFamiliars: number | null } | null;
    daemonReason: string | null;
    counted: { sessions: number; open: number; checkouts: number } | null;
  };
}
interface ProjectOptions { now?: number; staleAfterMs?: number; previousInstance?: string | null }
interface Window {
  CovenDaemonProjection: Readonly<{
    SNAPSHOT_SCHEMA: string; STALE_AFTER_MS: number; OPEN_STATUSES: readonly string[]; TERMINAL_STATUSES: readonly string[];
    validSnapshot(value: unknown): boolean;
    project(snapshot: unknown, options?: ProjectOptions): DaemonProjection;
    unavailable(reason: string, detail?: string | null): DaemonProjection;
    formatAge(ms: number): string;
  }>;
}

(function () {
  var SCHEMA = 'coven-compass.projection/1' as const;
  var SNAPSHOT_SCHEMA = 'coven-compass.daemon-snapshot/1';
  var LABEL = 'Local Coven daemon (desktop app, read-only)';
  var STALE_AFTER_MS = 30000;
  // A read stamped slightly ahead of this clock is ordinary jitter between two clock reads, not skew.
  var SKEW_TOLERANCE_MS = 2000;
  var OPEN_STATUSES = ['created', 'running', 'idle'];
  var TERMINAL_STATUSES = ['completed', 'failed', 'killed', 'orphaned'];
  // The daemon fills a familiar's last_seen with an em dash when it has nothing to report. That is a
  // placeholder, not a value, so it is mapped to null and never shown as if the daemon had said something.
  var DAEMON_PLACEHOLDER = '\u2014';
  var NOTHING = ' Nothing is shown, and no sample data is substituted.';

  // Reasons from chapter 17, section 7. `hint` repeats Coven's own client guidance where it gives one.
  var REASONS: Record<string, { message: string; hint?: string }> = {
    desktop_only: { message: 'This read is only available in the Compass desktop app. A browser tab makes no request to a Coven daemon.',
      hint: 'Open the Compass desktop app.' },
    home_unavailable: { message: 'There is no Coven home to look in: neither COVEN_HOME nor HOME is set.' },
    daemon_not_running: { message: 'No Coven daemon is running in this Coven home.', hint: 'Start it with: coven daemon start' },
    endpoint_refused: { message: 'Coven’s client refused the daemon’s socket. The Coven home and its socket must belong to you and be closed to other users.' },
    unsupported_api_version: { message: 'The daemon speaks an API version this Compass does not support.', hint: 'Update Coven or Compass.' },
    health_not_ready: { message: 'The daemon answered, but reports that it is not ready.' },
    capability_missing: { message: 'The daemon does not advertise a capability this read needs.', hint: 'Update Coven.' },
    timeout: { message: 'The daemon did not answer in time.' },
    invalid_response: { message: 'The daemon’s answer was not in the expected form.' },
    response_too_large: { message: 'The daemon’s answer was larger than the client accepts.' },
    daemon_error: { message: 'The daemon answered with an error.' },
    transport_failed: { message: 'The connection to the daemon failed.' },
    client_refused: { message: 'Compass built a request that Coven’s client refused. This is a defect in Compass.' },
    bridge_failed: { message: 'The desktop app did not return a snapshot.' },
  };

  function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }
  function token(value: unknown): value is string { return typeof value === 'string' && /^[a-z][a-z_]{0,39}$/.test(value); }
  function text(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 8192; }
  function optionalText(value: unknown): value is string | null { return value === null || text(value); }
  function optionalToken(value: unknown): value is string | null { return value === null || token(value); }
  function optionalDetail(value: unknown): value is string | null { return value === null || typeof value === 'string'; }
  function count(value: unknown): value is number | null {
    return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  }
  function time(value: unknown): number | null {
    if (typeof value !== 'string') return null;
    var parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  function readStatus(value: unknown): value is 'ok' | 'unavailable' { return value === 'ok' || value === 'unavailable'; }
  function validRead(value: unknown): value is Record<string, unknown> {
    // A read that failed names why. A read that succeeded may still name why it is incomplete.
    return isRecord(value) && readStatus(value.status) && optionalToken(value.reason) && optionalDetail(value.detail)
      && (value.status === 'ok' || token(value.reason));
  }
  function validSession(value: unknown): boolean {
    return isRecord(value) && text(value.id) && text(value.projectRoot) && text(value.harness) && text(value.status)
      && optionalText(value.title) && (value.exitCode === null || (typeof value.exitCode === 'number' && Number.isSafeInteger(value.exitCode)))
      && optionalText(value.familiarId) && (value.external === null || typeof value.external === 'boolean')
      && typeof value.bound === 'boolean' && optionalText(value.createdAt) && optionalText(value.updatedAt);
  }
  function validFamiliar(value: unknown): boolean {
    return isRecord(value) && text(value.id) && optionalText(value.displayName) && optionalText(value.role)
      && optionalText(value.status) && count(value.activeSessions) && optionalText(value.lastSeen);
  }

  /** Whether a value is a snapshot this module can map. Unknown extra keys are ignored. */
  function validSnapshot(value: unknown): boolean {
    if (!isRecord(value) || value.schema !== SNAPSHOT_SCHEMA || time(value.observedAt) === null || !optionalDetail(value.detail)) return false;
    if (value.state === 'unavailable') return token(value.reason);
    if (value.state !== 'ok' || value.reason !== null) return false;
    var daemon = value.daemon, sessions = value.sessions, familiars = value.familiars, overview = value.overview;
    if (!isRecord(daemon) || !text(daemon.apiVersion) || !optionalText(daemon.covenVersion) || !optionalText(daemon.startedAt)
        || !optionalText(daemon.instance)) return false;
    if (!validRead(sessions) || typeof sessions.complete !== 'boolean' || !Array.isArray(sessions.items) || !sessions.items.every(validSession)
        || (sessions.status === 'unavailable' && (sessions.complete || sessions.items.length > 0))
        || (sessions.complete && sessions.reason !== null)) return false;
    if (!validRead(familiars) || !Array.isArray(familiars.items) || !familiars.items.every(validFamiliar)
        || (familiars.status === 'unavailable' && familiars.items.length > 0)) return false;
    if (!validRead(overview)) return false;
    var totals = overview.value;
    if (overview.status === 'unavailable') return totals === null;
    return isRecord(totals) && count(totals.openSessions) && count(totals.activeFamiliars) && count(totals.totalFamiliars);
  }

  function formatAge(ms: number): string {
    if (ms < 1000) return 'under 1 s';
    if (ms < 60000) return Math.round(ms / 1000) + ' s';
    if (ms < 3600000) return Math.round(ms / 60000) + ' min';
    return Math.round(ms / 3600000) + ' h';
  }

  function base(): DaemonProjection {
    return { schema: SCHEMA, source: { kind: 'coven', label: LABEL, authoritative: false },
      availability: { state: 'unavailable', reason: null, message: '', hint: null, detail: null },
      freshness: { observedAt: null, ageMs: null, staleAfterMs: null }, complete: false, projects: [], projectIdentity: 'not_issued',
      restarted: false, daemon: null, sessions: null, familiars: null, checkouts: [],
      totals: { daemon: null, daemonReason: null, counted: null } };
  }

  /** A read that produced nothing, with its reason. Never carries rows. */
  function unavailable(reason: string, detail?: string | null): DaemonProjection {
    var p = base();
    var known = token(reason) && Object.prototype.hasOwnProperty.call(REASONS, reason) ? REASONS[reason] : null;
    var named = token(reason) ? reason : 'bridge_failed';
    if (named === 'daemon_changed') {
      p.availability = { state: 'reconciling', reason: named, hint: null, detail: typeof detail === 'string' ? detail : null,
        message: 'The daemon behind the socket changed during the read. Nothing from the earlier daemon is shown. Reading again.' };
      return p;
    }
    p.availability = { state: 'unavailable', reason: named, hint: known && known.hint ? known.hint : null,
      detail: typeof detail === 'string' ? detail : null,
      message: (known ? known.message : 'The daemon read is unavailable (' + named.replace(/_/g, ' ') + ').') + NOTHING };
    return p;
  }

  function copySession(item: Record<string, unknown>): DaemonSession {
    var status = item.status as string;
    return { id: item.id as string, title: item.title as string | null, projectRoot: item.projectRoot as string,
      harness: item.harness as string, status: status,
      kind: OPEN_STATUSES.indexOf(status) >= 0 ? 'open' : TERMINAL_STATUSES.indexOf(status) >= 0 ? 'terminal' : 'unrecognized',
      exitCode: item.exitCode as number | null, familiarId: item.familiarId as string | null, external: item.external as boolean | null,
      bound: item.bound as boolean, createdAt: item.createdAt as string | null, updatedAt: item.updatedAt as string | null };
  }

  function groupCheckouts(sessions: DaemonSession[]): DaemonCheckout[] {
    // Exact string comparison: no trimming, no case folding, no path resolution.
    var byRoot = new Map<string, DaemonCheckout>();
    sessions.forEach(function (session) {
      var checkout = byRoot.get(session.projectRoot);
      if (!checkout) {
        checkout = { root: session.projectRoot, sessions: 0, open: 0, unrecognized: 0, byStatus: {} };
        OPEN_STATUSES.concat(TERMINAL_STATUSES).forEach(function (status) { checkout!.byStatus[status] = 0; });
        byRoot.set(session.projectRoot, checkout);
      }
      checkout.sessions += 1;
      if (session.kind === 'unrecognized') checkout.unrecognized += 1;
      else checkout.byStatus[session.status] += 1;
      if (session.kind === 'open') checkout.open += 1;
    });
    return Array.from(byRoot.values()).sort(function (a, b) { return a.root < b.root ? -1 : a.root > b.root ? 1 : 0; });
  }

  /**
   * Map a snapshot to a projection as of `options.now`. `previousInstance` is the instance of the read shown
   * before this one, so a restart between two reads is said out loud.
   */
  function project(snapshot: unknown, options?: ProjectOptions): DaemonProjection {
    var o = options || {};
    if (!validSnapshot(snapshot)) return unavailable('bridge_failed', 'The snapshot was not in the expected form.');
    var s = snapshot as Record<string, any>;
    if (s.state === 'unavailable') return unavailable(s.reason, s.detail);

    var p = base();
    var now = typeof o.now === 'number' && Number.isFinite(o.now) ? o.now : Date.now();
    var staleAfterMs = typeof o.staleAfterMs === 'number' && Number.isFinite(o.staleAfterMs) && o.staleAfterMs >= 0 ? o.staleAfterMs : STALE_AFTER_MS;
    var observed = time(s.observedAt) as number;
    p.daemon = { apiVersion: s.daemon.apiVersion, covenVersion: s.daemon.covenVersion, startedAt: s.daemon.startedAt, instance: s.daemon.instance };
    p.restarted = typeof o.previousInstance === 'string' && typeof p.daemon.instance === 'string' && o.previousInstance !== p.daemon.instance;

    var sessions: DaemonSession[] = s.sessions.items.map(copySession);
    p.sessions = { status: s.sessions.status, reason: s.sessions.reason, detail: s.sessions.detail, complete: s.sessions.complete, items: sessions };
    p.familiars = { status: s.familiars.status, reason: s.familiars.reason, detail: s.familiars.detail, complete: s.familiars.status === 'ok',
      items: s.familiars.items.map(function (item: Record<string, unknown>) {
        return { id: item.id, displayName: item.displayName, role: item.role, status: item.status, activeSessions: item.activeSessions,
          lastSeen: item.lastSeen === DAEMON_PLACEHOLDER ? null : item.lastSeen };
      }) };
    if (s.overview.status === 'ok') {
      p.totals.daemon = { openSessions: s.overview.value.openSessions, activeFamiliars: s.overview.value.activeFamiliars, totalFamiliars: s.overview.value.totalFamiliars };
    } else {
      p.totals.daemonReason = s.overview.reason;
    }
    if (p.sessions.status === 'ok') {
      p.checkouts = groupCheckouts(sessions);
      // Totals counted by Compass are only offered for a complete list. An incomplete list has no total.
      if (p.sessions.complete) {
        p.totals.counted = { sessions: sessions.length, open: sessions.filter(function (x) { return x.kind === 'open'; }).length, checkouts: p.checkouts.length };
      }
    }
    p.complete = p.sessions.status === 'ok' && p.sessions.complete && p.familiars.status === 'ok' && s.overview.status === 'ok';

    var ageMs = now - observed;
    p.freshness = { observedAt: new Date(observed).toISOString(), ageMs: ageMs < 0 ? null : ageMs, staleAfterMs: staleAfterMs };
    var authority = ' Not authoritative in Compass: the daemon remains the authority.';
    if (ageMs < -SKEW_TOLERANCE_MS) {
      p.freshness.ageMs = null;
      p.availability = { state: 'stale', reason: 'clock_skew', hint: null, detail: null,
        message: 'The read is stamped ahead of this clock. Its age is unknown. Shown as last known, not current.' + authority };
    } else if (Math.max(ageMs, 0) > staleAfterMs) {
      p.freshness.ageMs = Math.max(ageMs, 0);
      p.availability = { state: 'stale', reason: 'aged', hint: null, detail: null,
        message: 'The last read is older than the ' + formatAge(staleAfterMs) + ' freshness window. Shown as last known, not current.' + authority };
    } else if (!p.complete) {
      p.freshness.ageMs = Math.max(ageMs, 0);
      p.availability = { state: 'stale', reason: 'partial', hint: null, detail: null,
        message: 'The daemon answered, but part of the read failed or is incomplete. What was read is shown. What was not is named below.' + authority };
    } else {
      p.freshness.ageMs = Math.max(ageMs, 0);
      p.availability = { state: 'fresh', reason: null, hint: null, detail: null,
        message: 'Read from the local Coven daemon.' + authority };
    }
    return p;
  }

  const api = Object.freeze({ SNAPSHOT_SCHEMA, STALE_AFTER_MS, OPEN_STATUSES: Object.freeze(OPEN_STATUSES.slice()),
    TERMINAL_STATUSES: Object.freeze(TERMINAL_STATUSES.slice()), validSnapshot, project, unavailable, formatAge });
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window === 'object') window.CovenDaemonProjection = api;
})();
