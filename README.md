English | [中文](README.zh.md)

# dsh-run-scripts

Run the `package.json` scripts of every Git repository in your DeepSeek Harness workspace, without opening a terminal.

![The Run scripts panel: a workspace picker, a repository tree, and a run control on every script](docs/screenshots/panel.png)

## What it does

- **Scans the workspace, not a fixed list.** Every top-level Git repository under the workspace root is discovered, and inside each one every `package.json` that declares scripts. A monorepo such as a marketing H5 app is one repository whose sub-apps appear as packages, because a script always runs in the directory that owns its `package.json`.
- **Runs one script on demand.** Each script row has its own round run control; clicking the row itself never starts anything.
- **Keeps one card on screen.** A single floating card sits in the conversation's top-right corner, listing every running script with its repository, script name, the preview address detected in its output, and restart/close controls. A script leaves the card the moment it stops, and the card disappears when nothing is left to show. Minimise it to a small icon pill with the running count; it stays minimised until you restore it.
- **Controls what you see.** Repositories are scanned automatically. The eye button beside the workspace picker opens a checklist of every repository, so a repository you removed from the list is always one click away from coming back. The choice is remembered per workspace, and the workspace you last scanned is reopened on the next start.
- **Remembers what you ran.** An expanded repository shows its recently launched commands above the full script list; each one can be deleted with its own trash control. Sub-apps of a monorepo are collapsible package groups.
- **Works from the keyboard.** Inside the tree, `↑`/`↓` move along the rows, `←`/`→` collapse and expand a repository or package group, `Enter` runs the focused script or toggles a group, and `Esc` closes the current repository. `Cmd/Ctrl+Shift+R` opens the panel from anywhere.

![The run card in the conversation's top-right corner: one row per running script with preview, restart and close](docs/screenshots/card.png)

## Install

From npm, once the package is published:

```sh
dsh plugin add dsh-run-scripts
```

Until then, install the checkout directly: **Plugins** → **Add plugin** → choose
this directory. The profile links the checkout, so `npm run build` here is what
the running app serves.

Then reload the window and open **Run scripts** in the sidebar.

This bundle needs DeepSeek Harness `>=0.2.1 <0.3.0` and Node.js 24 or newer.

## Use

1. Open **Run scripts** from the sidebar, or press `Cmd/Ctrl+Shift+R`.
2. Pick the workspace in the toolbar when more than one is open.
3. Open a repository and press a script's round play control.
4. Watch the card in the bottom-right corner. The preview chip shows the detected address; click it (or hold `Cmd`/`Ctrl` and click) to open it in your browser.
5. Stop a script with its stop control, or dismiss it with close. Both end the process, and the row leaves the card once the process is gone. The card follows the conversation's right edge, so opening the right panel moves it rather than hiding it.

## Configuration

**Plugins** → **Run scripts** → **Configure** edits the everyday options in
place; a save is written to the profile and reloads the plugin, which stops any
running script. The same options, for editing the profile by hand, are:

| Option | Default | Meaning |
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

## Limitations

- **No interactive scripts.** The child process gets no stdin and no TTY, so prompts, `read`, and full-screen tools do not work. Long-running servers do: stop them from the card.
- **Only `package.json` scripts.** Task runners such as `just`, `make`, or `turbo` pipelines are not enumerated.
- **Only registered workspaces.** A scan root must be a workspace the Host already knows, and a script must live inside it.
- **Nothing is persisted on the Host.** Runs live in memory: restarting DeepSeek Harness clears the card. Hidden repositories and recent commands live in the browser's `localStorage`.
- **Preview detection is heuristic.** Only a loopback URL printed by the process is picked up (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`).

## Development

```sh
npm install
npm run verify     # typecheck, tests, build, package assertions
npm pack --dry-run # inspect what would be published
```

`npm run build` writes `lib/index.js` (Host) and `lib/client.js` (browser). The browser half is a CommonJS module wrapped in the loader call the Harness page expects, with React left external so no second copy is bundled.

## Publishing

`.github/workflows/release.yml` publishes on a `v*` tag and then syncs the repository topics, including `dsh-plugin`, so community directories that discover plugins by topic can pick it up. It needs two repository secrets:

- `NPM_TOKEN` — an npm Granular Access Token limited to publishing this package.
- `GH_TOKEN` — a token allowed to edit repository administration (topics): a classic PAT with `public_repo`, or a fine-grained token with `Administration: write`.

No token is stored in the repository.

## License

MIT