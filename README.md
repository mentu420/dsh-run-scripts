# dsh-run-scripts

<div align="center">

<a href="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mentu420/dsh-run-scripts/actions/workflows/ci.yml/badge.svg" /></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
<img alt="DSH: 0.2.x" src="https://img.shields.io/badge/DSH-0.2.x-4d6bfe" />

English · [中文](README.zh.md)

</div>

Run the `package.json` scripts of every Git repository in your [DSH] workspace — from one panel, without a terminal.

A workspace usually holds a dozen repositories, and some of them are monorepos: one repository can carry several apps and shared packages, each with its own `package.json`. Running `dev` for one of them means remembering which directory it lives in, which package manager it uses, and typing the `cd` before the command. This plugin removes that: **scan the workspace → group by repository → one run control per script → every running script tracked in a single card.**

- **Grouped by repository, then by package.** A monorepo is one entry whose sub-apps appear as collapsible package groups. A script runs in the directory that owns its `package.json`, so `apps/web`'s `dev` never runs at the repository root.
- **A run control per script.** Clicking a script's name never starts anything; only the round button beside it does.
- **One card for everything running.** Repository, script, the preview address detected in the output, plus restart and close. A script leaves the card the moment it stops.
- **Control what you see.** Repositories are scanned automatically; the eye button picks which ones the panel lists, remembered per workspace, and the last workspace reopens on the next start.
- **Keyboard first.** `↑`/`↓` move along the rows, `←`/`→` collapse and expand, `Enter` runs, `Esc` closes the repository. `Cmd/Ctrl+Shift+R` opens the panel from anywhere.

## Showcase

> The panel: a workspace picker, a searchable repository tree, and a run control on every script.
>
> ![The Run scripts panel with a filtered repository list and its scripts](docs/screenshots/panel.png)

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

To set them by hand instead, patch this plugin's row in your profile's `cordis.patch.yml`:

```yaml
- id: run-scripts
  config:
    scanDepth: 6
    maxConcurrentRuns: 6
```

## What it does

Bridges three surfaces inside [DSH]:

- A **`main` panel** that scans the workspace and renders the repository tree. The Host answers the scan over its own routes; the browser half never touches the filesystem.
- A **run table** in the Host process that spawns `<package manager> run <script>` in the package directory, keeps the last output line and any loopback URL it printed, and stops the whole process group when asked.
- A **floating card** in the frame overlay, pinned to the conversation header's corner, that reads that run table.

The Host owns every decision. A scan root must be a workspace the Host already knows; a launch directory must live inside it and declare the requested script; and only `<package manager> run <script>` is ever executed — the browser never sends a command string.

## Keyboard

| Key | Action |
| --- | --- |
| `Cmd/Ctrl+Shift+R` | Open the panel from anywhere, including the composer |
| `↑` / `↓` | Move along the rows (repository → recent → package → script) |
| `←` / `→` | Collapse or expand the focused repository or package group |
| `Enter` / `Space` | Run the focused script, or toggle the focused group |
| `Esc` | Close the current repository and return to its header |
| `Home` / `End` | First or last row |

The tree is one flat row chain with a roving tabindex, so `Tab` enters and leaves it once instead of stepping through every repository. The shortcut is rebindable in **Settings** → **Shortcuts**; if registration ever fails, the panel shows the reason instead of staying silent.

## Limits

- **No interactive scripts.** The child process gets no stdin and no TTY, so prompts, `read`, and full-screen tools do not work. Long-running servers do: stop or restart them from the card.
- **Only `package.json` scripts.** Task runners such as `just`, `make`, or `turbo` pipelines are not enumerated.
- **Only registered workspaces.** A scan root must be a workspace the Host already knows, and a script must live inside it.
- **Nothing is persisted on the Host.** Runs live in memory: restarting [DSH] clears the card. Hidden repositories, recent commands and the last workspace live in the browser's `localStorage`.
- **Preview detection is heuristic.** Only a loopback URL printed by the process is picked up (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`).
- **Linux browsers have no default shortcut.** The Web allowlist for Linux admits only a fixed set of chords, so `Cmd/Ctrl+Shift+R` is bound on macOS, Windows and the desktop app; on a Linux browser, bind it yourself in **Settings** → **Shortcuts**.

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
