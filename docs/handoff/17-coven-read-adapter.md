# Coven read adapter: what the desktop app reads from the daemon

**Status:** contract map for [#203](https://github.com/OpenCoven/coven-compass/issues/203). It covers work packets W02 and W03 of the [implementation plan](05-implementation-plan.md) for one transport. The route shapes below were recorded from a running daemon. The Rust reader in `src-tauri/src/coven_read.rs` is **implemented** and has unit evidence against a fake daemon plus one read of a real daemon on a disposable home. The page side (`?source=coven`: mapper, source and page) is **implemented**, with unit evidence in Node and a browser journey in Chromium and WebKit that drives it through a test bridge. The packaged app's reader is **qualified** through the app's own self-check against a daemon on a disposable Coven home: see the [operator guide](../coven-read-qualification.md) and its dated record. The window, the command channel and the Source menu were checked by eye on a disposable daemon; that check is not part of the record. The one step that reads the owner's own daemon is left to the owner, by hand. Nothing in this chapter makes a daemon value authoritative in Compass, and nothing here is a write.

## 1. The decision this rests on

Val recorded a scoped decision on D03 on 2026-12-09 in [#203](https://github.com/OpenCoven/coven-compass/issues/203). It is quoted here verbatim.

> D03, scoped: the Compass desktop app (the Tauri shell in `src-tauri/`) may read the owner's local Coven daemon, read-only, over the owner-private socket, using Coven's `opencoven-coven-client` crate and its mandatory health negotiation. Nothing else changes. The static Site, including the Vercel deployment and any browser tab, still has no daemon transport. Remote hosts, loopback TCP, the Cave client path, credentials and every write stay undecided under D03 to D05.

The [decision register](11-open-decisions.md) carries the same text in its D03 rows. D01 is unchanged: the daemon issues no Project identity yet ([Coven #1833](https://github.com/OpenCoven/coven/issues/1833)), so this adapter never mints, derives or implies one.

## 2. Pinned revisions

| What | Revision | Why this one |
| --- | --- | --- |
| Coven release under test | tag `v0.5.2`, commit `dd644030eb428f1664b9bf1dd8715d6a36667fb0` | The installed `coven` reports `v0.5.2`. The route captures below come from this build. |
| Coven main when read | `cd47f9193d03c8deff562a3e0e092ff8543bd5aa` | The contract text cited below. `crates/coven-client` differs from the release only in one line of the Windows status writer. |
| Contract documents | `docs/API-CONTRACT.md`, `docs/CLIENT-INTEGRATION.md` and `docs/reference/api.md` in `OpenCoven/coven` at the main revision above | Health negotiation, the session record, session list pagination and the observability reads. |
| Client crate | `opencoven-coven-client` 0.1.0 (library `coven_client`), `crates/coven-client` at the release commit | It is not published to crates.io, so the shell depends on it as a Git dependency pinned to that commit, with `Cargo.lock` committed. |
| Desktop runtime | `tauri` 2.12.7, `tauri-build` 2.7.6 (from `src-tauri/Cargo.lock`) | The two runtime facts in section 3 were read from these crates' sources. |

## 3. Transport

Coven's rule for clients is to talk to the daemon through its local socket API, negotiate with `GET /api/v1/health` before any other request, and use only versioned `/api/v1/` routes. Rust clients use `coven_client`. That crate builds an endpoint only from a Coven home. On macOS and Linux it accepts only `<COVEN_HOME>/coven.sock` when the socket is a real socket, owned by the current user and closed to everyone else. It takes no URL and no socket path. It binds the negotiated capabilities to the daemon's peer identity, refuses the next request when the daemon behind the socket has changed, and never replays a request.

The desktop app uses that crate from its Rust process. The page inside the window never opens a socket. It calls one command that takes no arguments and gets back one normalized snapshot.

Two facts about the pinned desktop runtime decide how that command is exposed.

- **Command permission.** Declaring the command with `tauri_build::AppManifest::commands` in `build.rs` makes the runtime generate an `allow-` permission for it. The command then runs only for a window that a capability file grants that permission to. The shell grants it to the main window and grants nothing else.
- **Content policy.** The runtime's command channel first tries a request to its own `ipc:` scheme and falls back to a message channel when the page's content policy blocks that request, with a console warning. The shell's policy was `connect-src 'self'`. It is now `connect-src 'self' ipc:`, so the documented channel is used. `ipc:` reaches only the app's own process. No network origin is added.

The Coven home is `COVEN_HOME` from the app's environment when it is set and `~/.coven` otherwise. Page content cannot choose it. Coven's client refuses a home or a socket that other users can access, so the home must be mode `700` and the socket `600`, as the daemon creates them.

## 4. What is read

The Rust side sends these requests and no others. All are `GET`.

| Request | Through | Gate | Shape at the pinned release |
| --- | --- | --- | --- |
| `/api/v1/health` | `DaemonClient::health`, then one raw read for the fields the typed record omits | none; this is the negotiation | `ok`, `apiVersion`, `covenVersion`, `capabilities`, `daemon.pid`, `daemon.startedAt` |
| `/api/v1/sessions?limit=…[&cursor=…]` | `DaemonClient::get_json` with `ReadEndpoint::Sessions` | `capabilities.sessions` | `{ sessions: SessionRecord[], next_cursor }`. The key is snake case. Page until `next_cursor` is `null`. |
| `/api/v1/familiars` | `DaemonClient::request_json_until`, with the read's deadline | none advertised | `FamiliarDto[]` from the home's `familiars.toml` |
| `/api/v1/overview` | `DaemonClient::request_json_until`, with the read's deadline | none advertised | an object of counts |

A daemon that predates the paginated session envelope answers with a plain array. Coven's contract says to treat that as a version mismatch and not as an empty page, and the adapter does.

The reads after negotiation share a 12 s budget. A typed session page has no deadline of its own, only the client's 5 s response timeout, so the session read starts a page only while a whole timeout still fits, and it stops 2 s early to leave time for the familiars and overview reads. One snapshot therefore finishes within the budget even when every page is slow.

Archived sessions are not requested. Events, logs, transcripts, memory, skills, research, Ward records, the main session and every `POST` route are outside this read.

## 5. Field map

Each value the projection page shows in this mode comes from one of these fields. A field the daemon omits, sends as `null`, or fills with its placeholder reads as the wording in the last column. A missing value is never shown as zero.

### Daemon

| Shown | Field | Type | When missing |
| --- | --- | --- | --- |
| Contract | `health.apiVersion` | string, must equal `coven.daemon.v1` | The read is unavailable: unsupported API version. |
| Coven build | `health.covenVersion` | opaque string | "Not reported" |
| Daemon started | `health.daemon.startedAt` | RFC 3339 time | "Not reported" |
| Instance | a digest of `health.daemon.pid` and `health.daemon.startedAt` | derived, shown shortened | "Not reported" |
| Observed | the app's clock when the read finished | time | always present |

The digest only lets Compass tell one daemon run from the next. It is not an identity and is not sent anywhere.

### Sessions

| Shown | Field | Type | When missing |
| --- | --- | --- | --- |
| Session | `id` | string | The row is invalid and the session read fails. |
| Title | `title` | string | "Untitled" |
| Checkout | `project_root` | string path | The row is invalid and the session read fails. |
| Harness | `harness` | string | The row is invalid and the session read fails. |
| Status | `status` | `created`, `running`, `idle`, `completed`, `failed`, `killed` or `orphaned` | An unknown value is shown as the daemon sent it, marked unrecognized, and counted in no group. |
| Exit code | `exit_code` | integer or `null` | "None recorded" |
| Familiar | `familiar_id` | string or `null` | "None recorded" |
| Supervised by Coven | `external` | boolean; `true` means Coven does not own the process | "Not reported" |
| Bound to Psyche | whether `execution_binding` is an object | boolean; the binding's contents are not passed to the page | "Not bound" for `null` |
| Created, updated | `created_at`, `updated_at` | RFC 3339 times | "Not reported" |

`killed` is terminal in the ledger and is not proof that a process stopped. `running` on an external session is a report, not supervision. The page says both.

`transcript_path`, `conversation_id`, `labels`, `visibility` and `archived_at` are read by the daemon's route and dropped by the Rust side before the page sees anything.

### Familiars

| Shown | Field | Type | When missing |
| --- | --- | --- | --- |
| Familiar | `display_name`, with `id` beside it | strings | `id` is required. The daemon fills `display_name` from `name`, then `id`. |
| Role | `role` | string | "None recorded" for the empty string |
| Status | `status` | string, shown as sent | "Not reported" |
| Active sessions | `active_sessions` | integer | "Not reported" |
| Last seen | `last_seen` | string | "Not recorded" for the daemon's placeholder "—" |

`workspace`, `description`, `emoji`, `icon`, `pronouns`, `active_channel` and `memory_freshness` are dropped by the Rust side.

### Daemon totals

| Shown | Field | When missing |
| --- | --- | --- |
| Open sessions, as the daemon counts them | `overview.open_sessions` | "Not reported" |
| Familiars, active of total | `overview.active_familiars`, `overview.total_familiars` | "Not reported" |

These sit beside the totals Compass counts from the session list, each labelled with where it came from. When the session list is incomplete only the daemon's totals are shown.

### Checkouts

Sessions are grouped by the exact `project_root` string. Each group is labelled a **checkout** and shows the path as the daemon sent it. The comparison is byte for byte, with no trimming, case folding or path resolution. A group shows how many of its sessions are in each status.

A checkout is not a Project. The group has no Project ID, no Project reference and no name beyond its path, and the page states that the daemon issues no Project identity.

## 6. What Compass shows that this daemon cannot supply

These appear in the simulation and on the map. In this mode each reads "Not available from this daemon", and none is approximated.

| Compass shows | Why it is missing | Who can change that |
| --- | --- | --- |
| Projects and their IDs | The release has no Project route: `GET /api/v1/projects` answers `404 not_found`. | [Coven #1833](https://github.com/OpenCoven/coven/issues/1833), then [SDK #31](https://github.com/OpenCoven/sdk/issues/31) |
| Which sessions belong to one Project | No Project entity, so no enrollment of a checkout into one | Coven #1833 |
| Castles and their Project references | Outside this read. The producer read is undecided. | [#20](https://github.com/OpenCoven/coven-compass/issues/20) |
| Missions, Briefs, tasks, attempts and their states | No mission list among these reads. One retained mission can be read by ID through the separate [experimental reader](../../experimental/mission-attempt/README.md). | Psyche and Coven owners, [#35](https://github.com/OpenCoven/coven-compass/issues/35) |
| Requests that need you, decisions, approvers | Not in this read. Approval records and their authority are D05. | [Decision register](11-open-decisions.md) |
| Agents inside a mission, seats, councils, task leads | Not modelled by these routes. A session names a harness and at most one familiar. | D11 in the register |
| Seal quantities: target progress, wedge shares, resource and budget limits | No canonical metric among these reads | D11 in the register |
| Event timeline and replay | Events are not read here. | A later read, after this one is accepted |

## 7. States

The snapshot always says which of these it is, with a reason. The page shows the state, the reason and, where Coven's client guide gives one, the same hint.

| State | Reason | When | Hint |
| --- | --- | --- | --- |
| fresh | none | Negotiation and every read finished, and the read is younger than the freshness window. | |
| stale | `aged` | The last good read is older than the freshness window and a newer one has not finished. Shown as last known, with its age. | |
| stale | `partial` | Negotiation succeeded and at least one read failed or is incomplete. What was read is shown. What was not is named. | |
| stale | `clock_skew` | The read is stamped more than two seconds ahead of the page's clock, so its age is unknown. Shown as last known. | |
| reconciling | `daemon_changed` | The daemon behind the socket changed during the read. Nothing from the earlier daemon is shown, and the page reads again after one second. | |
| unavailable | `desktop_only` | The page is open in a browser. No request is made. | Open the Compass desktop app. |
| unavailable | `home_unavailable` | Neither `COVEN_HOME` nor `HOME` is set, so there is no home to look in. | |
| unavailable | `daemon_not_running` | The Coven home does not exist, it has no socket, or nothing is listening on the socket. | `coven daemon start` |
| unavailable | `endpoint_refused` | Coven's client refused the home or the socket: not a socket, not owned by this user, or open to other users. | |
| unavailable | `unsupported_api_version` | `apiVersion` is not `coven.daemon.v1`. | Update Coven or Compass. |
| unavailable | `health_not_ready` | Health answered with `ok` false. | |
| unavailable | `capability_missing` | Health does not advertise structured errors. A missing `sessions` capability fails only the session read. | Update Coven. |
| unavailable | `timeout` | A deadline passed before a complete response. | |
| unavailable | `invalid_response` | A response was not valid HTTP, UTF-8 or JSON, or lacked a required field. | |
| unavailable | `response_too_large` | A response exceeded the client's body limit. | |
| unavailable | `daemon_error` | The daemon answered health with an error status. | |
| unavailable | `transport_failed` | Another I/O failure on the socket. | |
| unavailable | `client_refused` | Coven's client refused to build the request. This is a defect in Compass, not a daemon state. | |
| unavailable | `bridge_failed` | The app's command failed, did not settle within 45 seconds, or returned something that is not a snapshot. | |
| unavailable | `coven_module_missing` | The page's reader scripts did not load. Nothing is read. | |

No state falls back to the simulation, to a fixture or to an earlier daemon's data. A failed read replaces what was on screen: rows from an earlier read are not kept beside the failure.

A daemon that restarted between two reads needs no separate state. Every read opens a new client and negotiates from the start, so the first read after a restart is already a complete read of the new daemon. The page compares the daemon's instance marker with the last one it showed and says once that the daemon restarted. While the daemon is down the state is `daemon_not_running`.

When negotiation succeeds, each of the three reads reports on its own. A read that fails has status `unavailable`, no rows, and one of the reasons above or one of these.

| Read | Reason | When |
| --- | --- | --- |
| sessions | `capability_missing` | Health does not advertise `sessions`. Coven's client refuses the read before sending it. |
| sessions | `unsupported_shape` | The daemon answered the paginated read with a plain array, so it predates the envelope. |
| sessions | `invalid_response` | The envelope lacks `sessions` or `next_cursor`, or a row lacks `id`, `project_root`, `harness` or `status`. A failure on a later page discards the earlier rows: a partial list is never shown as the list. |
| sessions | `too_many_sessions` or `timeout` | The read stopped at its page limit, or the budget left too little time to start another page. The status stays `ok`, `complete` is false, and the rows read so far are shown as incomplete. |
| sessions | `timeout` | A page itself passed the client's response deadline. Like any failed page, this discards the earlier rows: status `unavailable`, no rows. |
| familiars, overview | `not_available` | The daemon answered `404`. |
| familiars, overview | `daemon_error` | The daemon answered with another error status. |

Whenever the daemon answers with an error status, on any read including health, the diagnostic carries the status and the error code, never the daemon's message: a message can name a checkout or a session title. For the same reason a response that is not valid HTTP or JSON is described, not quoted.

## 8. Snapshot

The command returns one JSON object with schema `coven-compass.daemon-snapshot/1`.

```json
{
  "schema": "coven-compass.daemon-snapshot/1",
  "observedAt": "2026-12-09T09:13:05.530Z",
  "state": "ok",
  "reason": null,
  "detail": null,
  "daemon": {
    "apiVersion": "coven.daemon.v1",
    "covenVersion": "0.5.2",
    "startedAt": "2026-12-09T09:12:48.420141000Z",
    "instance": "5f1c9e0a7b3d2c44"
  },
  "sessions": { "status": "ok", "reason": null, "detail": null, "complete": true, "items": [] },
  "familiars": { "status": "ok", "reason": null, "detail": null, "items": [] },
  "overview": { "status": "ok", "reason": null, "detail": null, "value": { "openSessions": 0, "activeFamiliars": 0, "totalFamiliars": 2 } }
}
```

`state` is `ok` when negotiation succeeded and `unavailable` otherwise, with `reason` from the table above and every read set to `null`. Each read has its own `status` (`ok` or `unavailable`), `reason` and `detail`, so one failed read does not hide the others. `detail` is a short diagnostic with the Coven home replaced by `<COVEN_HOME>`. The page maps the snapshot to a projection and applies the freshness window. The Rust side decides nothing about freshness.

## 9. Reproduce the route captures

Use a disposable Coven home. Do not point this at `~/.coven`.

```sh
export COVEN_HOME="$(mktemp -d)/ch" && mkdir -m 700 "$COVEN_HOME"
coven daemon start
curl -s --unix-socket "$COVEN_HOME/coven.sock" http://localhost/api/v1/health
curl -s --unix-socket "$COVEN_HOME/coven.sock" 'http://localhost/api/v1/sessions?limit=2'
curl -s --unix-socket "$COVEN_HOME/coven.sock" http://localhost/api/v1/familiars
curl -s --unix-socket "$COVEN_HOME/coven.sock" http://localhost/api/v1/overview
curl -s --unix-socket "$COVEN_HOME/coven.sock" http://localhost/api/v1/projects
coven daemon stop
```

To see non-empty shapes, add a `familiars.toml` with two `[[familiar]]` entries to the home and register external sessions with `POST /api/v1/sessions/external`. That write is test setup against the disposable daemon. Compass never sends it. On 2026-12-09 the recorded results at the pinned release were: health `200` with `apiVersion` `coven.daemon.v1` and `covenVersion` `0.5.2`; the paginated session envelope with a `next_cursor` that returned the remaining row; a malformed cursor refused with `400 invalid_request`; familiars with `last_seen` and `memory_freshness` both "—"; overview counting the two non-terminal sessions as open; and `404 not_found` for the Project route.

## 10. Check the reader

The reader's behaviour is tested in Rust against a fake daemon on a private socket in a temporary home. No test reads your own Coven home. From the repository root:

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml
node --test tests/coven-read-shell.test.cjs
```

The first command needs the Rust toolchain and, on its first run, network access to fetch the locked crates and the pinned Coven commit. That is why it is a focused check and not a step of `verify-all`, which stays offline and takes seconds. The second command runs inside `verify-all`. It reads the shell's source and configuration and fails if the reader could send anything but its four `GET` requests, if a second command or capability appears, if the content policy widens, or if the client pin moves without this chapter.

The built binary prints the snapshot the window would receive and exits, without opening a window:

```sh
COVEN_HOME=/path/to/a/disposable/home src-tauri/target/debug/coven-compass --coven-snapshot
```

It exits 0 when the daemon was read and 3 when it was unavailable. Set `COVEN_HOME` explicitly for any check you record: without it the binary reads `~/.coven`.

## 11. The page side

Three files carry the read from the app's command to a projection. None of them makes a request.

| File | What it does |
| --- | --- |
| `src/coven-projection.ts`, generated into `dist/coven-projection.js` | The mapper. A pure function from one snapshot to a projection as of a given time: no DOM, no timers, no clock of its own when one is passed. It validates the snapshot first and refuses a wrong shape whole. It groups sessions into checkouts by the exact root string and never produces a Project: `projects` is always empty and `projectIdentity` is `not_issued`. |
| `dist/coven-read.js` | The source for `?source=coven` and its page. `bridge(window)` returns the app's command as a function that takes no arguments, or null in a browser. `createSource` implements `read()`, `current()` and `watch(listener)`, which returns `stop` and `refresh`. |
| `dist/projection-source.js` | Knows the mode and hands it to the two files above. If they did not load, it says so and reads nothing. |

Timing, all in `dist/coven-read.js` and `src/coven-projection.ts`:

| Quantity | Value | Why |
| --- | --- | --- |
| Poll interval | 10 seconds | The read is four local requests. |
| Freshness window | 30 seconds | Three missed polls. After it the read on screen is relabelled stale without waiting for the daemon. |
| Reread after `daemon_changed` | 1 second | The page says it is reading again. |
| Command guard | 45 seconds | The Rust side bounds its own reads at 12 seconds. The guard only ends a command that never settles. |

A status message depends on the state and its reason, never on the age, so a page can announce a change of state once and show the age elsewhere.

In a browser there is no command. `current()` and `read()` return `desktop_only` without calling anything, and `watch` reports once and sets no timer. `index.html` loads the two scripts with a plain script element each, beside `projection-source.js`. Selecting the mode therefore fetches nothing.

```sh
node --test tests/coven-projection.test.cjs tests/coven-read.test.cjs
```

Both files run inside `verify-all`. `tests/coven-read/daemon-snapshot.json` is the reader's own output against the pinned release on a disposable home with a synthetic roster and sessions, so the mapper is tested on what the Rust side really prints. To record it again, start a disposable daemon as in section 9 and run the command in section 10 with its output piped through `python3 -m json.tool`.

### The page

The page replaces the simulation UI. It has one status, one button and these sections, in this order: Daemon, Totals, Projects, Checkouts, Sessions, Familiars, and a list of what the simulation shows that this daemon cannot supply.

- **Status.** A polite live region with the state, its message, Coven's hint where there is one, and the reader's diagnostic. It is rewritten only when what it says changes, so a poll that finds nothing new announces nothing. The time of the last read sits outside it.
- **Read again.** Reads now and restarts the interval from that read. It is absent in a browser, where there is nothing to read.
- **Projects.** States that Project identity is not issued and that a checkout is not a Project. No Project, Project ID or Castle is drawn.
- **Missing values.** Each reads as the field map in section 5 words it, in a distinct style, and never as zero. The daemon's placeholder for a familiar's last-seen time is an em dash. The mapper turns it into a missing value.
- **Last known.** When the read on screen is stale by age or by clock skew, every heading and caption that sits over daemon values ends with "(last known, not current)".
- **A failed read clears the page.** Only the status, the button and the way back remain. Nothing from an earlier read stays, and the simulation does not appear.
- **A restart.** The status keeps a note naming the time of the first read from the new daemon until the next failed read.
- **Text only.** Every daemon string is set as text. Markup in a title or a path is shown as characters.
- **Styled without a style element.** The desktop app's content policy refuses a style element made by script: its `style-src` carries build-time hashes, which switch `'unsafe-inline'` off. The page applies its rules as a constructed stylesheet through the CSS object model, which the policy allows and which fetches nothing. A style element is the fallback where constructed sheets do not exist.

### Opening it in the desktop app

The Site's chrome has no link to this mode. The desktop shell opens it from a fixed list of two pages in `src-tauri/src/main.rs`:

- the **Source** menu, with "Simulation" and "Local Coven Daemon (Read-Only)"
- `COMPASS_SOURCE=coven` in the app's environment at launch. Any other value is ignored.

Both change the window's query and nothing else. In a browser the mode is reached by typing `?source=coven`, and reads nothing.

### The browser journey

```sh
node scripts/browser-qa-matrix.mjs --playwright <playwright-dir> --url <served dist/> --out <dir outside the repository> --only coven-read-qa
```

`scripts/coven-read-qa.mjs` runs in Chromium and WebKit, at desktop and phone widths. It has two parts.

1. **A plain browser tab.** The state is `desktop_only`. Every request the tab makes is `index.html` loading what its own markup names in any mode: the Site's files, its linked web font and its manifest. A probe installed before any page script records every `fetch`, `XMLHttpRequest`, beacon, `WebSocket`, `EventSource` and worker: none is started. Five minutes of page time later there is still no request and no timer has read anything.
2. **A test bridge.** The script, and nothing under `dist/`, injects an object shaped like the app runtime that answers from a queue. It walks every state in section 7 by keyboard and checks that every failed read leaves no row on screen, that the command is only ever called with its name, and that markup in a daemon string stays text. One case serves the document with a content policy that refuses script-made style elements, proves the policy is in force, and checks the page is still styled.

The bridge is a stand-in. This journey is browser evidence about the page. It is not evidence about the desktop app, the command channel or a daemon.

## 12. Not established by this chapter

- The app on the owner's own Coven home. The [operator guide](../coven-read-qualification.md) qualifies the packaged app on a disposable home and leaves that step to the owner.
- The command called from a real window, and the Source menu, beyond one check by eye on a disposable daemon (operator guide, step 3). The dated record covers the self-check, which bypasses the window, the command channel and the page.
- A notarized or distributed build, and a session list long enough to page against a real daemon. Paging is covered by the Rust unit tests against a fake daemon.
- Assistive technology. The journey checks roles, headings, focus and keyboard reach in two engines. No screen reader was run.
- A daemon replaced in the middle of a read. The client's refusal is mapped to `daemon_changed` and unit-tested at that mapping, but no test swaps a live daemon under an open client.
- Any daemon other than the pinned release on macOS. Windows and Linux desktop builds are not in scope.
- Whether the daemon's session ledger is complete for work started outside Coven. The daemon reports what it was told.
- Anything about a remote host, a hub node or a paired device.
