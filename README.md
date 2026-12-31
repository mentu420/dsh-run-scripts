---
description: "Runs the package.json scripts of every repository in a DSH workspace from one keyboard-first panel, with every running script tracked in one floating card."
kind: "package-bundle"
---

# dsh-run-scripts

English | [中文](README.zh.md)

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="https://github.com/mentu420/dsh-run-scripts/releases"><img alt="Release" src="https://img.shields.io/github/v/release/mentu420/dsh-run-scripts" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.4" src="https://img.shields.io/badge/DSH-0.4-4d6bfe" />

## Summary

Install this bundle when the workspace is the working unit: a dozen repositories, some of them monorepos with several apps whose `dev` scripts differ only by directory. The panel lists every `package.json` of every repository in the current workspace — each sub-app of a monorepo on its own row — runs any script in the directory that owns that `package.json`, with the package manager the repository already uses, and tracks every run in one card: its output, a restart, the loopback address the process printed, and one close for all of them. A script starts without a terminal and without stdin, so long-running servers are the target and interactive prompts are not. Choose it when remembering which directory owns a script has become the work; a single-repository project gains little from it.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Enable **Run scripts** in the Web or Desktop **Plugins** page when a workspace holds more than one repository. The bundle declares `dsh.bundle`, so a profile takes it as a layer and mounts it: a `main` page in the sidebar, a frame-overlay dialog, and a floating run card that starts at the conversation header and snaps to the left or right edge after a drag. The Host answers the scan over its own routes; the browser half never touches the filesystem.

### Installing the Bundle

Install the package from npm:

```sh
dsh plugin --profile <profile> add dsh-run-scripts
```

pnpm's fresh-release window can skip a version published within the last 24 hours; name the exact version to install it right away or to pin a reproducible install:

```sh
dsh plugin --profile <profile> add dsh-run-scripts@0.3.1
```

The release workflow also attaches the prebuilt tarballs `dsh-run-scripts-<version>.tgz` and the version-free `dsh-run-scripts.tgz` to each GitHub release, as a fallback that needs no registry:

```sh
dsh plugin --profile <profile> add https://github.com/mentu420/dsh-run-scripts/releases/latest/download/dsh-run-scripts.tgz
```

If the harness starts through npx, prefix the command with `npx @deepseek-ai/dsh`. Desktop manages its own profile: install from **Plugins** → **Add plugin** with the same URL, or quit the app and run the CLI with `--profile desktop` — a `web` profile installation does not appear in the Desktop app.

Reload the window afterwards (`Cmd/Ctrl+R`): the browser half is a client bundle, and a running page does not pick it up on its own.

From a source checkout, install the directory instead — **Plugins** → **Add plugin** → choose this directory, after `npm install && npm run build`. The profile links the checkout, so the build output here is what the running app serves.

To mount it by hand, add this package to the profile's `package.json` dependencies and insert its row in that profile's `cordis.patch.yml`:

```yaml
- insert:
    - id: run-scripts
      name: dsh-run-scripts
```

### Upgrade and removal

Upgrade with `dsh plugin --profile <profile> add dsh-run-scripts@<version>` (or the Plugin Manager's update action), replace a tarball install by installing the next release URL, and remove the package with `dsh plugin --profile <profile> remove dsh-run-scripts`. Switching the bundle off in **Plugins** deselects the layer and leaves the package installed.

### Compatibility

- [DeepSeek (DSH)](https://github.com/deepseek-ai/deepseek-harness) `^0.4.0-rc.1`
- Node.js 24 or newer

### Usage

![The Run scripts panel: workspace and repository pickers, the script search, the Recent group, the selected package's scripts, and the run card tracking a running script at the top right](docs/screenshots/panel.png)

1. Click **Run scripts** in the sidebar, or press `Cmd/Ctrl+Shift+R` to open the dialog from anywhere, including the composer.
2. Pick a package with the repository picker — it lists every `package.json` of every repository, each sub-app of a monorepo on its own row.
3. Find the script and click the round run button beside it. The panel reports something like "test started", and the script appears in the card at the top right. Drag the card by its header to move it anywhere; on release it snaps to the nearer horizontal edge and remembers its position.
4. In the card, open the detected preview address, read the output, restart, or close that row; the card's `×` stops every script at once. A stopped script leaves the card on its own.
5. When a script fails, come back to the panel: **View output** on the failure banner opens the same log view.

To switch packages, go back to step 2. The search box narrows the Recent group and the script list together.

### Keyboard

| Key | Action |
| --- | --- |
| `Cmd/Ctrl+Shift+R` | Open or close the Run scripts dialog from anywhere, including the composer |
| `Cmd/Ctrl+Shift+E` | Focus the workspace picker |
| `Cmd/Ctrl+Shift+K` | Focus the repository picker |
| `Cmd/Ctrl+Shift+S` | Focus the script search |
| `↑` / `↓` / `←` / `→` | Move along the rows (toolbar controls → Recent group → recent commands → scripts); inside the search box `←`/`→` move the caret |
| `Enter` / `Space` | Run the focused command, or collapse and expand the Recent group |
| `Esc` | Clear the search, then return to the search box |
| `Home` / `End` | First or last row |

The first shortcut works everywhere; the three focus shortcuts act only while the dialog or the sidebar page is showing. The list is one flat row chain with a roving tabindex, so `Tab` enters and leaves it once instead of stepping through every row.

### Configuration

**Plugins** → **Run scripts** → **Configure** edits the everyday options in place. A save is written to this profile's plugin configuration and reloads the row, which stops any running script — the form says so before the button.

When the profile cannot write configuration (no config editor, or no owning Loader row), the same form renders read-only and points at `cordis.patch.yml`.

| Field | Default | Meaning |
| --- | --- | --- |
| `scanDepth` | `4` | How many directory levels inside a repository are scanned for `package.json` files. |
| `maxRepos` | `80` | Most repositories reported for one workspace. |
| `maxPackagesPerRepo` | `100` | Most packages reported for one repository. |
| `maxScriptsPerPackage` | `200` | Most scripts reported for one package. |
| `maxConcurrentRuns` | `4` | Most scripts allowed to run at the same time. |
| `maxRetainedRuns` | `20` | Most finished runs kept in memory for the browser to observe. |
| `includeNonGitFolders` | `false` | Also treat top-level folders with a `package.json` but no `.git` as repositories. |
| `packageManager` | `auto` | `auto`, `npm`, `pnpm`, `yarn` or `bun`; used when detection finds nothing. |
| `scanTimeoutMs` | `12000` | Time limit for one workspace scan. |
| `scanCacheSeconds` | `20` | How long one scan result is reused before rescanning. |
| `retainFinishedSeconds` | `60` | How long a finished run stays visible before it is dropped. |
| `retainFailedSeconds` | `900` | How long a failed run stays in memory, so its output remains readable. |
| `logLines` | `400` | Most output lines kept per run for the log view, also bounded by 256 KiB. |
| `orphanPolicy` | `reap` | `off`, `notify` or `reap`; what to do with processes a previous Host left running. `reap` reaps verified leftovers on startup, `notify` leaves them alone, and `off` disables the ledger and detection. |
| `orphanGraceMs` | `2000` | How long a reclaimed leftover gets after `SIGTERM` before `SIGKILL`. |
| `orphanRetentionHours` | `72` | How long the on-disk run ledger is kept for leftover detection. |
| `shortcutPanel` | `primary+shift+KeyR` | Chord that opens the Run scripts dialog from anywhere. |
| `shortcutWorkspace` | `primary+shift+KeyE` | Chord that focuses the workspace picker while a surface is open. |
| `shortcutRepo` | `primary+shift+KeyK` | Chord that focuses the repository picker while a surface is open. |
| `shortcutSearch` | `primary+shift+KeyS` | Chord that focuses the script search while a surface is open. |

A shortcut is written as `modifier+…+Key`: `primary` is ⌘ on macOS and Ctrl elsewhere, and the other modifiers are `control`, `alt`, `shift` and `meta`. Invalid chords, and two commands sharing one chord, are refused when you save. The panel shows the keycaps currently in effect, and names a refused chord instead of staying silent.

To set the options by hand, patch this plugin's row in your profile's `cordis.patch.yml`:

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

### What you get

- **Pick the package first, then the script.** The repository picker lists every package of every repository, so a script runs in the directory that owns its `package.json`; `apps/web`'s `dev` never runs at the repository root.
- **Recent commands come first.** A collapsible Recent group lists the commands run in this workspace across projects, newest first, with a relative time and the repository name; the selected package's scripts follow underneath. One search box filters both, and typing expands the group.
- **One run control per script.** Clicking a script's name never starts anything; only the round button beside it does. A script that is already running turns that button into a running dot and disables it.
- **One card tracks every run — and can be moved.** Repository, script, the preview address detected in the output, plus output, restart and close. Drag the card by its header to move it; on release it snaps to the left or right edge, and the saved position returns next time. A script leaves the card the moment it stops, and the card's `×` stops every script at once.

  ![The run card: repository, script, detected preview address, restart and close](docs/screenshots/card.png)

- **A failure stays readable.** The panel keeps a banner for a failed script, and **View output** opens that run's tail: stderr toned apart, with the exit code, the status and the command that ran. A running script can be watched the same way.
- **Optional desktop notifications.** With `dsh-notify-plus` installed and its Script runs switches on, a terminal run raises a system notification: success, failure (with the exit code and, when details are on, the last output line), or stop. Clicking it opens that run's log — or the panel when the run has already been recycled. Install and configure the switches in that plugin; this package needs no extra setting.
- **Keyboard first, and two surfaces.** All four arrows walk the rows and holding one keeps moving. The sidebar entry opens Run scripts as a page; `Cmd/Ctrl+Shift+R` opens the same view as a dialog over whatever you were doing. Both show the same package and the same search, and the last workspace reopens on the next start.

### Failure and recovery

A script that exits non-zero leaves its run in memory for `retainFailedSeconds` (900 by default), across a page reload, and the panel derives the failure banner from the run table — so a page opened after the failure shows it too. The log view says which command ran, the exit code and the status, and can copy the log or relaunch from it.

A chord that another command already owns is refused when saved, and the panel names the failure. A scan that times out reports the time limit instead of an empty list; raise `scanTimeoutMs` for a large workspace. When the profile has no Workspace registry or no connection fetch service, the plugin stays inert: nothing throws, and the panel reports that scanning is unavailable.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains which half owns which decision and where the observable behavior comes from; the contract lives in [Use this package](#use-this-package).

### Design concept

- **The Host owns every decision.** A scan root must be a workspace the Host already knows; a launch directory must live inside it and declare the requested script; and only `<package manager> run <script>` is ever executed — the browser never sends a command string.
- **Three surfaces, one view.** The sidebar page and the frame-overlay dialog are the same component tree over one shared UI state, so package, search and the Recent group cannot drift apart; the card reads the Host run table rather than the panel.
- **Supervised, not interactive.** A run is spawned without a PTY and without stdin, keeps its last output line and any loopback URL it printed, and stops as a whole process group — `SIGTERM`, then `SIGKILL` for a child that traps it.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Host entry: reads the configuration, owns the run table, registers the browser-facing routes |
| [`src/routes.ts`](src/routes.ts) | Host fetch routes: scan, launch, stop, state, preview and log, each answering one JSON envelope |
| [`src/scan.ts`](src/scan.ts) | Workspace scan: every Git repository under the root, and each `package.json` that declares scripts |
| [`src/runs.ts`](src/runs.ts) | Launch and supervise `<package manager> run <script>`, including process-group termination |
| [`src/log.ts`](src/log.ts) | Bounded per-run output history, by line count and byte budget |
| [`src/preview.ts`](src/preview.ts) | Escape-sequence removal, line buffering and loopback URL detection |
| [`src/config.ts`](src/config.ts) | Schemastery configuration, defaults and validation |
| [`src/chord.ts`](src/chord.ts) | Chord parsing and formatting, shared by both halves so a chord that validates is a chord that registers |
| [`src/protocol.ts`](src/protocol.ts) | Plain-JSON vocabulary both halves exchange |
| [`src/client.ts`](src/client.ts) | Browser entry: sidebar page, dialog, card, runtime dictionaries, shortcuts |
| [`src/client/store.ts`](src/client/store.ts) | One observable store the panel and the card share; the Host stays the source of truth for runs |
| [`src/client/types.ts`](src/client/types.ts) | Structural service faces, including the read-only `runScripts` feed other client plugins consume |
| [`src/client/rows.ts`](src/client/rows.ts) | The flat row chain and its movement rules, testable without a DOM |
| [`src/client/prefs.ts`](src/client/prefs.ts) | Browser-local preferences: last package per workspace, recent commands, card state |
| [`src/client/styles.ts`](src/client/styles.ts) | One stylesheet over host theme tokens, so light and dark follow the app |
| [`cordis.patch.yml`](cordis.patch.yml) | The Profile layer that mounts the plugin |
| [`build.mjs`](build.mjs) | esbuild bundling for both halves, with React left external |

### Run flow

A scan walks the workspace root, skips `node_modules`, build output, caches, symlinked directories and nested repositories, and groups each repository's packages under it. A launch arrives with a target directory and a script name; the Host resolves the real path, checks that it sits inside a registered workspace and that its `package.json` declares that script, then spawns the package manager there. The run table keeps the status, the exit code, the last line, the detected loopback URL and the bounded log; the browser polls that table and renders it. Stopping a run signals the whole process group and escalates to `SIGKILL` when the child traps `SIGTERM`.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these when the contract above is not enough:

- [Plugin indexes and the Discover tab](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md) — how a bundle becomes discoverable, and the two source forms an index may list.
- [Plugin manager](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/boot/plugin-manager/README.md) — install targets, update eligibility and removal checks this package relies on.
- [Feature preview](docs/DETAIL.md) — the one-image document the Plugins page shows for this bundle.
- [Changelog](CHANGELOG.md) — what changed, release by release.

-----

<a id="model-experience"></a>
## Model Experience

### What the model sees

Nothing from this plugin. It contributes no tool, no instruction, no context message and no host row a model reads: scanning, launching and supervision answer only the browser half over routes this plugin owns, and the panel, the dialog and the card live in the page.

### Token effect

Zero. The bundle adds no tool declaration, so no request carries a schema for it, and the panel's own traffic never enters a Session.

### KV Cache effect

None. Nothing is appended to a request, so the reusable prefix of every request is the same whether the bundle is enabled or not.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when the bundle is a poor fit or needs care. They are current package constraints, not a comparison with other script runners.

- **No interactive scripts** — the child gets no stdin and no TTY, so prompts and full-screen tools do not work. Long-running servers do: stop or restart them from the card.
- **Only `package.json` scripts** — task runners such as `just`, `make`, or `turbo` pipelines are not enumerated.
- **Only registered workspaces** — a scan root must be a workspace the Host already knows, and a script must live inside it.
- **The run table lives in memory** — restarting DSH clears the card. Recent commands, the last workspace, the last package and the card's snapped position live in the browser's `localStorage`. The only thing written to disk is a run ledger in `~/.dsh/cache/dsh-run-scripts/runs`, and only so that processes a previous session left running can be recognised.
- **Leftover cleanup depends on the ledger** — unloading the plugin stops every running script (`SIGTERM`, then `SIGKILL` after a grace period); exiting DSH sends `SIGTERM` to the scripts and removes this Host's ledger records once they are gone. With the default `orphanPolicy: reap`, verified leftovers from a Host that crashed are reaped on the next start; a process left before the Host ever wrote a record is not found. Set `orphanPolicy` to `off` to keep the plugin from reading or writing the ledger at all.
- **Output lives in memory only** — each run keeps its last `logLines` lines, up to 256 KiB; when earlier lines are dropped the log says so, and restarting DSH clears all output.
- **Preview detection is heuristic** — only a loopback URL printed by the process is picked up (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`).
- **Linux browsers have no default shortcut** — the Web allowlist for Linux admits only a fixed set of chords, so none of the four shortcuts is bound there by default; bind them yourself in **Settings** → **Shortcuts**.
- **The panel shows one package at a time** — that is the point of the picker, but a workspace-wide overview of every script is not available in one screen; switch packages with the repository picker.
- **Not on npm yet** — the prebuilt tarball attached to a release is the only published artifact, so `dsh plugin add dsh-run-scripts` fails, no download count exists, and a catalog that lists only npm packages cannot offer a version.
- **A tarball install has no update path** — the next release replaces it by installing the next URL; the plugin manager offers no registry or Git update for a tarball dependency.
- **Deferred: a Discover index entry** — the index format names an npm package or a Git commit, and this repository builds its bundles at release time rather than over a Git install, so the entry waits until the package is on npm.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This Dev Note is working context for maintainers. Shipped behavior and limits live in the sections above and in the source.

```sh
npm install
npm run verify     # typecheck, tests, build, package assertions
npm pack --dry-run # inspect what would be published
```

`npm run build` writes `lib/index.js` (Host) and `lib/client.js` (browser). The browser half is a CommonJS module wrapped in the loader call the Harness page expects, with React left external so no second copy is bundled. Both `lib/` files are build output and stay out of Git, which is why a `github:` source install has no bundles to load and is not a supported install path — it would need a `prepare` script plus a `pnpm` build approval.

Releasing is tag-driven: pushing `v<version>` runs `.github/workflows/release.yml`, which verifies, packs `dsh-run-scripts-<version>.tgz` and a stable `dsh-run-scripts.tgz` copy, attaches both to the GitHub release, and syncs the repository topics (including `dsh-plugin`). The npm publish and registry-confirmation steps run only when the `NPM_TOKEN` secret is set, so a release can be cut without a registry account; provenance needs `id-token: write`, already granted. `GH_TOKEN` needs repository administration rights for the topics API — a classic PAT with `public_repo`, or a fine-grained token with `Administration: write`. No token is stored in the repository.

The suite covers scanning, output parsing, run supervision, the HTTP surface, the row chain, preferences, and copy/style consistency. Unverified by CI: a real install into a running profile and the Desktop **Add plugin** path; check both by hand before announcing a release.

</details>

## Contributing

Open an [issue](https://github.com/mentu420/dsh-run-scripts/issues) for problems and ideas. Before sending a pull request, run `npm run verify` and include the result.

## License

MIT
