# Getting started with Compass

See the [README](README.md) to run the map locally and [AGENTS.md](AGENTS.md) for the contributor workflow.

## Next contributor task

**Qualify a Project navigation change.** From a clean checkout, serve the candidate and run the browser-matrix command below with `--only atlas-discovery-qa,project-request-review-qa`. In Projects, open a mission search result and return to the same query and focused row. On the overview, tab into the map, use the arrow keys to focus a Project with a pending request, and press R. Check that the queue opens for that Project and closing it restores focus to the same tile. Run the unfiltered command for full browser evidence.

**Mission navigation.** Edit `src/mission-navigation.ts`, rebuild with `npm --prefix src run build`, and run `node --test tests/navigation.test.cjs tests/navigation-notice.test.cjs tests/mission-interactions.test.cjs`. The [Chromium](tests/evidence/mission-navigation-2026-11-28-chromium.json) and [WebKit](tests/evidence/mission-navigation-2026-11-28-webkit.json) runs record the route and focused element during keyboard discovery, close, reload and history traversal. Next, a contributor with physical hardware can take an outstanding device and input combination from [#39](https://github.com/OpenCoven/coven-compass/issues/39) after checking current claims there.

**Overview performance.** The visual hierarchy in [PR #123](https://github.com/OpenCoven/coven-compass/pull/123) landed after all six reference-Mac measurements met the 100 ms warmed-median budget. Use the [matrix reproduction instructions](docs/map-performance.md#reproduction) when changing the overview return path. Record the served revision, matrix result and budget checker exit code together. [Reference-Mac qualification](https://github.com/OpenCoven/coven-compass/pull/123#issuecomment-7257526741)

**Highest-priority owner decision · Read one real Project.** The Cave and Coven owners must confirm whether a dedicated single-Project registry satisfies the pilot’s read scope or identify the supported Project-scoped operation. The packed SDK exercise and exact question are on [#36](https://github.com/OpenCoven/coven-compass/issues/36#issuecomment-7151283426). Compass can already demonstrate empty, partial and unavailable observations via `?source=fixture&scenario=empty`, `partial`, or `disconnected`. Serve the checkout and run the [external browser runner](scripts/browser-qa.mjs) with `--projection-only`, then repeat with `--webkit` and separate output paths.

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
