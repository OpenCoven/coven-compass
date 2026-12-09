# Getting started with Compass

See the [README](README.md) to run the map locally and [AGENTS.md](AGENTS.md) for the contributor workflow.

## Next contributor task

Choose an [open issue](https://github.com/OpenCoven/coven-compass/issues) and check its latest claim before taking a lane. The [implementation plan](docs/handoff/05-implementation-plan.md#current-work-and-acceptance) identifies the owners for open decisions. To explore the map, use the [Python preview](README.md#run-compass-locally). For code changes, first [install the contributor tools](#verify-a-clean-checkout).

| If you want to… | Start here | What to verify |
| --- | --- | --- |
| Change a mission route | Edit `src/mission-navigation.ts` and run `(cd src && corepack pnpm run build)` to regenerate `dist/mission-navigation.js`. | Run `(cd src && corepack pnpm run check)` and `node --test tests/navigation.test.cjs tests/navigation-notice.test.cjs tests/mission-interactions.test.cjs`. Exercise route reload and focus return in the browser. |
| Change Project search or review navigation | Find the directory bindings in `dist/atlas-ui.js` and `dist/index.html`. | Use the browser matrix below with `--only atlas-discovery-qa,project-request-review-qa,decision-history-qa`. Check that closing a result or decision restores the original row and focus. |
| Measure overview performance | Follow the [workload and reference-machine instructions](docs/map-performance.md#reproduction). | Report the served revision, matrix result and budget checker exit code. |
| Qualify a read-only Project | Follow the [operator procedure and recorded evidence](docs/project-read-qualification.md). | Distinguish synthetic fixture checks, a disposable paired Cave read, and viewing a historical file in the browser. |
| Read a local Coven daemon in the desktop app | Follow the [operator guide](docs/coven-read-qualification.md). [Chapter 17](docs/handoff/17-coven-read-adapter.md) is the contract. | Distinguish the browser journey through a test bridge, the packaged app on a disposable Coven home, and the owner opening the app on their own daemon. Only the last reads real data, and it is done by hand. |
| Qualify physical input | Check the open combinations and claims in [issue #39](https://github.com/OpenCoven/coven-compass/issues/39). | Record the actual device, input and tested revision. |

For other changes, use the [source and focused checks](AGENTS.md#where-to-make-a-change). Before handoff, run the [pre-commit verification](AGENTS.md#one-command) and include the [required completion record](docs/handoff/10-agent-task-prompts.md#required-completion-record).

## Workspace colors

The default familiar colors live in `FAM_DEF` in `dist/index.html`. The map and key use the same familiar identity, including saved colors. Workspace surface and selection styles live in `dist/atlas.css`, and the Seal lab uses `dist/seal-lab.css`. Run `node --test tests/familiar-map.test.cjs` when changing these colors.

## Work on the Seal lab

[The lab](dist/seal-lab.js) uses `buildSeal`, `drawSeal`, `buildFamiliarRings` and `drawFamiliarRings` from [the map](dist/index.html). It highlights these same SVG marks. A dashed guide locates a mark that the current sample would leave blank, such as a coral arc below the warning threshold.

Each tab holds its own sample adjustments. Choosing a scenario loads that example, and **Reset example** restores its starting values. Use the shared warning threshold and ring states when editing the sample explanations. The sample never writes to the map or the active recording.

Serve the candidate on port 8000 as described below. The focused checks cover keyboard and touch, labeled marks, live transitions, reset, tab switching and focus return across desktop, portrait and short landscape layouts.

```sh
node scripts/browser-qa-matrix.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:8000/ --out /tmp/compass-lab-results --only seal-legend-qa
```

## Verify a clean checkout

Use Node 24 and Python 3.10+. From an isolated checkout of the revision under review, install the local secret hooks and pinned compiler, then run the check that leaves the checkout clean.

```sh
python3 scripts/install-secret-hooks.py
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

Run `pnpm dev` from the root to serve `dist/` on port 8000, or use the [local preview command](README.md#run-compass-locally). If a preview is already running, confirm which checkout it serves. From the candidate checkout, run `node scripts/verify-served.mjs http://127.0.0.1:8000/ HEAD` before capturing browser evidence. Follow the [external browser setup](scripts/browser-qa-matrix.mjs), then run `node scripts/browser-qa-matrix.mjs --playwright <install> --url http://127.0.0.1:8000/ --out <dir>`. The matrix writes the served revision, browser versions, commands and results to its evidence file. Close temporary preview servers after verification.

## Verify the README walkthrough

Install the pinned Chromium and WebKit builds using the [external Playwright setup](scripts/browser-qa-matrix.mjs). From the checkout root, start `python3 -m http.server 18575 --bind 127.0.0.1 --directory dist` in another terminal. Run the walkthrough from the checkout root.

```sh
node scripts/readme-walkthrough.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:18575/
```

The runner checks the served files against HEAD, exercises desktop and narrow viewport emulation in both engines, and prints the temporary screenshot directory. Inspect the Chromium overview, mission inspector and narrow search result against the [README walkthrough](README.md#find-your-first-mission). Add `--refresh` to the command to replace the three README images after both engines pass. Use `--revision <sha>` to check a specific application revision.

## Work on the shadcn/ui interface

The interface is moving to shadcn/ui (see [AGENTS.md](AGENTS.md#ui-stack-shadcnui-dependencies-allowed)). Its source is in `ui/`, and its build is committed under `dist/ui/`. From the repository root:

```sh
(cd ui && corepack pnpm install --frozen-lockfile)
(cd ui && corepack pnpm run dev)        # live reload at the printed URL; open /kit.html
(cd ui && corepack pnpm run build)      # regenerate dist/ui/ before committing
node scripts/verify-all.mjs
```

Preview the built kit with the usual `dist/` server at `/ui/kit.html`. Add components with `corepack pnpm dlx shadcn@4.24.1 add <name>` from `ui/`. That CLI version writes `import { cn } from "cn"` and adds an unrelated `cn` package, so point the import back to `@/lib/utils` and drop the package before you commit.

## Migrating a module to TypeScript

The simulation model, atlas layout, crown rendering, annotation placement and viewport geometry are authored in `src/simulation-model.ts`, `src/atlas-layout.ts`, `src/atlas-crown.ts`, `src/atlas-presentation.ts` and `src/atlas-viewport.ts`. The browser and Node tests consume their generated classic scripts in `dist/`. From the repository root, install the pinned development compiler once and run the following after editing a typed module.

```sh
(cd src && corepack pnpm install --frozen-lockfile)
(cd src && corepack pnpm run build)
node scripts/verify-all.mjs --check
```

Migrate one module with its callers. The navigation codec in `src/mission-navigation.ts` follows this pattern. Its route and replay behavior is covered by `tests/navigation.test.cjs`. Place a `// @generated from src/<module>.ts` comment immediately before the first emitted statement so verification can detect orphaned scripts. Type the inputs, outputs and existing browser globals, preserve CommonJS exports used in tests, and commit the generated script beside the source change. For the inline application, extract one responsibility at a time behind a typed API and verify its browser interaction before moving the next one. Serving a checkout requires only the files in `dist/`.

## Verify New Mission and the inspector

Use the [clean-checkout browser setup](#verify-a-clean-checkout). Run the browser matrix with `--only mission-journey-qa,team-templates-qa,project-preview-qa,browser-qa,atlas-discovery-qa,project-capture-qa`. The jobs cover mission creation, templates, inspector geometry, visible heading focus, search and historical capture return. Omit the filter for the complete matrix.

For the joined workflow, [create a local mission](README.md#create-a-local-mission-and-inspect-its-rule), change a deliverable format, and compare the displayed completion rule with **Brief → Policy details → Policy wording**. On desktop, resize the rail with the keyboard and check replay beside it. In portrait, rotate with Brief open and check the selected mission, tab and return focus. Record physical input and Safari observations separately in [#39](https://github.com/OpenCoven/coven-compass/issues/39).

## Verify Project capture and return

With the [external Playwright installation](scripts/browser-qa-matrix.mjs) and the local preview on port 8000, run the following from a clean checkout. The capture jobs read the checked-in redacted example, open a mission from Projects search, replace a capture, and return to the original result and its keyboard focus.

```sh
node scripts/browser-qa-matrix.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:8000/ --out /tmp/compass-capture-results --only project-capture-qa
```

Add `--engine webkit` or `--engine chromium` to select one engine. For the full matrix, omit both filters. Each capture job in `browser-qa-evidence.json` identifies its engine, viewport dimensions, exit code and log. To reproduce a failure, pass its exact `id` to `--only` and choose a fresh output directory. Use the [operator command](docs/project-read-qualification.md) to qualify private pilot captures against a loopback preview.

For example, to repeat the portrait WebKit job on the same served revision, use a fresh output directory and its exact job ID.

```bash
node scripts/browser-qa-matrix.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:8000/ --out /tmp/compass-capture-portrait-rerun --only project-capture-qa-webkit-390x844
```

## Work on reader views

Use **View** beside **Coven / Project** to switch between Map, Table, Timeline and Compare. In Table, select **Needs attention** and use the request action beside a mission to open its Inbox. On a phone, **Filters** narrows the list and **Mission details** reveals secondary facts. In Timeline, select **Decisions** to find requests, resolutions and stops. Open an event to inspect its evidence or use **Go to playhead** to return to the current replay position. In Compare, select a resource and switch between **Chart** and **Table** to see its distribution and exact values.

Define a displayed field once in `fields` in [reader-model.js](dist/reader-model.js). Give it a label, unit, typed sort value and readable text for missing data. The table columns, accessible sort controls, narrow row details and text search consume these definitions. For example, a field for council membership can read the row’s existing `council` value and display “No council seated” when it is empty. Resource measurements use `resourceFields` in the same module. A missing usage observation stays unknown; a missing cap stays unset. Preserve zero as an observed value.

The adapter in [index.html](dist/index.html) reads the same folded Project worlds, open requests and mission states as the inspector. Identify a mission by Project key and mission ID. [Reader navigation](dist/reader-navigation.js) stores the workspace display in the URL query; the fragment’s `view` still selects an inspector tab. A replay uses Project, event ordinal and time offset so two events with the same timestamp stay distinct. Reopening an imported moment requires the original recording and verifies its digest. [Reader views](dist/reader-views.js) renders the shared rows, and [familiar relationships](dist/familiar-relationships.js) maps seats, task leads and assigned agents to their missions.

Serve the clean candidate on port 8000 and run this journey with the [external Playwright install](scripts/browser-qa-matrix.mjs). The output includes screenshots, three-run reader interaction timings at each sample size and both engines’ results. For the existing Map workload, follow the [performance guide](docs/map-performance.md).

```bash
node --test tests/reader-model.test.cjs tests/reader-navigation.test.cjs tests/familiar-relationships.test.cjs
node scripts/browser-qa-matrix.mjs --playwright /tmp/compass-qa --url http://127.0.0.1:8000/ --out /tmp/compass-reader-results --only reader-views-qa
```

### Project health and evidence

The map and Psyche Project tab both open the same Project evidence drawer. The Project totals are exact for the local simulation and for a complete recording starting at Project founding. For a partial recording the drawer distinguishes the marks it can show from the total it cannot establish. A working or idle agent has no implied health status. Every current agent must have an explicit healthy report before the summary can say “All agents healthy.” Blockers use the recorded approval request and approver independently of health.

Extend the [Project evidence model](dist/project-evidence.js) when changing the meaning of a summary field. Run `node --test tests/project-evidence.test.cjs` and use `--only project-health-qa,priority-approval-qa` in the browser matrix to check the Project summary, evidence drawer and priority dialog at their normal entry points.

### Approval dialogs and recording recovery

The lock opens the oldest pending request in scope and keeps that request selected while the dialog is open. User, device and approver come from the opening event. A missing identity reads “Not recorded.” Hold and Allow once decide that request in the simulation. Other response sends a contextual reply while leaving the decision pending. Open inbox shows the full queue.

Use the [shared modal styles](dist/modal-surfaces.css) for dialog surfaces and disclosures. Put the subject in the heading, show the evidence for the immediate action first, and give each optional section a visible button label and a short preview of its contents. Opening or closing a disclosure preserves the draft and keyboard focus. Use the [priority approval journey](scripts/priority-approval-qa.mjs) to check keyboard dismissal, attribution and return focus across screen sizes.

A reader link that depends on multiple imported recordings asks for each original file and checks its digest before restoring the workspace. Canceling recovery returns to the available view.
## Open a retained mission on localhost

With the experimental Coven and Psyche pair running against the retained owner store, point the Compass reader at that owner's daemon socket and pass the retained mission ID and expected owner principal.

```sh
python3 scripts/serve-mission-attempt.py --socket /absolute/path/to/coven.sock \
  --mission mission-ID --principal principal-ID
```

Open the private URL printed by the reader. The mission details show the current producer state and a link for each retained attempt. The attempt page checks the receipt afresh and reports missing acknowledgment as unresolved. Choose **Back to mission** to recheck the owner-local mission and return keyboard focus to the same attempt. Stop the reader to close the browser entry point. Restart it and use the new private URL to reopen the same mission.

Open `?source=fixture&scenario=brief-retention-shortfall` and choose **Inspect evidence** to compare required and configured retention. The example uses a synthetic receipt. In the owner-local Brief the same disclosure reads the selected attempt again each time it opens. A verified report establishes the measured difference. Quality, retry and acceptance each require their own records.
