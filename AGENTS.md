# AGENTS.md: working in coven-compass

Coven Compass is a static Site (`dist/`) that maps Projects, missions, and familiars. Its interface is built on [shadcn/ui](#ui-stack-shadcnui-dependencies-allowed): npm dependencies and a UI build step are allowed. **It is a local simulation.** It doesn't connect to a Coven daemon, run agents, or grant authority. The integration plan in `docs/handoff/` is a proposal, not a contract.

People reading this: Val owns the repo and merges. Nova coordinates and routes work. Familiars such as Sage (research) and Cody (Claude Code, implementation) take lanes.

## UI stack: shadcn/ui (dependencies allowed)

**Decision (Val, 2026-12-06): Compass uses real shadcn/ui so the interface is polished and professional.** This replaces the earlier "buildless, dependency-free" rule. It also replaces the same day's interim plan to rebuild shadcn by hand in plain CSS. Don't propose a vanilla reimplementation, and don't hand-roll a control that shadcn/ui provides.

- **Stack.** The interface is built from React, Tailwind CSS v4 and shadcn/ui components on Radix primitives, compiled by Vite. Add components with the shadcn CLI and compose screens from them: button, badge, toggle group, tabs, sidebar, sheet, dialog, dropdown menu, tooltip, select, input, separator, scroll area and so on.
- **Shape: React islands.** A `ui/` workspace builds a bundle into `dist/ui/`. It mounts the chrome around the existing map: the header, the Projects and Missions sidebar, the Psyche rail, map overlays, dialogs and sheets. The map scene, replay and simulation stay in `dist/index.html` and `src/` unless Val decides otherwise.
- **How an island mounts.** `dist/index.html` loads `ui/islands.css` and the classic script `ui/islands.js` before the vanilla modules. The script sets `window.CompassUI`. The vanilla code keeps the host element: its ID, `hidden` state, grid placement, focus and events. It calls a mount such as `CompassUI.approvalBar(host)`, which renders the contents synchronously and returns an update function. The approval bar (`ui/src/islands/approval-bar.tsx`, driven by `dist/priority-approval.js`) is the reference. The islands stylesheet has no global reset and no `:root` tokens of its own. Tokens and a scoped reset hang off `.compass-ui`, and utilities are generated only from `ui/src/islands/`. The app's element resets sit in the lowest cascade layer (`compass-base`) so utilities win. Everything else in the app stays unlayered and still wins. `(cd ui && corepack pnpm run check)` fails if a generated class or theme variable shares a name with the app (`ui/island-names.mjs`, pinned by `tests/island-names.test.cjs`).
- **Tokens.** Use shadcn's token names (`--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--sidebar-*` and `--radius`) and give them the muted palette values settled in #116. Don't introduce raw colors, radii or shadows outside the token layer.
- **The build output is committed.** `dist/ui/` is a generated file: commit it with its source and never hand-edit it. A staleness check fails when it is out of date, as with the TypeScript modules below. Vercel keeps serving `dist/` without a build, so `verify-served` still compares deployed bytes with Git.
- **Migrate one surface per PR.** Keep the IDs, roles and accessible names that `dist/map-focus.js` and the `scripts/*-qa.mjs` journeys rely on, or update those scripts in the same PR and say so. Capture before and after screenshots at desktop and narrow widths.
- **Pin and scope dependencies.** Pin exact versions and commit the lockfile. Dependencies serve the interface. Keep the simulation model, layout geometry, viewport fit and projection sources as pure modules with no runtime dependencies. No dependency may open a network connection, so invariant 3 still holds. The secret checks apply to `ui/` like any other source.
- **The invariants still apply.** A shadcn Collapsible or Accordion meets invariant 8 only with a visible label, a whole-row trigger with accurate `aria-expanded` and `aria-controls`, and the shared plus or minus marker. A shadcn Dialog or Sheet must pass invariant 9: a backdrop press dismisses it, a drag that starts inside doesn't, and focus returns to the opener. Icons and illustrations stay 2D (invariant 7). `scripts/check-source.mjs` scans `dist/ui/` and the authored `ui/src/` with the 2D rules. For that reason, tw-animate-css and Radix ScrollArea are left out: their transforms use `translate3d` and `scale3d`. Use the 2D keyframes in `ui/src/styles/theme.css` and native overflow with `scroll-thin` instead. The only exemption is tailwind-merge's inert class-name table (`perspective:[{perspective:[…`) inside generated `dist/ui/` scripts, which `tests/check-source-2d.test.cjs` pins.

## How work flows (from issues #1–#3)

1. **Claim it.** Comment on the issue that you're taking it and name the branch, for example "Claiming this — Cody (Claude Code) is picking up …".
2. **Branch** `compass/<topic>` off `main`. Make one bounded change per branch. If a PR depends on another open PR, stack it (base it on that branch) and say so in the body.
3. **Open a PR against `main`. Don't merge it; Val merges.** In the body include what changed, any deliberate departures from the brief, the commands with their results, what wasn't checked, and the completion record. A PR closes an issue only when Val approves.
4. **Out-of-brief work gets its own branch and PR.** If you find uncommitted edits you didn't make, don't commit or discard them. Report them with timestamps and ask. When Val decides to discard, keep a backup patch outside the repo.
5. **Read-only lanes** (discovery, research) cite the exact pinned revision of every repo they read. They deliver files with sha256 digests and a receipt id (for example `RESEARCH-YYYYMMDD-TOPIC`). They mark recommendations as proposals, not owner decisions.
6. **Status comments** say plainly what's merged, open, committed, or pending, so another agent can pick up the work.

Work in an isolated checkout and install the [clone-local hooks](SECURITY.md#before-contributing) before editing. Use the [source table](#where-to-make-a-change) to find the focused check. Run the full verifier before committing, then check the committed candidate and attach the [completion record](docs/handoff/10-agent-task-prompts.md#required-completion-record) to the PR.

Write each rendered Markdown paragraph on one logical source line. Preserve headings, lists, tables and code blocks. Before sending or updating an issue, comment, review or PR, inspect the exact serialized body and join unintended prose breaks. Check the rendered preview when available.

## One command

```bash
(cd src && corepack pnpm install --frozen-lockfile)                  # install the pinned verification compiler once per checkout
(cd ui && corepack pnpm install --frozen-lockfile)                   # install the pinned shadcn/ui toolchain once per checkout
node scripts/verify-all.mjs           # run before every commit; writes tests/evidence/current.json
node scripts/verify-all.mjs --check   # checks the checkout and fails on stale evidence
sh scripts/verify-checkout.sh         # same command (wrapper kept from #6)
```

Verification checks the public site, source, Node suite, and crown. Use Node.js 24 and Python 3.10+. Preview locally with `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist`. Reuse port 8000 for the user-facing preview across revisions. When switching checkouts, confirm which directory the Compass listener serves before replacing it on that port. Close temporary preview servers after verification.

**Browser QA, one command.** Install Playwright 1.64.1 outside the checkout (see the header of `scripts/browser-qa-matrix.mjs`), serve `dist/`, and run `node scripts/browser-qa-matrix.mjs --playwright <install> --url <served-url> --out <dir outside the repo>`. It verifies the served files and runs every `scripts/*-qa.mjs` in each engine, mode and fixture it supports. It writes `browser-qa-evidence.json` with the revision, browser versions, and each job's command, exit code and counts, and exits non-zero on any failure or a Playwright version mismatch. Use `--only <script>` and `--engine <chromium|webkit>` for a focused run. Add a new `scripts/*-qa.mjs` to its matrix, or `tests/browser-qa-matrix.test.cjs` fails. The test also requires each script flag to run in a matrix job or have a reason in `SUBSETS` or `EXCLUDED`.

Commit any regenerated `tests/evidence/current.json`. GitHub Actions is disabled. The [security policy](SECURITY.md#public-repository-protections) lists the required merge check.

## Where to make a change

Choose an issue from the [contributor entry point](START_HERE.md#next-contributor-task). Run the focused check for the editable source below, then run `verify-all` before committing.

| Change | Edit | Focused check |
| --- | --- | --- |
| Project form and mission inspector | `dist/index.html` | `node --test tests/mission-interactions.test.cjs`, then exercise the form in a desktop and a narrow browser |
| Routes and mission browser | `src/mission-navigation.ts`, `dist/atlas-ui.js`, and their bindings in `dist/index.html` | `node --test tests/navigation.test.cjs tests/navigation-notice.test.cjs tests/mission-interactions.test.cjs` |
| Project directory mission search and return focus | `dist/atlas-ui.js`, `dist/index.html`, and `dist/atlas.css` | Run the browser-matrix command above with `--only atlas-discovery-qa` for desktop and narrow keyboard, pointer and touch journeys. |
| Coven Needs review queue and shared Psyche confirmation | `dist/review-queue.js`, `dist/review-queue-ui.js`, `requestConfirmation` in `dist/index.html` | `node --test tests/review-queue.test.cjs`. Run `scripts/review-queue-qa.mjs` and `scripts/inbox-event-qa.mjs` from the external Playwright install with the preview URL and engine (`chromium` or `webkit`). |
| Review requests from a Project | `dist/index.html`, `dist/review-queue.js`, `dist/review-queue-ui.js`, and `dist/semantic-map.css` | Run `node --test tests/review-queue.test.cjs` and the browser-matrix command above with `--only project-request-review-qa,decision-history-qa` to check review, exact-event history and focus return. |
| shadcn/ui components, tokens and the UI kit | `ui/src/`, then `(cd ui && corepack pnpm run build)` to regenerate `dist/ui/` | `(cd ui && corepack pnpm run typecheck && corepack pnpm run check)`, `node --test tests/check-source-2d.test.cjs tests/island-names.test.cjs`, run `scripts/kit-rails-qa.mjs` (rails after shadcn's sidebar-15 block: header toggles, project switcher, collapsible projects, focus) and `scripts/kit-request-qa.mjs` (request review: dialog on desktop, drawer on phones, tabs, hover cards) in both engines, then open `/ui/kit.html` at desktop and narrow widths |
| Approval bar island | `ui/src/islands/approval-bar.tsx` for its contents, `dist/priority-approval.js` for its data and the dialog, `dist/priority-approval.css` for the strip | Rebuild `dist/ui/`, then run `scripts/priority-approval-qa.mjs` and `scripts/review-queue-qa.mjs` in both engines |
| Workspace header island (the bar above the map, the view switcher, Stop, Tools, the status row) | `ui/src/islands/workspace-header.tsx` and `ui/src/islands/view-switcher.tsx` for what the controls look like, `dist/workspace-header.js` for mounting and the Inbox and Stop model, `dist/atlas-ui.js`, `dist/reader-views.js` and `dist/index.html` for events and state, `dist/project-evidence.css` for the status row | Rebuild `dist/ui/`, then run the browser-matrix command above with `--only workspace-header-qa,project-preview-qa,reader-views-qa,disclosure-qa,plan-qa,project-health-qa`. The header is 48px on desktop and 49px on touch layouts; `plan-qa` and `reader-views-qa` measure the map against it. |
| Left rail islands (the Project directory and the mission browser) | `ui/src/islands/left-rail.tsx` for what the two panels look like, `dist/atlas-ui.js` for the hosts, the row models, focus, keys and events, `dist/atlas.css` for where the hosts sit (a rail with a pointer, a sheet on touch layouts) | Rebuild `dist/ui/`, then run the browser-matrix command above with `--only left-rail-qa,project-drawer-qa,project-selection-qa,atlas-discovery-qa,project-preview-qa,mission-request-qa`. Rows are drawn from a model; fixed parts are looked up by ID and written by `atlas-ui.js`, so keep their IDs. |
| Psyche rail island (the tab row that is its header, the window buttons, the composer) and the header's Psyche toggle | `ui/src/islands/psyche-rail.tsx` for the frame, `dist/psyche-rail.js` for its mount and model, `dist/index.html` for the tabs' behavior, the four panels' contents, the composer's logic and where the panel sits | Rebuild `dist/ui/`, then run the browser-matrix command above with `--only psyche-rail-qa,project-preview-qa,mission-journey-qa,team-templates-qa,reader-views-qa,review-queue-qa`. The four tab panels are empty hosts that `index.html` fills; keep their IDs and the composer's. |
| Request dialog islands (the approval dialog and the review queue's frame) | `ui/src/islands/approval-dialog.tsx` and `ui/src/islands/review-queue.tsx` for the shells (shadcn Dialog from 768px up, Drawer on phones), the headers, the facts panel, the hover cards and the decision in the footer; `ui/src/lib/dialog-keys.ts` for Tab order and key containment; `dist/priority-approval.js` and `dist/review-queue-ui.js` for when each opens and closes, where focus goes and what the queue lists; `requestConfirmation` in `dist/index.html` for the request card | Rebuild `dist/ui/`, then run the browser-matrix command above with `--only request-dialogs-qa,priority-approval-qa,disclosure-qa,review-queue-qa,inbox-event-qa,mission-request-qa,decision-history-qa,project-request-review-qa`. Both dialogs are in the page only while open, inside `#compassPortals`. `review-queue-ui.js` writes the queue's parts by ID, so keep them. Dismissal (invariant 9) comes from Radix through `onOpenChange`; `request-dialogs-qa` and `disclosure-qa` assert it. With reduced motion they open without an animation, because QA and the app measure them in the same frame. |
| Overlay islands (the Map key, Project evidence, and the Seal lab's frame) | `ui/src/islands/island-dialog.tsx` for the shell they share (shadcn Dialog or Sheet from 768px up, Drawer on phones; it is in the page only while open); `ui/src/islands/map-key.tsx`, `project-evidence.tsx` and `seal-lab.tsx` for the three; `dist/index.html` (`openKey`, `closeKey`, `setFs`) for the key's state and drawings, `dist/project-evidence.js` for the sheet's contents, which it writes into the island's parts by ID after each open, and `dist/seal-lab.js` for the lab's panel, which it hands to the frame as a node | Rebuild `dist/ui/`, then run the browser-matrix command above with `--only overlay-islands-qa,project-preview-qa,project-health-qa,disclosure-qa,seal-legend-qa,plan-qa,left-rail-qa,browser-qa` in both engines. The module that owns an overlay opens and closes it and moves focus; the island reports Escape, a backdrop press and a pull on the drawer's handle through `onDismiss`. |
| Mission editor island (New mission with its brief open, and Edit brief) | `ui/src/islands/mission-editor.tsx` for the frame (a shadcn Dialog at every size, through `IslandDialog` with `phone="dialog"`); `dist/index.html` for everything else: `syncMissionEditor` moves the page's one form (`#empty`) into the dialog and back to the map, `dismissMissionEditor` answers Escape and a backdrop press, and the `#missionEditor` rule sets the dialog's place, size, text size and line height; `dist/mobile-ui.js` leaves the form alone while it is inside the dialog | Rebuild `dist/ui/`, then `node --test tests/mission-interactions.test.cjs tests/mobile-ui.test.cjs` and the browser-matrix command above with `--only mission-editor-qa,mission-journey-qa,team-templates-qa,project-preview-qa,disclosure-qa,browser-qa` in both engines. Move the form back to the map before drawing the island closed, or the form leaves the page with the dialog. |
| Projection page island (what `?source=fixture…` or an unknown source shows instead of the app) | `ui/src/islands/projection-page.tsx` for the page (shadcn Card, Alert, Empty, Table); `dist/projection-source.js` (`renderStandalone`) for reading the source, the view model, and the plain page it builds itself when the island bundle is not there (the unit tests call it that way) | Rebuild `dist/ui/`, then `node --test tests/projection-source.test.cjs` and the browser-matrix command above with `--only projection-page-qa,browser-qa,reader-views-qa` in both engines. Keep `.pv-status` (with `role="status"` and `data-state`), `.pv-badge`, `.pv-table`, `.pv-scroll` and `.pv-brief` in both forms of the page. |
| Map and camera | `src/atlas-layout.ts`, `src/atlas-viewport.ts` | `node --test tests/atlas-layout.test.cjs tests/atlas-viewport.test.cjs` |
| Projects drawer and Trace | `dist/atlas-ui.js`, `dist/atlas.css`, Trace in `dist/index.html` | Run `scripts/project-drawer-qa.mjs` and `scripts/trace-panel-qa.mjs` beside external Playwright with the preview URL and engine (`chromium` or `webkit`). The Trace runner enters through the Projects drawer at narrow widths and checks that an inside tap keeps Trace open and an outside tap closes it. For row activation, run `scripts/project-selection-qa.mjs` with the URL, engine and `pointer` or `controls`. |
| Mobile controls and focus | `dist/mobile-ui.js`, `dist/mobile-interactions.js`, `dist/atlas.css` | `node --test tests/mobile-*.test.cjs` |
| Map keyboard focus (one Tab stop, arrow keys inside) | `dist/map-focus.js`, `atlasFocusable` in `dist/index.html` | `node --test tests/map-focus.test.cjs`, then Tab through the map in a browser |
| Simulation fold (what an event does to the world) | `src/simulation-model.ts` | `node --test tests/simulation-model.test.cjs tests/replay-*.test.cjs tests/approval-replay.test.cjs` |
| Projection sources (`?source=`) | `dist/projection-source.js`, `dist/fixtures/`, the guard at the top of the inline script in `dist/index.html` | `node --test tests/projection-source.test.cjs tests/castle-join.test.cjs` |
| Brief success policy (proposal, #35) | `dist/brief-policy.js` (model), `dist/brief-policy-view.js` and `dist/brief-policy.css` (panel in the inspector's Brief tab and in `?source=fixture&scenario=brief-…`), `dist/brief-policy-editor.js` (success criteria in New mission and Edit brief), `dist/fixtures/brief-policy-cases.json`, [chapter 16](docs/handoff/16-brief-success-profile.md) | `node --test tests/brief-policy.test.cjs tests/brief-fixtures.test.cjs tests/brief-policy-view.test.cjs tests/brief-policy-editor.test.cjs` |

Keep `tests/fixtures/` (the pinned baseline) and the dated audits in `tests/evidence/` as historical evidence.

## Invariants (never break)

1. **It's a simulation.** Nothing may silently fall back to sample data, fake an acknowledgement, or show a success the browser generated itself. A future real-data mode must say when it's stale, disconnected, or unavailable.
2. **Decisions D01–D12 belong to their owners** ([register](docs/handoff/11-open-decisions.md)). You may record a proposal or evidence. Never mark a decision accepted. Keep *proposed*, *accepted by owner*, *implemented*, and *verified* separate.
3. **No live daemon transport.** D03 is unresolved: the daemon's loopback TCP listener is unauthenticated and sends no CORS headers, so a static page can't safely reach it.
4. **No outward actions without explicit authorization.** That means no deploys or Site publishes, no edits to other OpenCoven repos, and no messages outside GitHub. Linked issues are how you reach other repos.
5. **Report evidence exactly:** command, exit code, and counts. List skipped checks as skipped. Don't loosen a test or gate just to get to green.
6. **Vocabulary:** *Projects contain Castles.* The map's enclosure is a **Project**. A **Castle** is a bounded, hosted place where a Project's work runs and its results come back, with exactly one execution owner (Val's definition, 2026-11-19, recorded in [D01](docs/handoff/11-open-decisions.md)). `coven-host` provides a Castle's folder surface and `coven-castles` checks whether a sandbox is fit to back one. A Project has zero or more Castles. A Castle is never the Project and keeps its own ID, so don't reintroduce "Castle" for the enclosure, and don't treat a Castle's folder path or `castle.json` as a Project identity. Project IDs: in the long term the Coven daemon issues them; for the pilot, Cave's registry does, as `{ source: "cave", ref }` (Val, 2026-11-22, [D01](docs/handoff/11-open-decisions.md)). For the daemon Project design, checkouts start as separate Projects and owners can explicitly enroll a second checkout into an existing Project. Cross-Project missions are still open. [Val’s checkout-enrollment decision](https://github.com/OpenCoven/coven/issues/1833#issuecomment-7237709564)

7. **Compass is strictly 2D.** The map, Seal lab, icons, previews and responsive views share an upright drawing plane. Use position, size, outlines, fill, arcs and labels to encode meaning. Pan and zoom are the only camera movements. Adding perspective, orbit, tilt, extrusion, depth shading or a 3D renderer requires Val’s explicit override of this restriction in the issue or PR before implementation. Cite that decision when changing this invariant and its source check. There is no runtime override.

8. **Use the shared disclosure control for every expandable section.** Use a labeled `<details>/<summary>` row or a `button.disclosure-control` with an accurate `aria-expanded` and an `aria-controls` reference to the panel when it has a stable ID. Keep the label visible at every width, make the whole row operable and preserve visible keyboard focus. Use `.disclosure-preview` for a useful collapsed summary, such as “Exact values · 2 missions.” [The shared stylesheet](dist/disclosure.css) suppresses browser-default markers and shows a consistent plus or minus. Icon-only disclosure controls and native triangles are prohibited.

9. **A backdrop click dismisses a modal.** Use the same cancel and focus-return behavior as Escape. A press that starts inside the modal and ends outside must leave it open. [Modal dismissal](dist/modal-dismiss.js) applies to native modal dialogs.

## Generated files: never hand-edit

| File | Generated by | Source of truth |
| --- | --- | --- |
| Same-name classic scripts under `dist/` for the TypeScript modules in `src/` | `(cd src && corepack pnpm run build)` | Edit the TypeScript module and run `(cd src && corepack pnpm run check)`. |
| `tests/evidence/current.json` | `scripts/verify-all.mjs` | the site, test and crown runs |
| `dist/ui/` | `(cd ui && corepack pnpm run build)` | Edit `ui/src` (shadcn/ui components, the tokens in `ui/src/styles/tokens.css`, the theme in `ui/src/styles/theme.css`, islands in `ui/src/islands/`) and run `(cd ui && corepack pnpm run check)`. |

**Counts live in one place.** Current numbers belong only in `current.json`. Dated historical numbers belong only in [chapter 01](docs/handoff/01-current-state-and-evidence.md) and [MOBILE_READINESS.md](MOBILE_READINESS.md). `check-source` fails if a count of tests, audits, crown combinations, or package files appears anywhere else, so link to those files instead.

## File map

| Path | What it is |
| --- | --- |
| `dist/index.html` | Sample traces, `seek`/`emit` (selection, camera, effects), scene build/sync/projection, seal renderer, replay loop. The main application entry point. |
| `src/simulation-model.ts` | The simulation model: a pure fold over a trace (`newWorld`, `apply`, `advance`, `append`, `summarize`). No DOM or timers; the page injects its constants. |
| `ui/` → `dist/ui/` | shadcn/ui interface: React, Tailwind v4 and Vite. `ui/src/components/ui/` holds the shadcn components (add more with `corepack pnpm dlx shadcn@4.24.1 add <name>` from `ui/`), `ui/src/styles/tokens.css` and `theme.css` the tokens and Tailwind theme, `ui/src/islands/` the islands mounted in `dist/index.html`, and `ui/kit.html` the UI kit preview served at `/ui/kit.html`. Islands replace the vanilla chrome below one surface at a time. See [UI stack](#ui-stack-shadcnui-dependencies-allowed). |
| `dist/atlas-ui.js`, `dist/atlas.css` | Header, project search and sample presets, mission browser, drawer, familiar chips. Each moves to a shadcn island as it migrates. |
| `src/atlas-layout.ts` | Pure geometry: paired project placement, corridors, gates, bounded mission packing |
| `src/team-templates.ts`, `src/atlas-presentation.ts` | Mission team templates and map annotation placement, respectively. |
| `src/atlas-viewport.ts` | Measured safe-area fit |
| `src/atlas-crown.ts` | Canonical flat Psyche crown and aperture. Build its classic script for the browser. |
| `src/mission-navigation.ts` | Route codec (`#/project/<name>[/mission/<id>…]`), replay selection reconciliation. The compiler emits the classic script in `dist/`. |
| `dist/projection-source.js`, `dist/fixtures/` | **The projection seam.** `?source=simulation` (the default) for sample events, `?source=fixture&scenario=…` for synthetic records, or `?source=observation` for an imported historical file. Every source implements `read() → Projection`. Add a live adapter here, never inside the simulation. |
| `dist/brief-policy.js` | **Proposal model for #35.** A pure evaluation of a Brief's success policy (required conditions, rubric, cumulative limits) against evidence-bound evaluations. It returns the next permitted action and never "accepted". |
| `dist/brief-policy-editor.js` | The success criteria editor in New mission and Edit brief. It edits `brief.success` only; Save stays with the page and is blocked while the criteria don't validate. |
| `dist/brief-policy-view.js`, `dist/brief-policy.css` | The success policy panel, shared by the inspector and the synthetic fixture view. It keeps proposal, execution, quality qualification and accepted completion apart. |
| `dist/mobile-ui.js`, `dist/mobile-interactions.js` | Adaptive dock, portals, focus, gestures, visual viewport |
| `dist/map-focus.js` | Roving tabindex for map items: the map is one Tab stop, and arrow keys, Home and End move between Projects, gates, familiars, missions and agents |
| `dist/seal-lab.js`, `dist/semantic-map.css` | Isolated seal explorer; scope-specific scene visibility |
| `tests/*.test.cjs` | Node tests using DOM facades; `tests/fixtures/` pins the v2 reference source |
| `tests/evidence/` | `current.json` (generated) and historical JSON audits |
| `scripts/` | `verify-all.mjs`, `check-source.mjs`, `test-atlas-crown.mjs`, `scan-secrets.py`, and `browser-qa-matrix.mjs` (every browser script in one command) |
| `docs/handoff/` | Architecture, plan, acceptance, security, decisions: the editable doc source |
| `docs/discovery/` | Dated discovery records, including the original pinned packet and the reviewed summary. Preserve the original evidence. |
| `examples/` | Inert conceptual JSON, not wire schemas |

For a function-level map of `dist/index.html`, see [chapter 01 §4](docs/handoff/01-current-state-and-evidence.md#4-source-map-for-an-implementer).

## Evidence and status vocabulary

- **Evidence level:** `static` | `unit` | `browser` | `daemon` | `packaged CLI` | `remote Host`. verify-all establishes `static` and `unit` only. Browser evidence comes from `scripts/browser-qa-matrix.mjs`, which runs `scripts/browser-qa.mjs` and every other browser script in headless Chromium and WebKit outside verify-all. The [mission discovery report](tests/evidence/browser-qa-2026-11-20-mission-discovery.json) records the tested Git revision, keyboard journeys, compact-label control and fixture checks. Physical keyboards, screen readers, real touch and Safari remain separate qualification work under #39.
- **Check the 2D restriction in a browser.** Run `node scripts/browser-qa-matrix.mjs --playwright <install> --url http://127.0.0.1:18433/ --out <dir> --only plan-qa` against the local preview. This exercises legacy preferences, input, camera controls and the Seal lab.
- **Reproduce mission discovery.** Follow the [clean-checkout steps](START_HERE.md#verify-a-clean-checkout) and run the matrix with `--only browser-qa`. Each engine records Tab counts, focused controls, inspector return, and permalink reload, then exercises projection fixtures and replay. The [browser script header](scripts/browser-qa.mjs) shows the direct `--keyboard-only` invocation for a quicker editing loop. The performance benchmark has its own pinned browser setup.
- **Verify a served revision.** From the checkout, run `node scripts/verify-served.mjs https://coven-compass.vercel.app/ <deployed-sha>` to compare the public root and every tracked file under `dist/` with Git. Then use that URL and SHA in the browser command above and omit `--keyboard-only` for the full journey.
- **Measure map performance.** Use the [browser workload and rerun instructions](docs/map-performance.md) for first-load timings, verified interaction traces and repeated navigation at a pinned revision.
- **Packet status:** `implemented` | `verified` | `proposed` | `blocked` | `unknown`.
- **Completion record:** every PR or handoff ends with the exact record in [document 10](docs/handoff/10-agent-task-prompts.md#required-completion-record).

## Where to read next

- [START_HERE.md](START_HERE.md): contributor quick start
- [docs/handoff/05-implementation-plan.md](docs/handoff/05-implementation-plan.md): phases W01–W14
- [docs/handoff/09-security-and-authority.md](docs/handoff/09-security-and-authority.md): authority boundaries
- [docs/handoff/15-scalable-atlas-layout.md](docs/handoff/15-scalable-atlas-layout.md): layout, crown, and presentation contract

Run `scripts/project-preview-qa.mjs` through the browser QA runner: serve `dist/` and run `node scripts/browser-qa-matrix.mjs --playwright <install> --url http://127.0.0.1:8000/ --out <dir> --only project-preview` to exercise Coven previews and task inspection on desktop and portrait layouts. The test imports its own recording with unstaffed tasks. It follows a Project from the overview through its task inspector, filtered mission search and focus return, then opens an invalid permalink.

## Secret checks

Install the clone-local hooks with `python3 scripts/install-secret-hooks.py` before working on branches. See [SECURITY.md](SECURITY.md) for the staged-index, full-history, production build and regression commands. Review a suspected exposure privately and report only the rule and object identifier.

Edit the simulation model, layout, crown, viewport and annotation-placement modules under `src/`. Their matching scripts under `dist/` are generated. Run `(cd src && corepack pnpm install --frozen-lockfile)`, `(cd src && corepack pnpm run build)` and `(cd src && corepack pnpm run check)` when changing typed modules, then run the usual site verification.
