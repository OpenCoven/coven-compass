# Coven Compass

Coven Compass is a local, interactive map of Projects, missions, and the familiars working on them. Explore a sample workspace, inspect a mission brief, or replay a recording. The default map simulates this activity entirely in your browser.

![The Coven overview groups sample missions inside named Project enclosures. The Projects control opens the directory.](docs/images/project-overview.png)

## Run Compass locally

With Git and Python 3.10 or later, run these commands. The browser loads the files in `dist/` directly.

```sh
git clone https://github.com/OpenCoven/coven-compass.git
cd coven-compass
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local map](http://127.0.0.1:8000/). If the port is occupied, choose a free port in both the command and the URL. Stop your server with Ctrl+C.

## Find your first mission

1. Choose **Projects**. In **Search projects or missions**, type **Rebuild UI specimens**. The result identifies **ui** as its Project. The same search works on a narrow screen.

![Narrow viewport emulation showing the matching mission and its Project in the Projects drawer.](docs/images/mission-search-narrow.png)

2. Choose **Rebuild UI specimens**. Its inspector opens with the mission brief. Under **Mission goals**, look for the TypeScript deliverable and its progress.

![The Rebuild UI specimens inspector shows Mission goals, deliverables and resource limits.](docs/images/mission-inspector.png)

3. Choose **← Results** (screen reader label **Back to search results**) to return to the matching mission with your query intact. Close the Projects drawer, or press Esc, to see the map again.

### Review a pending request

1. Open **Projects**, replace the search with **Review readiness**, and choose the mission in **psyche-build**. With a keyboard, open Projects with Enter, type the name, press ↓ to focus the result, then press Enter.
2. In the brief, choose **Review requests**. Filter by **Cody** and open **Write outside its locations**. The Mission inbox identifies the local simulation, requester, and requested path (`/native/ios/Config`).
3. Choose **Inspect opening event** to see the simulated event that created the request. **Back to Inbox** restores the filtered list. Close the inbox to return to the same mission, then choose **← Results** to return to your Project search.

To reproduce this walkthrough in Chromium and WebKit, follow the [clean-checkout browser setup](START_HERE.md#verify-a-clean-checkout) and add `--only mission-request-qa` to the matrix command.

### Create a local mission and inspect its rule

Open **Missions → New mission**, name the mission, and choose **Customize**. In **Template**, choose **Create documentation**. Open **Deliverables** and select **HTML**. The mission preview lists the selected formats and resource limits. Expand **Completion rule** to read what the mission requires before choosing **Create mission**.

In the new mission’s **Brief**, expand **Policy details**. Compare **Policy wording** with the rule you saw before creation. An optional rubric lists each score alongside its example. **Close details** returns focus to **Open details** on the mission card. [Compare team templates](docs/mission-team-templates.md)

## Open a Project capture

From the map, choose **Projects → Open Project capture**. Choose the [redacted example](examples/project-capture.json) from your checkout. Look for **example-project**, **Recorded at**, and **Complete registry read**. The Cave and SDK revisions describe the producer reported by the file. Mission, attempt and Castle details are unavailable from this historical read.

Choose **Return to map** or use browser Back to resume your selection. On a small screen, **Show card** brings the map controls back while keeping the mission selected. If you opened the mission from a Projects search, reopen its details and choose **Back to search results** to return to the same query and focused mission. A Project capture is one JSON object. For a mission replay in JSON Lines format, use **Trace → Import**. [Operator guide](docs/project-read-qualification.md)

## Contribute a change

Start with the [contributor guide](START_HERE.md) to choose an issue and find its editable source and focused checks. Install the [clone-local secret hooks](SECURITY.md#before-contributing) before editing. Work on a topic branch, run `node scripts/verify-all.mjs` before committing, and include any regenerated `tests/evidence/current.json` with your changes. Run `node scripts/verify-all.mjs --check` to confirm the evidence matches the checkout. If you have read-only access, push the branch to your fork and open a pull request against `OpenCoven/coven-compass` on `main`. See the [focused checks by file](AGENTS.md#where-to-make-a-change) and the [checks required for merge](SECURITY.md#public-repository-protections).

To report a security issue, use [private vulnerability reporting](SECURITY.md#report-a-vulnerability). Compass is distributed under the [Apache License, Version 2.0](LICENSE) with [copyright and brand notices](NOTICE).

## Open Compass as a macOS app

Install the Xcode command-line tools, Rust and the Tauri v2 CLI (`cargo install tauri-cli --version '^2' --locked`). Run these commands from the repository root to scan the local site and build the app with its embedded assets.

```sh
python3 scripts/scan-secrets.py site dist
cargo tauri build --bundles app -- --locked
open "src-tauri/target/release/bundle/macos/Coven Compass.app"
```

The desktop window opens the same local simulation as the web preview. Open a Project, then choose **Project tools (•••) → Trace → Load a recording** to inspect a local JSON Lines file. Try `tests/recordings/approval-replay.jsonl` to see the Proof review and Index review missions. The desktop content policy confines resources to the bundled site and uses system fallback fonts. For development, run `cargo tauri dev`. The build uses an ad hoc signature for local use. Developer ID signing and notarization are separate distribution steps.

## Scalable overview refinement

**Implemented; combined source-level verification passed.** The current refinement uses flat Project outlines in an aspect-aware compact lattice, paired positions, and shared branch corridors that meet each project's inward-facing gate. Routes show coordination, not execution dependencies or authority. Read [the scalable layout and crown guide](docs/handoff/15-scalable-atlas-layout.md) for implementation and integration details.

The Coven overview shows an exact mission count within each Project enclosure and a separate badge for pending decisions. The mission browser and Project drilldown retain all known missions. The map reduces detail based on projected spacing while preserving the underlying collection.

Open **Projects → Try a larger Coven** to choose a sample preset or enter a custom Project total. Each Project previews its missions on the Coven map. Within a Project, the grouped cogs beside a mission open its task list. **Remove extra samples** removes only generated layout samples and preserves existing baseline and user-created Projects. A preset never reduces the user's existing collection to meet its target, so the actual total can exceed the requested preset. These samples explore composition; 128 is neither a production capacity claim nor an architectural limit.

Compass uses a strictly 2D map. Pan and zoom frame the current scope. Fit accounts for the header, drawers and labels, and resizing preserves a manually adjusted view. The same upright crown identifies Psyche throughout the interface. Changing this restriction requires an explicit override from Val, recorded with the change. [Presentation policy](AGENTS.md#invariants-never-break)

## Visual language

- **Project outline:** one project and its mission count in the Coven overview.
- **Mission ring:** the center names the mission. Each familiar’s arc shows its share of the council’s agents, and the brighter length within that arc shows progress on its targets.
- **Familiar badge:** the same planar glyph and hue identify a familiar on the map, in filters, and in mission details.
- **Agent marks:** dots represent agents and square hubs indicate task assignments in the selected mission. Their state and familiar affiliation remain available in the detail views.
- **Near-white boundary square:** a pending permission or resource-limit decision. Selecting it opens that project's pending decisions; its presence does not mean the requested operation was approved.
- **Psyche badge:** the lavender crown marks the coordinator. Spokes connect it to the work in the current scope.
- **Coral seal rim:** the tightest time, token, or budget limit has reached 85%, or the mission is broken after stopping at a limit.

The Coven overview previews each Project’s mission rings, familiar branches and task ownership when there is room. At smaller sizes it keeps the exact mission count. Entering a Project reveals the mission seals, familiar glyphs and task groups. Selecting a mission shows its state, one decision preview, and individual agent marks when spacing allows. The Inbox holds all pending decisions, and mission details retain exact counts. Zoom changes presentation density while preserving the current scope.

The council ring summarizes agent shares with a minimum visible segment. Mission details give the exact counts, progress, working agents, state and limits.

## Interactions

1. Browse the Coven map or open Projects to search project names and explore the larger-Coven sample presets. Use Missions to search across Projects and filter by Project or mission state; an overview overflow marker opens all missions for its Project.
2. Use the familiar chips along the bottom to follow a familiar across Projects. Select the same chip again to clear the filter.
3. Select a near-white square on a project boundary to open its pending decisions.
4. Open mission details for Brief, Council, Tasks, and Agents. Previous/Next explores the current Project; Back to mission leaves a familiar view; All missions restores the search and selected row.
5. Use Seal lab to explore Planned, Active, Needs you, Stalled, Sealed, and Broken, plus target progress, working counts, and resource limits.
6. Replay the shared live timeline, pause or scrub to a moment, and change the focused Project without restarting playback. Go live returns to the current sample state. Imported recordings keep their own extent and finish paused. From mission details, open **History** to compare two event positions, inspect the recorded assignment or decision, and show that moment on the map. Use Previous event and Next event on the map to step through that mission, including events recorded at the same time. Follow a request to its resolution, or see that it was still open when the recording ended. Return to History restores your interval and event.
7. On mobile, use **Map**, **Missions**, **Activity**, and **View** in the workspace dock. Drag to pan and pinch to zoom. View reveals zoom, Fit, and Lock. Replay and Go live stay reachable while browsing the map.

Mission routes include Project identity, mission, section, familiar scope, and card/detail mode. Browser Back/Forward and reload restore that state. A mission that disappears at an earlier replay position clears its selection with an explanatory status message.

Mobile sheets follow the visible viewport, keep the active surface above the map, and restore focus through nested views. Mission and Project forms keep their header/action row outside the scrolling fields. Draft text survives resizing and minimizing/reopening the conversation within the loaded session.

The mobile dock moves the original controls instead of creating a second replay state. It yields to open sheets and the keyboard, and restores the controls to their desktop positions when the layout changes. The available viewport and measured header/dock heights determine the map height. Compact, short-landscape, and tablet arrangements adapt to screen shape; an explicit View expansion survives rotation.

Replay renders missions before their first council seat, so opening events no longer stop the frame loop. Event refreshes preserve elapsed time, and camera smoothing retains its separate bounded delta. All visible Projects follow the shared replay cursor; delayed sample reports remain in the trace until that cursor reaches them.

The starting model contains four Projects, seven missions, and 114 delegated agents. All displayed totals are derived from the simulation. Activity changes over time. Chat and approval controls affect sample data only; they do not send communications, run agents, authorize real operations, or write to external projects.

## Projection sources

The default map runs local sample events. Open `?source=fixture` to explore synthetic Project records, or try `?source=fixture&scenario=partial` to see an incomplete read. Open `?source=observation` to inspect a historical Project capture supplied by its operator. The browser holds no pairing credential. The separate [read-only operator pilot](docs/project-read-qualification.md) records the tested Cave and SDK revisions, scope and revocation checks. An unavailable source shows its own status. In the desktop app, **Source → Local Coven Daemon (Read-Only)** opens `?source=coven`, which reads your local Coven daemon and changes nothing: see the [operator guide](docs/coven-read-qualification.md). In a browser that mode is unavailable and requests nothing.

## Source

Start with the [file map](AGENTS.md#file-map) to find the code behind a control or view. The [architecture and source walkthrough](docs/handoff/01-current-state-and-evidence.md) describes how events become a map.

## Verification and evidence boundary

The [generated evidence](tests/evidence/current.json) records the current static and unit checks. For browser checks, follow the [contributor verification guide](START_HERE.md#verify-a-clean-checkout). The [mobile readiness record](MOBILE_READINESS.md) tracks earlier browser audits and physical-device acceptance criteria.
