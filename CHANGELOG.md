# Changelog

## 0.3.1

- **First npm release and README refresh.** The English and Chinese READMEs now
  document the npm install path first, keep the GitHub Release tarball as a
  fallback, and explain pnpm's 24-hour fresh-release window. The 0.3.0 note
  that described `orphanPolicy` as manual by default was corrected: the
  configuration schema defaults to `reap`, while `notify` keeps reaping manual.

## 0.3.0

- **Runs on DSH 0.4.0-rc.1.** `engines.dsh` is now `^0.4.0-rc.1`; workspace roots
  come from each workspace's default environment instead of the removed
  `Workspace.path`, so the panel keeps listing all workspaces. DSH 0.2 and 0.3
  are no longer supported.
- **Unloading a plugin no longer strands a script's children.** A script that
  spawns its workers `detached` puts them in process groups this plugin never
  led, so the old unconditional `SIGKILL` on unload killed the script before its
  own SIGTERM handler could cascade, and the grandchildren survived. Unload now
  sends `SIGTERM`, waits up to two seconds, and only then escalates. The process
  `exit` path sends `SIGTERM` alone, because it cannot wait and a signal is what
  lets the script clean up after the Host is gone.
- **Leftover processes can be found and reclaimed.** Each launch is recorded in
  a small ledger under `~/.dsh/cache/dsh-run-scripts/runs`, and while it runs its
  descendants are snapshotted every three seconds — including the ones that left
  this plugin's process group. On the next load the panel lists what a previous
  session left behind, with the pids, the ports it announced and how long ago it
  started.
- **Reaping is on by default.** `orphanPolicy` is `reap`: verified leftovers are
  reclaimed on the next load; set `notify` to keep reaping manual and kill
  nothing unless the user asks for that one entry. A record whose Host process is still
  alive is never listed at all, so a test environment and a production one can
  run side by side. Every process is verified against its recorded command line
  and directory immediately before the signal, because a pid can be reused.
- New configuration: `orphanPolicy` (`off` | `notify` | `reap`),
  `orphanGraceMs`, `orphanRetentionHours`.

## 0.2.0

- **Run notifications are possible.** The browser half now provides a read-only
  `runScripts` client service (version 1): the current run table, a subscription
  that keeps polling while the page is hidden, and `revealRun` to open one
  run's log. `dsh-notify-plus` consumes it for success, failure and stop
  notifications; this package needs no configuration for that.
- The panel and card are unchanged: the service is additive and is not used by
  this plugin's own UI.

## 0.1.0

First release. The bullets are newest first.

- **Installs without an npm account.** The release workflow now packs
  `dsh-run-scripts-<version>.tgz` plus a stable `dsh-run-scripts.tgz` copy and
  attaches both to the GitHub release, so
  `dsh plugin add <release tarball URL>` is a supported install path; the npm
  publish step runs only when `NPM_TOKEN` is configured.
- **Both READMEs follow the bundle README format.** A front-matter description,
  a table of contents with stable anchors, install and configuration under one
  section, implementation details folded away, an honest Model Experience
  section, and the limits and maintainer notes the official bundles publish.
- **The arrows no longer mean two different things.** `←`/`→` move along the rows
  like `↑`/`↓`, and the Recent group is collapsed or expanded with `Enter`, so the
  sideways and vertical arrows now do the same thing wherever the focus is.
- **Choosing from a picker keeps the keyboard usable.** The dropdown took the
  focus with it when it closed, leaving the document focused and every arrow key
  dead; focus now returns to the button that opened it. A held `Enter` no longer
  reopens the dropdown it just closed: the repeat guard now also suppresses the
  button's native activation.
- **A failed script's output is readable.** Every run now keeps a bounded output
  tail (last 400 lines, 256 KiB) that a new log view renders with stderr toned
  apart, the exit code, the status and the command. Open it from the panel's
  failure banner or from the card's output button; a running script follows
  along. The log can be copied, and the script relaunched from it.
- **Failures outlive successes.** A failed run stays in memory for
  `retainFailedSeconds` (default 900) instead of the 60-second success window, so
  the reason is still there minutes later, and the failure banner is derived from
  the run table — a page opened after the failure shows it too.
- **The card closes everything.** The card header gained a `×` that stops every
  executing script at once; failed runs keep their output, so closing the card
  never loses the reason a script died.
- Two new options: `retainFailedSeconds` and `logLines`, both editable in
  Configure.
- The card's `×` really stops everything: a script that traps `SIGTERM` now
  still gets the `SIGKILL` escalation, instead of surviving with no row left to
  stop it from. The finished-run count bound also evicts successes and stops
  before any failure, so a long retention window is not silently cut short.
- **The shortcut opens a dialog.** `⌘⇧R` now shows the Run scripts view as a
  modal over the page you are on, and pressing it again (or `Esc`) closes it. The
  sidebar entry still opens the same view as a page, and both surfaces show the
  same package, search word and Recent state.
- **The workspace shortcut is now `⌘⇧E`** (was `⌘⇧W`). Every shortcut stays
  rebindable in Configure.
- **Layout rework.** The panel now focuses one target instead of paging through
  every repository. A single toolbar row holds the workspace picker, the
  repository picker (which lists every package of a monorepo, one entry each) and
  a script search box; below it, a collapsible **Recent** group lists the
  workspace's recent commands across projects, then the target's own scripts.
- **Search filters both groups.** Searching no longer hides Recent: each group
  keeps the entries that match, and the Recent group opens automatically while a
  query is active.
- **Four configurable shortcuts.** `⌘⇧R` opens the dialog, `⌘⇧E` focuses the
  workspace picker, `⌘⇧K` the repository picker and `⌘⇧S` the script search. All
  four are editable in the bundle's Configure page, and the view shows the
  configured keycaps. The three focus shortcuts act only while a surface is open.
- **Removed** the workspace-wide search over repository and package names, and
  the hide/show-repository control with its checklist dialog; picking a target
  replaces both.
- The card's middle control restarts a running script instead of stopping it: the
  old process group exits, then the same command launches again.
- The bundle page offers **Configure** (`plugins.bundle.config`): the everyday
  options are editable in place, written through the profile's config editor, and
  read-only with a `cordis.patch.yml` hint when the profile cannot write.
- README documents the local install path while the npm release is pending.
- The READMEs follow the DSH plugin convention: a prose introduction stating
  what the plugin is and the problem it removes, then capabilities, then a
  dedicated **Showcase** section holding the captioned screenshots. Badges,
  options table, keyboard table and a limits section replace the earlier
  screenshot-first layout.
- Typing in the search box no longer loses focus: the roving-focus effect now
  runs only for an explicit keyboard move, not on every data change.
- The run card is pinned to the conversation's top-right corner and follows the right column; it no longer covers the composer's send button. Minimising leaves only an icon and the running count.
- The keyboard model is arrow-only: all four arrows walk the rows, `Enter` runs or collapses the Recent group, `Esc` clears the search. Tab only enters and leaves the list once.
- Package groups inside a multi-app repository are collapsible.
- Repository rows use a trash control that is out of the tab order; the eye button beside the workspace picker opens a checklist of every repository, so a removed one is always recoverable.
- Recent commands can be deleted individually.
- The panel reopens the workspace it scanned last.
- The shortcut is `Cmd/Ctrl+Shift+R`. It previously failed to register at all: the Linux Web profile only admits a fixed set of chords, and an inadmissible default made the whole registration throw. A registration failure is now shown in the panel instead of being silent.
- **Runs on DSH 0.3.0.** `engines.dsh` now accepts the `0.3.0` line as well as the
  `0.2.x` releases it already supported, so the plugin no longer disappears from
  a profile that upgraded to `0.3.0` — on 0.3.0 it was refused with
  `incompatible-version` and its sidebar entry vanished, although the code itself
  needed no change.

- Sidebar entry **Run scripts** backed by a `main` panel that scans every Git repository in the current workspace.
- Monorepos appear as one repository with their packages grouped inside; a script runs in the directory that owns its `package.json`.
- Per-repository visibility control, remembered per workspace.
- A per-script run control, recent commands above the full script list, and a keyboard model (`Tab`, `Enter`, `↑`/`↓`, `Esc`).
- One floating card lists every running script with its preview URL, stop and close controls; finished scripts leave the card automatically and the card can be minimised.
- Host routes validate the workspace, the package directory, and the script before spawning `<package manager> run <script>`.
- English and Chinese copy, and a global shortcut (`Cmd/Ctrl+Shift+E`).
