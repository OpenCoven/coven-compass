# Getting started with Compass

See the [README](README.md) to run the map locally and [AGENTS.md](AGENTS.md) for the contributor workflow.

## Next contributor task

**Qualify a Project navigation change.** From a clean checkout, serve the candidate and run the browser-matrix command below with `--only atlas-discovery-qa,project-request-review-qa,decision-history-qa`. In Projects, open a mission search result and return to the same query and focused row. On the overview, tab into the map, use the arrow keys to focus a Project with a pending request, and press R. Check that the queue opens for that Project and closing it restores focus to the same tile. After holding a simulated request, open **View decision**. Check the Project, request ID and decision in the recorded event, then return to the same queue position. Run the unfiltered command for full browser evidence.

**Mission navigation.** Edit `src/mission-navigation.ts`, rebuild with `npm --prefix src run build`, and run `node --test tests/navigation.test.cjs tests/navigation-notice.test.cjs tests/mission-interactions.test.cjs`. The [Chromium](tests/evidence/mission-navigation-2026-11-28-chromium.json) and [WebKit](tests/evidence/mission-navigation-2026-11-28-webkit.json) runs record the route and focused element during keyboard discovery, close, reload and history traversal. Next, a contributor with physical hardware can take an outstanding device and input combination from [#39](https://github.com/OpenCoven/coven-compass/issues/39) after checking current claims there.

**Overview performance.** The visual hierarchy in [PR #123](https://github.com/OpenCoven/coven-compass/pull/123) landed after all six reference-Mac measurements met the 100 ms warmed-median budget. Use the [matrix reproduction instructions](docs/map-performance.md#reproduction) when changing the overview return path. Record the served revision, matrix result and budget checker exit code together. [Reference-Mac qualification](https://github.com/OpenCoven/coven-compass/pull/123#issuecomment-7257526741)

**Qualify one read-only Project (#36).** From a clean Compass checkout with Git, Bash, Node 24.18+ (24.x), npm, Corepack and network access to GitHub and npm, run `bash scripts/qualify-project-read.sh`. It fetches the pinned SDK, builds and packs its private Cave client and core, installs those tarballs in a temporary consumer, and exercises the Compass checkout against synthetic Cave pages. It prints the fixture producer, SDK and Compass revisions, then each passing case or the first failure. Package setup uses the network. The Project reads use only the fixture transport, require no credentials, and leave the checkout untouched.

The [archived producer exercise](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7151283426) supplied the two response envelopes. Only their example root paths have been replaced. The packed client followed the captured continuation and the Compass fixture view distinguished complete, empty, partial, stale and unavailable results. The refusal controls cleared rows after a synthetic denial or revocation, and a fresh read restarted at page one. The [Cave operation](https://github.com/OpenCoven/coven-cave/blob/0648070e505ef3e778efaf751a5c56b715b87202/src/app/api/client/v1/projects/route.ts) checks the instance credential and lists the operator’s registry. [Val approved a dedicated single-Project registry](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7274334607) for this pilot. The [live pilot receipt](tests/evidence/project-observation-2026-11-30.json) records the isolated producer, installed SDK code digests, empty and exact Project reads, wrong scope, revocation, rejected cursor and reconnect outcomes. The supported release pair remains with the SDK and Cave owners. Val authorized a separate disposable three-Project control. Its [pagination receipt](tests/evidence/project-pagination-2026-11-30.json) records the real continuation, revocation between pages, and recovery from the first page under a new pairing.

**View a recorded Project read.** Serve Compass and open `?source=observation`. Choose a capture from the dedicated registry. The view shows the exact Cave reference, capture time, completeness and producer and SDK revisions. Every imported file is historical and its provenance is operator-supplied. The browser holds no credential. Mission, attempt, and Castle data are unavailable from this read.

**Repeat the live pilot.** Build clean disposable checkouts of Cave `0648070e505ef3e778efaf751a5c56b715b87202` and SDK `6e816c59d3a288b04362ae40cac7f98279768f7e`. In Cave run the checkout's pinned pnpm with `install --frozen-lockfile` and `build`. For the SDK and the disposable consumer, use the locked install, filtered build, tarball pack and consumer install commands in [the fixture runner](scripts/qualify-project-read.sh), retaining the directories for this run. From Compass run `node scripts/project-observation/qualify.mjs <cave-build> <sdk-build> <packed-consumer> <new-evidence-dir>`. The harness starts a dedicated local Cave, pairs disposable clients, registers and reads a temporary Project, revokes access, exercises restart and cleans up. For the separate pagination control, append `--pagination-control` and select a new evidence directory. Open `one.json` from the single-Project run, then `revoked.json` and `fresh-after-gap.json` from the evidence directory to follow the same Project through the view. Keep individual captures private when their opaque Project reference is sensitive.

The [independent pilot review](tests/evidence/project-observation-review-2026-11-30.json) exercised a dedicated Cave instance and Nova’s observation candidate. From the candidate checkout with its dependencies built, run `node scripts/project-observation/qualify.mjs <built-cave> <built-sdk> <packed-consumer> <new-evidence-dir>`. The packed consumer directory contains the locally installed Cave client and SDK core tarballs. Open `?source=observation` in the served candidate and import `one.json`, then `revoked.json`, then `repaired.json` from the new evidence directory. The first capture shows the exact Cave reference and capture time. The second clears the reference and displays the denial. The third shows the same reference after a new pairing. A historical capture stays visible until another file is loaded. [Review and remaining gates](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7277237555)

For the remaining Brief policy, Castle association and device work, consult the [implementation plan’s issue and owner table](docs/handoff/05-implementation-plan.md#current-work-and-acceptance). It links the current evidence and the next step for each owner. The [contributor instructions](AGENTS.md#one-command) list the full pre-commit checks, and the [security policy](SECURITY.md#public-repository-protections) identifies the required merge check.

## Workspace colors

The default familiar colors live in `FAM_DEF` in `dist/index.html`. The map and key use the same familiar identity, including saved colors. Workspace surface and selection styles live in `dist/atlas.css`, and the Seal lab uses `dist/seal-lab.css`. Run `node --test tests/familiar-map.test.cjs` when changing these colors.

## Where to make a change

The [editable source and focused check table](AGENTS.md#where-to-make-a-change) covers navigation, mobile, the simulation, projection sources and the map. Generated browser scripts are listed alongside their source modules.

## Verify a clean checkout

Use Node 24 and Python 3.10+. From an isolated checkout of the revision under review, install the local secret hooks and pinned compiler, then run the check that leaves the checkout clean.

```sh
python3 scripts/install-secret-hooks.py
npm --prefix src ci
node scripts/verify-all.mjs --check
```

Serve `dist/` with `python3 -m http.server 18433 --bind 127.0.0.1 --directory dist`. If that port is busy, choose a free port and use it in both the server and runner commands. From the checkout, run `node scripts/verify-served.mjs http://127.0.0.1:18433/ <commit>` before capturing browser evidence. Install the browser tools outside the repository using the [browser QA runner setup](scripts/browser-qa-matrix.mjs), then run `node scripts/browser-qa-matrix.mjs --playwright <install> --url http://127.0.0.1:18433/ --out <dir>`. It checks the served revision itself and records the browser versions, each job's command, exit code and counts in one evidence file.

## Migrating a module to TypeScript

The simulation model, atlas layout, crown rendering, annotation placement and viewport geometry are authored in `src/simulation-model.ts`, `src/atlas-layout.ts`, `src/atlas-crown.ts`, `src/atlas-presentation.ts` and `src/atlas-viewport.ts`. The browser and Node tests consume their generated classic scripts in `dist/`. From the repository root, install the pinned development compiler once and run the following after editing a typed module.

```sh
npm --prefix src ci
npm --prefix src run build
node scripts/verify-all.mjs --check
```

Migrate one module with its callers. The navigation codec in `src/mission-navigation.ts` follows this pattern. Its route and replay behavior is covered by `tests/navigation.test.cjs`. Place a `// @generated from src/<module>.ts` comment immediately before the first emitted statement so verification can detect orphaned scripts. Type the inputs, outputs and existing browser globals, preserve CommonJS exports used in tests, and commit the generated script beside the source change. For the inline application, extract one responsibility at a time behind a typed API and verify its browser interaction before moving the next one. Serving a checkout requires only the files in `dist/`.
