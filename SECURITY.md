# Security and publication

## Report a vulnerability

Sign in to GitHub, open the repository’s **Security** tab, and choose **Report a vulnerability**. You can also go directly to the [private reporting form](https://github.com/OpenCoven/coven-compass/security/advisories/new). Include the commit or deployment, affected service and location. Keep credential values out of issues, PRs, screenshots and scan reports. The credential owner should revoke or rotate an exposed value and check its use. Coordinate history changes with the maintainers after containment. Existing downloads, forks, clones and caches can retain old copies.

## Before contributing

Install the matching binary for your system from the [Gitleaks 8.30.1 release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1), put `gitleaks` on your PATH, and confirm `gitleaks version` prints `8.30.1`. From the repository root, run the commands below. Run the installer again after the guard changes. It installs local copies of the scanners in this clone’s Git hooks directory, shared by its linked worktrees. It preserves unrelated hooks and stops if a named hook already exists.

```sh
python3 scripts/install-secret-hooks.py
python3 scripts/scan-secrets.py staged
python3 tests/secret-checks.py -v
```

The pre-commit hook reads the index, including partially staged files. The commit-msg hook scans the proposed message. The pre-push hook scans the objects reachable from every outgoing tip, including credentials added and removed between pushes. Scans fail on detector errors or a missing executable. Findings identify a rule and an object ID where available. Use Git locally to locate an object. Keep any investigation output private.

For a clone with custom hooks, invoke `python3 scripts/scan-secrets.py staged` from pre-commit, `python3 scripts/scan-secrets.py message "$1"` from commit-msg and `python3 scripts/scan-secrets.py pre-push` from pre-push, passing Git’s ref-update input to the latter. Ensure the hook can locate a trusted copy of the scanner on every branch. Local hooks require installation in each clone and Git allows contributors to bypass them.

## History and public builds

Run `python3 scripts/scan-secrets.py history` in a full mirror to examine all locally available refs. Fetch the remote heads, tags and pull-request heads before a publication review. The guard reads unique blobs, tree entries, commits and annotated tags. It checks credential-shaped filenames and byte patterns, then runs Gitleaks’ default rules with redaction and bounded decoding and archive inspection. It rejects shallow history. A complementary diff scan is `gitleaks git --redact=100 --log-opts="--all --full-history -m" .`. Review issue and PR text, release assets and available CI artifacts separately.

The Vercel build checks the static `dist/` tree for credential filenames, secret values, private paths, stale Handoff files and archives. A checksum-pinned Gitleaks scan of the source and site must also pass before publication. The source scan excludes the top-level Git and Vercel working directories.

## Public repository protections

GitHub secret scanning covers the public repository’s history. Push protection checks incoming pushes for supported credential patterns. The former filename push rule is disabled. The local hooks check credential filenames before commits and pushes, and the Vercel build checks the publishing tree.

Changes to `main` go through a pull request. GitHub requires the branch to be up to date and the Vercel GitHub App’s `Vercel` check to pass. These protections apply to administrators. Force pushes and branch deletion are blocked.

GitHub Actions is disabled for this repository. Contributors run the Node suite and hook regression tests locally. The Vercel build runs the site and secret checks described above. To inspect their exact commands, see [vercel.json](vercel.json).

## Desktop app and the local Coven daemon

The static Site has no daemon transport. It makes no request to a Coven daemon from any browser tab or from the Vercel deployment, and it must not gain one.

Val decided one read on 2026-12-09 in [#203](https://github.com/OpenCoven/coven-compass/issues/203): the desktop app may read the owner's local Coven daemon, read-only, over the owner-private socket, using Coven's `opencoven-coven-client` crate and its mandatory health negotiation. The boundary for that read is fixed in [chapter 17](docs/handoff/17-coven-read-adapter.md).

- The app's Rust process sends a fixed list of `GET` requests and nothing else. It sends no `POST`.
- The client crate accepts only the current user's private `coven.sock` under the Coven home. It takes no URL and no socket path. The Coven home comes from the app's environment, never from page content.
- The page gets one command that takes no arguments and returns one normalized snapshot. Transcript paths, workspace paths, conversation IDs and binding contents are dropped before the page sees anything.
- Qualify the read against a disposable Coven home. Keep real session titles, paths and familiar data out of evidence, screenshots, issues and PRs.

Report a way to make the page send any other request, choose a socket, or reach the daemon from a browser as a vulnerability.

## Accepted dependency alerts

Val dismissed [Dependabot alert #1](https://github.com/OpenCoven/coven-compass/security/dependabot/1) for `glib` 0.18.5 as tolerable risk on 2026-11-22. The locked Linux desktop dependency tree includes `glib` through GTK and WebKitGTK. The documented macOS app build has no dependency on that crate. The advisory is fixed in `glib` 0.20.0. [GHSA-wrw7-89jp-8q8g](https://github.com/advisories/GHSA-wrw7-89jp-8q8g)

Reassess before supporting Linux desktop builds or when the Tauri GTK dependencies change. To reproduce the platform comparison, run `cargo tree --locked --manifest-path src-tauri/Cargo.toml --target aarch64-apple-darwin -i glib` and repeat with `--target x86_64-unknown-linux-gnu`.
