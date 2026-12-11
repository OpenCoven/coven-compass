# Qualify the desktop app's read of a Coven daemon

The Compass desktop app can read the owner's local Coven daemon, read-only ([#203](https://github.com/OpenCoven/coven-compass/issues/203), [chapter 17](handoff/17-coven-read-adapter.md)). This guide builds the app, checks its read against a daemon on a disposable Coven home, and ends with the one step that uses your own daemon. That last step is yours to do by hand. Nothing automated here reads `~/.coven`.

## What you need

- macOS. The app and this procedure are not qualified on Windows or Linux.
- The Rust toolchain and version 2 of the Tauri CLI, so that `cargo tauri --version` works.
- Node 24 and the installed `coven` whose release chapter 17 pins.
- Network access for the first build: Cargo fetches the locked crates and the pinned Coven commit.

## 1. Build the app

From the repository root:

```sh
cd src-tauri
cargo tauri build --bundles app -- --locked
```

The app is written to `src-tauri/target/release/bundle/macos/Coven Compass.app`. If you set `CARGO_TARGET_DIR`, it is under that directory instead. The build is ad-hoc signed and not notarized.

## 2. Run the qualification

```sh
node scripts/qualify-coven-read.mjs --app "src-tauri/target/release/bundle/macos/Coven Compass.app" --out /tmp/coven-read-record.json
```

The script creates a disposable Coven home in a new temporary directory, starts a daemon there from your installed `coven`, and removes both when it ends. Every process it starts gets a short, fixed environment: `COVEN_HOME` is that home and `HOME` is a private directory beside it, because Coven looks for its engine under `HOME`, not `COVEN_HOME`. The script never runs `coven --version`, which probes for that engine: the record takes the version the disposable daemon reports. No other `COVEN_` or `COMPASS_` variable is passed on. Before it creates anything, it refuses a scratch directory that has a `.coven` component or lies inside your own Coven home, in any letter case. Each process it starts is killed after 30 seconds and the case fails. It stops the daemon and confirms the socket is gone before it removes the home; if the stop fails, it keeps the home and tells you where. Ctrl-C runs the same cleanup. It runs the app's self-check, `coven-compass --coven-snapshot`, which prints the snapshot the window would receive and opens no window.

Pass `--scratch DIR` to choose where the temporary directory is made, and `--coven PATH` to choose the `coven` binary. Keep the socket path short: macOS limits it to about a hundred characters.

| Case | What the script does | What the app must report |
| --- | --- | --- |
| `no-home` | Nothing. The home does not exist yet. | unavailable, `daemon_not_running`, exit 3 |
| `no-daemon` | Creates the home with a synthetic roster. No daemon. | unavailable, `daemon_not_running` |
| `empty` | Starts the daemon. | ok, a complete list of zero sessions, two familiars, zero open sessions as a count |
| `normal-read` | Registers three synthetic sessions in two checkouts and completes one with exit code 3. | ok, three sessions (two running, one failed), two familiars, two open sessions |
| `home-open-to-others` | Sets the home to mode 755. | unavailable, `endpoint_refused` |
| `socket-open-to-others` | Restores the home and sets the socket to mode 666. | unavailable, `endpoint_refused` |
| `modes-restored` | Restores the socket. | ok, the same instance as before |
| `stopped` | `coven daemon stop` | unavailable, `daemon_not_running` |
| `restarted` | `coven daemon start` | ok |
| `restart-changes-instance` | Compares the instance marker with the one before the stop. | They differ. |
| `wrong-api-version` | Stand-in: answers health with `coven.daemon.v2`. | unavailable, `unsupported_api_version` |
| `hangs-up` | Stand-in: accepts the request and closes without answering. | unavailable, `invalid_response` |
| `silent-daemon` | Stand-in: accepts the request and never answers. | unavailable, `timeout` |
| `least-data` | Searches everything the app printed. | No local path and no field the reader is meant to drop. |

Registering three synthetic sessions and marking one of them complete are the only writes in the procedure. The script sends them to the disposable daemon as test setup. The app never sends them.

The three stand-in cases cannot be produced with a real daemon, so the script listens on a private socket itself. They show how the app handles those answers. They are not evidence about any Coven release.

The script exits 0 when every case matched. The record it writes holds the checkout revision with the Git tree IDs of `dist/` and `src-tauri/` (what the app is built from), the app binary's SHA-256, the `coven` version, and each case's expected and observed values. It holds no path: the disposable home appears as `<COVEN_HOME>`.

## 3. Look at the window on the disposable daemon

The self-check exercises the reader. It does not exercise the window, the command channel or the page. To see those without touching your own data, start a disposable daemon as in [chapter 17, section 9](handoff/17-coven-read-adapter.md#9-reproduce-the-route-captures), then launch the app's binary with both variables set:

```sh
COVEN_HOME=/path/to/the/disposable/home COMPASS_SOURCE=coven "src-tauri/target/release/bundle/macos/Coven Compass.app/Contents/MacOS/coven-compass"
```

Check these by eye:

1. The window opens on "Coven Compass · Local Coven daemon" with the state **Coven daemon · fresh**, and the page is styled.
2. `coven daemon stop` in that home: within about ten seconds the state is **Unavailable**, it says to start the daemon with `coven daemon start`, and no table is left on the page.
3. `coven daemon start`: within about ten seconds the state is fresh again, the instance differs, and the status says the daemon restarted.
4. **Source → Simulation** shows the simulation. **Source → Local Coven Daemon (Read-Only)** returns to the read.

Stop the disposable daemon when you are done.

## 4. Recorded results

The record for the stack that introduced this read is [tests/evidence/coven-read-qualification-2026-12-10.json](../tests/evidence/coven-read-qualification-2026-12-10.json): every case above matched, against `coven` 0.5.2 on macOS. It replaces the 2026-12-09 record, whose version step ran `coven --version` with the operator's `HOME` and so read the installed engine under the owner's `~/.coven`; the script no longer runs that step. `tests/coven-read-qualification.test.cjs` fails on any record that does not take its version from the disposable daemon. The window checks in step 3 were done on 2026-12-09 on a disposable daemon, driven by launching the binary, stopping and starting the daemon, and selecting both Source menu items through the system's accessibility interface. Only the app's own window was captured, and the captures are kept outside the repository.

What that record does not establish:

- Anything about your own Coven home. No automated step read it.
- A daemon replaced in the middle of a read. The reader maps Coven's refusal to `daemon_changed`, and that mapping is unit-tested. No step swapped a live daemon under an open client.
- Any `coven` release other than the pinned one, a session list long enough to page, and Windows or Linux.
- A notarized or distributed build.

## 5. The one manual step: your own daemon

This is the only step that reads real data, and only you should do it.

Before you start, check that your Coven home is private. Coven's client refuses a home or socket that other users can reach, and the app would then report `endpoint_refused`:

```sh
stat -f '%Lp' ~/.coven ~/.coven/coven.sock
```

It should print `700` and `600`.

Then:

1. Make sure your daemon is running: `coven daemon status`.
2. Open **Coven Compass.app** from Finder, with no `COVEN_HOME` set. The app reads `~/.coven`.
3. Choose **Source → Local Coven Daemon (Read-Only)**.

What you should see:

- **Coven daemon · fresh**, and the Coven build and start time of your daemon.
- Your sessions, grouped under **Checkouts** by the root each one reported, and your familiars.
- Under **Projects**: "Project identity: not issued." No Project, Project ID or Castle appears, because this daemon does not publish Projects ([Coven #1833](https://github.com/OpenCoven/coven/issues/1833)).
- The page updates every ten seconds. **Read again** reads at once.

What the app does and does not do with your data:

- It sends `GET` requests to four routes on the daemon's socket and nothing else. It cannot start, stop, approve or change anything.
- Session titles and checkout paths are shown in the window. Transcript paths, conversation IDs, labels, descriptions and the contents of a Psyche binding are dropped before the page sees them.
- Nothing leaves your machine. The page makes no network request for this read.

If you file what you saw, describe it in words. Do not attach a screenshot or paste titles, paths or familiar names into an issue or pull request: they are your working data.

If the state is not fresh, the status names the reason and, where Coven's client guide has one, the fix. [Chapter 17, section 7](handoff/17-coven-read-adapter.md#7-states) lists every state.
