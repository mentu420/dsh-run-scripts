# dsh-run-scripts

<div align="center">

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.2.x" src="https://img.shields.io/badge/DSH-0.2.x-4d6bfe" />

English · [中文](README.zh.md)

</div>

Run the `package.json` scripts of every Git repository in your [DSH] workspace — from one dialog, without a terminal.

A workspace usually holds a dozen repositories, and some of them are monorepos: one repository can carry several apps and shared packages, each with its own `package.json`. Running `dev` for one of them means remembering which directory it lives in, which package manager it uses, and typing the `cd` before the command. This plugin removes that: **scan the workspace → group by repository → one run control per script → every running script tracked in a single card.**

- **Grouped by repository, then by package.** A monorepo is one entry whose sub-apps appear as collapsible package groups. A script runs in the directory that owns its `package.json`, so `apps/web`'s `dev` never runs at the repository root.
- **A run control per script.** Clicking a script's name never starts anything; only the round button beside it does.
- **One card for everything running.** Repository, script, the preview address detected in the output, plus restart and close. A script leaves the card the moment it stops.
- **Same view, two surfaces.** The sidebar entry opens Run scripts as a page; `Cmd/Ctrl+Shift+R` opens the same view as a dialog over whatever you were doing. Both show the same package and the same search, and the last workspace reopens on the next start.
- **Keyboard first.** `↑`/`↓` move along the rows, `←`/`→` collapse and expand, `Enter` runs, `Esc` closes the dialog. `Cmd/Ctrl+Shift+R` opens it from anywhere, including the composer.

## Showcase

> The Run scripts view — shown here as the dialog, and also available as a page from the sidebar: the workspace and repository pickers with the script search on one row, the Recent group, and the selected package's scripts.
>
> ![The Run scripts panel: pickers and search on one row, Recent group, script list](docs/screenshots/panel.png)

> The run card, pinned to the conversation's top-right corner: one row per running script with its detected preview address, restart and close.
>
> ![The run card: repository, script, preview, restart and close](docs/screenshots/card.png)

## Install

```sh
dsh plugin --profile <name> add dsh-run-scripts
```

This package declares `dsh.bundle`, so the profile picks it up as a layer and mounts it. **Reload the window** afterwards (`Cmd/Ctrl+R`) — the browser half is a client bundle, and a running page does not pick it up on its own.

Until the package is published to npm, install the checkout instead: **Plugins** → **Add plugin** → choose this directory. The profile links the checkout, so `npm run build` here is what the running app serves.

Requires [DSH] `>=0.2.1 <0.3.0` and Node.js 24 or newer.

## Configure

**Plugins** → **Run scripts** → **Configure** edits the everyday options in place. A save is written to this profile's plugin configuration and reloads the row, which stops any running script — the form says so before the button.

When the profile cannot write configuration (no config editor, or no owning Loader row), the same form renders read-only and points at `cordis.patch.yml`.

### Options

| Key | Default | Description |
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
| `shortcutPanel` | `primary+shift+KeyR` | Chord that opens the Run scripts dialog from anywhere. |
| `shortcutWorkspace` | `primary+shift+KeyE` | Chord that focuses the workspace picker while a surface is open. |
| `shortcutRepo` | `primary+shift+KeyK` | Chord that focuses the repository picker while a surface is open. |
| `shortcutSearch` | `primary+shift+KeyS` | Chord that focuses the script search while a surface is open. |

A shortcut is written as `modifier+…+Key`: `primary` is ⌘ on macOS and Ctrl
elsewhere, and the other modifiers are `control`, `alt`, `shift` and `meta`.
Invalid chords, and two commands sharing one chord, are refused when you save.

To set them by hand instead, patch this plugin's row in your profile's `cordis.patch.yml`:

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

## What it does

Bridges three surfaces inside [DSH]:

- A **`main` page and a frame-overlay dialog** that render the same view: the repository tree, the Recent group and the script list. The Host answers the scan over its own routes; the browser half never touches the filesystem.
- A **run table** in the Host process that spawns `<package manager> run <script>` in the package directory, keeps the last output line and any loopback URL it printed, and stops the whole process group when asked.
- A **floating card**, pinned to the conversation header's corner, that reads that run table.

The Host owns every decision. A scan root must be a workspace the Host already knows; a launch directory must live inside it and declare the requested script; and only `<package manager> run <script>` is ever executed — the browser never sends a command string.

## Keyboard

| Key | Action |
| --- | --- |
| `Cmd/Ctrl+Shift+R` | Open or close the Run scripts dialog from anywhere, including the composer |
| `Cmd/Ctrl+Shift+E` | Focus the workspace picker |
| `Cmd/Ctrl+Shift+K` | Focus the repository picker |
| `Cmd/Ctrl+Shift+S` | Focus the script search |
| `↑` / `↓` | Move along the rows (Recent group → recent commands → scripts) |
| `←` / `→` | Collapse or expand the Recent group |
| `Enter` / `Space` | Run the focused command, or toggle the Recent group |
| `Esc` | Clear the search, then return to the search box |
| `Home` / `End` | First or last row |

The first shortcut works everywhere; the three focus shortcuts act only while the
dialog or the sidebar page is showing. The list is one flat row chain with a roving tabindex, so `Tab`
enters and leaves it once instead of stepping through every row.

Every shortcut is configurable in **Plugins** → **Run scripts** → **Configure**,
and the panel shows the keycaps currently in effect. If a chord is refused — for
example because another command owns it — the panel names the failure instead of
staying silent.

## Limits

- **No interactive scripts.** The child process gets no stdin and no TTY, so prompts, `read`, and full-screen tools do not work. Long-running servers do: stop or restart them from the card.
- **Only `package.json` scripts.** Task runners such as `just`, `make`, or `turbo` pipelines are not enumerated.
- **Only registered workspaces.** A scan root must be a workspace the Host already knows, and a script must live inside it.
- **Nothing is persisted on the Host.** Runs live in memory: restarting [DSH] clears the card. Hidden repositories, recent commands and the last workspace live in the browser's `localStorage`.
- **Preview detection is heuristic.** Only a loopback URL printed by the process is picked up (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`).
- **Linux browsers have no default shortcut.** The Web allowlist for Linux admits only a fixed set of chords, so none of the four shortcuts is bound there by default; on a Linux browser, bind them yourself in **Settings** → **Shortcuts**.
- **The panel shows one package at a time.** That is the point of the picker, but it means a workspace-wide overview of every script is not available in one screen; switch packages with the repository picker instead.

## Development

```sh
npm install
npm run verify     # typecheck, tests, build, package assertions
npm pack --dry-run # inspect what would be published
```

`npm run build` writes `lib/index.js` (Host) and `lib/client.js` (browser). The browser half is a CommonJS module wrapped in the loader call the Harness page expects, with React left external so no second copy is bundled.

The suite covers scanning, output parsing, run supervision, the HTTP surface, the row chain, preferences, and copy/style consistency.

## Publishing

`.github/workflows/release.yml` publishes on a `v*` tag and then syncs the repository topics, including `dsh-plugin`, so directories that discover plugins by topic can pick it up. It needs two repository secrets:

- `NPM_TOKEN` — an npm Granular Access Token limited to publishing this package.
- `GH_TOKEN` — a token allowed to edit repository administration (topics): a classic PAT with `public_repo`, or a fine-grained token with `Administration: write`.

No token is stored in the repository.

## License

MIT
