# Implementation plan: from visual simulation to canonical orchestration

The retained-attempt Mission view rechecks the owner on return and restores focus to the original attempt. A verified execution receipt establishes report provenance. Mission acceptance requires a separate decision. See the [local reader procedure](../../START_HERE.md#open-a-retained-mission-on-localhost).

## Current work and acceptance

The [Project directory](https://github.com/OpenCoven/coven-compass/pull/141) supports mission search and restores the originating result on return. The [Project request queue](https://github.com/OpenCoven/coven-compass/pull/142) opens on the selected Project and returns focus to its map tile. In the local simulation, View decision opens the exact applied resolution and restores the Project queue on return. Missing or ambiguous evidence leaves the link unavailable.

Compass serves a local 2D simulation with typed map geometry and replay. Val accepted the historical observation of one authorized Project in a dedicated Cave registry and closed #36. The [operator guide](../project-read-qualification.md) reproduces the capture, refusal and recovery checks. The [decision register](11-open-decisions.md) records the accepted producer and SDK revisions and the remaining broader integration decisions. [Pilot acceptance and receipts](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7283149159)

The browser matrix checks capture replacement and return to the original mission search result and focus in both engines. The [contributor instructions](../../START_HERE.md#verify-project-capture-and-return) give the focused job IDs. [Capture return qualification](https://github.com/OpenCoven/coven-compass/pull/156#issuecomment-7369212542)

Mission navigation in [PR #115](https://github.com/OpenCoven/coven-compass/pull/115) has Linux Chromium and WebKit keyboard evidence for desktop, portrait and landscape. The [contributor entry point](../../START_HERE.md#next-contributor-task) links the results and the remaining physical-device work.

The [mission inspector](https://github.com/OpenCoven/coven-compass/pull/157) keeps the active mission and tab visible in a full-height rail. The [New Mission workflow](https://github.com/OpenCoven/coven-compass/pull/158) presents the local rule before creation and exposes its rubric and limits in the saved Brief. The [contributor walkthrough](../../START_HERE.md#verify-new-mission-and-the-inspector) covers the two views and focus return. The authoritative evaluator and acceptance decisions remain with the owners identified under #35.

### Delivered foundations

| Milestone | Merged revision | Acceptance and subsequent changes |
| --- | --- | --- |
| M1 · One verification command | [#7 · 0c12450](https://github.com/OpenCoven/coven-compass/pull/7) | Run `node scripts/verify-all.mjs --check` on a clean checkout. Val retired the historical hosted Actions run and artifact requirement for #13 on November 23. Actions remains disabled. The required merge check is Vercel. |
| M2 · Generated evidence | [#8 · 5079373](https://github.com/OpenCoven/coven-compass/pull/8) | The verifier measures the suite and compares its output with [current.json](../../tests/evidence/current.json). Source checks guard against copying counts into other documents. |
| M3 · Reproducible guide and manifest | [#9 · e344547](https://github.com/OpenCoven/coven-compass/pull/9) | The stale-guide negative control and build-only manifest qualified the former release format. [#63](https://github.com/OpenCoven/coven-compass/pull/63) subsequently retired the guide and download. Edit the handoff chapters in Git. |
| M4 · Contributor entry points | [#10 · c1191b6](https://github.com/OpenCoven/coven-compass/pull/10) | [AGENTS.md](../../AGENTS.md) maps edits to checks, invariants and delivery steps. [CLAUDE.md](../../CLAUDE.md) points to that workflow. |
| M5 · Discovery packet | [#11 · 3ddeafe](https://github.com/OpenCoven/coven-compass/pull/11) | Verify the pinned packet with `shasum -a 256 -c SHA256SUMS` in its [directory](../discovery/2026-11-19-d01-d04/). Val accepted the research. Nova retains decision routing in #2. |
| M6 · Projection sources | [#12 · e556b08](https://github.com/OpenCoven/coven-compass/pull/12) | Simulation and fixture modes expose freshness and availability. [#34](https://github.com/OpenCoven/coven-compass/pull/34) hardened version, time and container handling. Run `node --test tests/projection-source.test.cjs`. |

The keyboard and compact-label follow-ups landed through #43 and #47. The strictly 2D presentation in #48 superseded #32. Public entry-point qualification was delivered under #38. [#13](https://github.com/OpenCoven/coven-compass/issues/13) records the milestone history. The Projects drawer fix from #67 landed with #77. [#66](https://github.com/OpenCoven/coven-compass/issues/66) records the cold WebKit pointer and control journeys on the pre-#103 main and the drawer candidate. [#103](https://github.com/OpenCoven/coven-compass/pull/103) subsequently landed the responsive drawer and the shared regression for descendant activation and compact task captions. The Projects-to-Trace touch journey landed in [#121](https://github.com/OpenCoven/coven-compass/pull/121). Its [browser checks](../../AGENTS.md#where-to-make-a-change) cover focus moving during an inside tap and deliberate outside dismissal.

The [#40 recovery](https://github.com/OpenCoven/coven-compass/pull/109) passed the six-cell budget twice on the candidate and again on merged main. The [reference-host report](../map-performance.md#merged-revision) links the measurements and profiles.

The visual hierarchy in [#123](https://github.com/OpenCoven/coven-compass/pull/123) landed at `8a7dc8eda124f6a4e6cbfc11cf7fb45e39caec8c` with the same tree as qualified head `bee8b88855856313d617e79e05dc83e5a6ef8723`. The unchanged reference-Mac matrix met the 100 ms warmed-median overview return budget at each Project count on both viewports. [Qualification and merge receipt](https://github.com/OpenCoven/coven-compass/pull/123#issuecomment-7257526741)

The first-visit guide and README walkthrough runner were verified on landed main. The mission search journey returned to the original result in both engines. The screenshot runner staged all three subjects and refused a wrong-revision refresh without rewriting them. [First-visit evidence](https://github.com/OpenCoven/coven-compass/issues/149#issuecomment-7369311926) · [Screenshot evidence](https://github.com/OpenCoven/coven-compass/issues/152#issuecomment-7369311946)

Val accepted the owner-local retained Mission journey in [#160](https://github.com/OpenCoven/coven-compass/issues/160#issuecomment-7436575181). The [Mission view](https://github.com/OpenCoven/coven-compass/pull/171) reopens the original attempt and shows its receipt-bound report. The owner-confirmed pilot pair passed restart, wrong-owner denial, reader and producer rollback, and unresolved-acknowledgment checks. #35 tracks the separate terminal acceptance decision.

Val decided on 2026-12-09 that the desktop app may read the owner's local Coven daemon, read-only ([#203](https://github.com/OpenCoven/coven-compass/issues/203), D03 scoped). [Chapter 17](17-coven-read-adapter.md) maps every value the read shows to a daemon field at a pinned Coven revision, and lists what the daemon cannot supply. The app reads through Coven's own client and shows sessions, familiars and the daemon's totals. It shows no Project: the daemon publishes none, so sessions are grouped by the checkout root they reported and Project identity reads as not issued. The packaged app's reader is qualified on a disposable Coven home by the [operator guide](../coven-read-qualification.md); its window and Source menu were checked by eye, outside the record. The static Site still has no daemon transport.

### Next decisions and delivery gates

Check the [contributor entry point](../../START_HERE.md#next-contributor-task) for setup and focused checks. The issue links carry current claims and acceptance receipts.

| Issue | Status and owner | Next verification |
| --- | --- | --- |
| [#2 · Project discovery](https://github.com/OpenCoven/coven-compass/issues/2) | Sage’s research and the dedicated Cave pilot are accepted. Nova routes broader D01–D04 decisions. Coven owns the daemon Project, with downstream adoption tracked in [SDK #31](https://github.com/OpenCoven/sdk/issues/31). [Discovery disposition](https://github.com/OpenCoven/coven-compass/issues/2#issuecomment-7369219637) | Pin the published producer and exercise source-tagged lookup, checkout enrollment and migration refusals. Keep broader discovery and transport decisions in the [decision register](11-open-decisions.md). |
| [#203 · Desktop read of the local Coven daemon](https://github.com/OpenCoven/coven-compass/issues/203) | The contract map, the reader, the projection page and the packaged qualification are delivered as one stack. Val merges. Remote hosts, loopback TCP, the Cave client path, credentials and every write stay undecided under D03 to D05. | Val opens the built app on their own daemon by hand, following [section 5 of the guide](../coven-read-qualification.md#5-the-one-manual-step-your-own-daemon). Projects appear only after Coven publishes them ([Coven #1833](https://github.com/OpenCoven/coven/issues/1833)) and a client carries them ([SDK #31](https://github.com/OpenCoven/sdk/issues/31)). |
| [#20 · Castle reference](https://github.com/OpenCoven/coven-compass/issues/20) | The pure exact-pair join landed in [#26](https://github.com/OpenCoven/coven-compass/pull/26). [Host #16](https://github.com/OpenCoven/coven-host/pull/16) and [Castles #29](https://github.com/OpenCoven/coven-castles/pull/29) are drafts. Host or lifecycle must identify the owner-authorized read for the Castle ID and original Cave pair. [Producer evidence](https://github.com/OpenCoven/coven-compass/issues/20#issuecomment-7368719733) | Run the real producer-to-Compass join with exact, wrong-issuer, wrong-reference, alias, ambiguous and partial inputs. Include [Host upgrade and compatibility evidence](https://github.com/OpenCoven/coven-host/pull/16#issuecomment-7235738424). |
| [#35 · Brief success policy](https://github.com/OpenCoven/coven-compass/issues/35) | The local editor and inspector are delivered. Psyche owns the evaluator and evidence binding. Coven owns retry and acceptance. [Owner question](https://github.com/OpenCoven/coven-compass/issues/35#issuecomment-7368700532) | Verify the authoritative failed attempt, reconciled bounded retry and terminal acceptance receipt at pinned revisions. Carry forward [cumulative budget and unsettled-effect controls](https://github.com/OpenCoven/coven-compass/issues/35#issuecomment-7258118213). |
| [#37 · Outcome targets](https://github.com/OpenCoven/coven-compass/issues/37) | Depends on #35. Retention shortfall in days is proposed. The producer owner must approve the source and define finality and corrections. [Metric proposal](https://github.com/OpenCoven/coven-compass/issues/37#issuecomment-7383914467) | Exercise duplicate, partial, stale, refunded and corrected observations. Retain the source and authoritative acceptance receipts. |
| [#39 · Accessibility qualification](https://github.com/OpenCoven/coven-compass/issues/39) | The complete Chromium and WebKit matrix passed. Mobile qualification is deferred. [Browser evidence](https://github.com/OpenCoven/coven-compass/issues/39#issuecomment-7456141472) | Prioritize native recording import and keyboard navigation in the packaged macOS app, then desktop browser navigation and keyboard focus on Linux. [Qualification scope](../../MOBILE_READINESS.md#current-qualification-priority) |

## Proposed production phases

W01–W14 below describe proposed production work. Use the issue table above to locate delivered evidence and current dependencies. Repository paths are relative to the checkout. Consult the [source ledger](12-source-ledger.md) and [owner architecture instructions](source-context/user-architecture-instructions.md) when resolving a contract with its steward.

## Ownership to confirm

| Component | Responsibility to preserve |
| --- | --- |
| Familiar Contract | Governed identity, exact authorized root and revision. |
| SPAR | Continuity profile/query plane; no second identity root or database. |
| Coven Threads | Protected-surface authorization and proposal-versus-commit decisions. |
| Psyche | Canonical task, lane, lease, approval, receipt, retry, and recovery semantics. |
| Coven | Daemon authority, persistence, sessions, runtime execution, authoritative transitions. |
| Coven Host | Discover its actual role; bind remote execution/access to canonical Coven authority. |
| Coven Runtimes / SDK | Runtime capability conformance and constrained canonical client bindings. |
| Compass / Cave | Project-scope visualization and human oversight; discover where production UI belongs. |
| Psyche Build / CLI | Coding cockpit and terminal clients consuming the same authorized objects. Discover the CLI’s relationship to Coven Code. |

These boundaries are design constraints, not evidence that every component already exposes the required capability. Before adding any service, schema, storage, or adapter, establish whether an existing component owns it.

## Phase 0 — repository and contract discovery

### W01 · Pin the integration surface

**Owner:** integration lead with each repository maintainer. **Dependencies:** none. **Discover:** scoped `AGENTS.md`, README, ADRs, package/lock files, schemas, CI, release artifacts, worktree state, and relevant open work. Inventory actual repositories and revisions without modifying unrelated changes. Map requested names to current components; record unavailable repositories explicitly.

**Acceptance:** a versioned owner map identifies authority, client, persistence, identity, runtime, and deployment boundaries. **Evidence:** exact revisions, file references, commands, and unresolved access questions. A missing contract produces a discovery issue, not a guessed API.

### W02 · Establish the canonical object and transition map

**Owner:** Psyche, Coven, Threads, Familiar Contract, and SDK maintainers. **Dependencies:** W01. **Discover:** project/scope, mission/task, familiar/session, agent/attempt, proposal/decision, lease/fence, event/cursor, receipt, cancellation, and limit definitions. Identify authentication, atomic authorization/commit behavior, idempotency rules, and supported compatibility policy.

**Acceptance:** every displayed quantity and proposed command maps to a canonical field or an explicit missing capability. Differentiate an agent identity, execution attempt, and lease. **Evidence:** source-backed mapping and a proposed contract change only where an existing owner needs one. This is the first integration gate.

## Phase 1 — read-only canonical projection

### W03 · Implement the constrained read adapter

**Owner:** SDK and the existing client/projection owner. **Dependencies:** W02. **Discover:** authenticated snapshot/query APIs, event subscriptions, pagination, cursor semantics, ordering, and reconnect behavior. Implement the smallest supported adapter; preserve revisions and provenance in its output. Do not move the prototype’s `apply()` or `emit()` reducer into a new authoritative service.

**Acceptance:** a canonical fixture or daemon snapshot produces the expected view; event gaps suspend claims of freshness and trigger supported reconciliation. **Evidence:** adapter tests, recorded input versions, and a real-daemon read trace when available. No protected write is required for this phase.

**Delivered for one transport (#203):** the desktop app's read of the owner's local daemon over its private socket, by snapshot and polling. [Chapter 17](17-coven-read-adapter.md) is its W02 map and W03 adapter record. It reads no events, so it makes no claim about event gaps: a read is fresh, stale by age, partial, reconciling after a daemon change, or unavailable with a reason. Projects, Castles, missions, requests and seal quantities are outside it and stay with their owners. Every other transport in this packet is still open.

### W04 · Bind the visual grammar to source-backed facts

**Owner:** Compass/Cave UI owner with Psyche review. **Dependencies:** W03; static component work may proceed after W02. **Discover:** existing UI components, accessibility conventions, and navigation ownership. Replace `atlasSnapshot()` sample totals with adapter-derived data. Keep uniform project boundaries, mission seals, familiar identity marks, selected-mission agent dots, and boundary decision entry points.

**Acceptance:** exact counts remain available beside minimum-angle and pip-cap encodings; stale/disconnected/reconciling are explicit connection conditions, separate from the six mission states. Missing data never becomes zero by default. **Evidence:** projection fixtures, interaction/accessibility results, and traceable seal calculations.

## Phase 2 — authenticated proposals and decisions

### W05 · Enforce the protected command boundary

**Owner:** Coven Threads and Coven, consuming Psyche contracts. **Dependencies:** W02; W03 provides readback. **Discover:** principal authentication, session binding, authorization objects, immutable snapshots, revocation checks, replay defense, and durable receipts. Build the supported proposal/decision route in its canonical owner. Treat every client field as untrusted.

**Acceptance:** final authorization and commit are atomic or use the same immutable authorized snapshot. Wrong principal, identity revision, scope, stale authorization, or replay cannot produce a protected effect. **Evidence:** red-to-green boundary tests at the enforcing server, including revocation between proposal and decision. UI-only checks cannot close this packet.

### W06 · Present pending, rejected, and uncertain outcomes accurately

**Owner:** Compass/Cave and SDK. **Dependencies:** W05. **Discover:** decision request/result shapes and operation-status lookup. Replace the local `resolve()` simulation with proposal submission and authoritative readback. Submission remains pending until a canonical outcome is known; transport loss produces an explicit unknown outcome.

**Acceptance:** the boundary square opens relevant pending decisions, review displays actual operation and scope, and duplicate input cannot duplicate execution. Rejection or a lost acknowledgement never causes an automatic permission retry. **Evidence:** UI contract tests and server receipts correlated to a single operation identity.

## Phase 3 — bounded execution in one Project

### W07 · Connect one scoped execution path

**Owner:** Coven, Psyche, and Coven Runtimes. **Dependencies:** W05 and runtime capability discovery. **Discover:** supported runtime descriptors, task assignment, lane scheduling, lease acquisition, fencing, workspace boundaries, and result receipts. Choose a reversible pilot task within a specifically authorized project scope. Bind execution to the exact familiar root/revision and authorized operation.

**Acceptance:** one canonical mission can create bounded work, expose its attempts, and produce durable receipts. A stale worker or substituted identity cannot commit. **Evidence:** real runtime/daemon integration, lease/fence observations, allowed/denied side-effect checks, and cleanup records.

### W08 · Make cancellation and limits authoritative

**Owner:** Psyche and Coven; clients expose results. **Dependencies:** W07. **Discover:** cancellation races, attempt completion, elapsed/token/budget accounting, reservation rules, and retry ownership. Define the observable behavior for an in-flight effect when cancellation arrives; do not promise rollback unless a canonical operation supports it.

**Acceptance:** reaching a bound stops further unauthorized work, increasing a limit follows protected authorization, and cancellation distinguishes requested, accepted, stopping, and terminal outcomes where the canon supports them. **Evidence:** deterministic race tests and daemon restart tests. A coral rim is a warning projection, never enforcement.

## Phase 4 — Host synchronization and recovery

### W09 · Bind remote Host execution to existing authority

**Owner:** verified Coven Host owner with Coven, Runtimes, and identity maintainers. **Dependencies:** W07 and W01’s deployment inventory. **Discover:** trust establishment, credential placement, host enrollment, session scopes, network assumptions, capability negotiation, and where durable state lives.

**Acceptance:** remote placement changes the execution surface without creating another identity root or authorization authority. An untrusted or incompatible host cannot acquire protected capability by claiming it. **Evidence:** an explicit trust/data-flow diagram, capability failure tests, and authenticated remote execution under a bounded pilot principal.

### W10 · Recover without duplicate effects or invented truth

**Owner:** Coven/Psyche persistence and Host transport owners. **Dependencies:** W09. **Discover:** acknowledgements, durable cursors, reconnect snapshots, conflict policy, operation lookup, fencing persistence, and recovery ownership. Exercise lost messages and host/daemon restarts at transition boundaries.

**Acceptance:** unknown outcomes reconcile against canonical receipts; repeated events converge without repeating effects; stale leases cannot regain authority; synchronization conflicts remain explicit until canonically resolved. **Evidence:** reproducible fault-injection traces with operation IDs, event positions, authority revisions, final state, and side-effect counts.

## Phase 5 — Psyche Build, CLI, and Cave parity

### W11 · Integrate Psyche Build as a canonical consumer

**Owner:** Psyche Build and SDK. **Dependencies:** W03–W08; remote features wait for W10. **Discover:** existing task/lane views, proposal surfaces, receipt links, coding workspaces, and recovery UI. Preserve Build’s specialized cockpit without inventing an independent scheduler or approval store.

**Acceptance:** Build and Compass show the same underlying mission, attempt, proposal, and receipt identities. A changed view does not change authority. **Evidence:** a shared scenario replayed through both clients and canonical state comparisons.

### W12 · Verify packaged CLI and oversight parity

**Owner:** actual CLI/Coven Code owner, Cave, SDK, and packaging maintainers. **Dependencies:** W05–W08. **Discover:** real supported commands, machine-readable output, exit behavior, configuration, authentication, and packaged entry points. Document discovered commands only after verifying them.

**Acceptance:** packaged CLI, Cave, Build, and Compass preserve pending/committed/rejected/unknown distinctions and point to the same receipts. Noninteractive use fails closed when required authority is absent. **Evidence:** installed-package tests and a cross-client operation matrix; source imports alone do not prove the shipped CLI works.

## Phase 6 — packaging and bounded pilot gates

### W13 · Produce a reproducible review package

**Owner:** release/package owner and integration lead. **Dependencies:** relevant client work and contract compatibility decisions. **Discover:** current release policy, artifact signing/checksums, supported platforms, upgrade behavior, and CI gates. Identify the production artifact and its release owner. The former Site handoff ZIP was retired in #63.

**Acceptance:** the exported source verifies without Git history, contains accurate provenance, excludes secrets/runtime data, and exposes known limitations. Production packages meet their existing gates. **Evidence:** checksums, clean extraction validation, packaged-client results, and exact command logs.

### W14 · Run an explicitly bounded pilot

**Owner:** principal/product owner with Coven, Host, and client maintainers. **Dependencies:** W10–W13 and all applicable acceptance gates. **Discover:** authorized principals, project scope, runtime capabilities, limits, observability, recovery ownership, and rollback procedure.

**Acceptance:** the agreed workload completes with inspectable authorization and receipts; injected failures recover as specified; no unexplained or duplicate protected effects remain. **Evidence:** the matrix in [07-validation-and-acceptance.md](07-validation-and-acceptance.md), unresolved-risk register, and explicit publication/deployment authorization. Do not infer production readiness from the visual prototype or unit suite.

## Sequencing rule

Advance by evidence rather than calendar dates. Discovery unlocks parallel projection, enforcement, and runtime work against the same pinned contracts. Protected effects wait for enforcement; remote execution waits for bounded local execution; cross-client acceptance waits for authoritative results. Packaging can prepare early, but a pilot cannot bypass unfinished authority, recovery, or compatibility gates.

The retained Brief now has a read-only retention example. The owner questions remain open. Which observation supersedes an earlier report and when is it final? Which evaluation binds the candidate, attempt, evidence and policy revision? Which receipts permit another attempt or record terminal acceptance? [Observation finality (#37)](https://github.com/OpenCoven/coven-compass/issues/37) · [Psyche evaluation and Coven authority (#35)](https://github.com/OpenCoven/coven-compass/issues/35)

### Automated fold and focus coverage

The rehearsal candidate `4765de96209ee30d9c5fa3d1aea552cf34f60ac4` landed in [PR #177](https://github.com/OpenCoven/coven-compass/pull/177) at `e8eace102f3e4efce21c0dcc744cda28ffb4467c`. From the repository root run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm test` and `pnpm dev`. Check the served files with `node scripts/verify-served.mjs http://127.0.0.1:8000/ HEAD`. Run the browser matrix with `--only duo-companion-qa` in Chromium and WebKit. Both engines preserved Source survey and returned focus to the expected control on both paths.

Val retired the physical Duo requirement. The automated rehearsal covers both focus returns. Hardware focus remains unverified. A future voluntary observation can be recorded in [#39](https://github.com/OpenCoven/coven-compass/issues/39).
