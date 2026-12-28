/**
 * Host half: own the run table and register the browser-facing routes.
 *
 * The plugin is inert when the profile has no Workspace registry or no
 * connection fetch service: nothing throws, the browser half simply finds no
 * routes and reports that scanning is unavailable.
 */
import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import { Config, type RunScriptsConfig } from './config.ts'
import { defaultLedgerDirectory, openLedger, type LedgerStore } from './ledger.ts'
import { createOrphanService, type OrphanServiceLike } from './orphans.ts'
import { systemProcProbe } from './proc.ts'
import { registerRoutes, type ConnectionFetchLike, type WorkspaceInfo } from './routes.ts'
import { RunManager } from './runs.ts'

export { Config }
export type { RunScriptsConfig }

/** Registry face this plugin needs. */
interface WorkspaceRegistryLike {
  list(): readonly { readonly id: string; readonly title: string; readonly defaultEnvironmentId: string }[]
  readonly environments: {
    mainDirectory(environmentId: string): string
  }
}

/** Loader row home: the addressable entry a configuration write targets. */
interface FiberLike {
  readonly entry?: unknown
}

/** Config editor face: persist a raw config and let the Loader reconcile it. */
interface ConfigEditorLike {
  edit(
    entry: unknown,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

/** Connection face this plugin needs. */
interface ConnectionLike {
  readonly fetch?: ConnectionFetchLike
}

/** Declared dependency: without the registry the plugin stays inactive. */
export const inject = ['workspaceRegistry']

/**
 * Mount the run table and its routes.
 * @param ctx - this plugin's context.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: RunScriptsConfig): void {
  // Kept in a cache directory: losing the ledger costs the ability to identify
  // older leftovers, never the ability to run anything.
  const bootId = randomUUID()
  const ledger: LedgerStore = openLedger(defaultLedgerDirectory())
  const probe = systemProcProbe()
  const runs = new RunManager(config, undefined, { ledger, probe, bootId })
  // Only the exit path is synchronous: a process that is already leaving cannot
  // wait, and SIGTERM is what lets a script cascade its own cleanup.
  const onExit = (): void => { runs.disposeSync() }
  process.once('exit', onExit)

  /** Drop this Host's finished ledger records after a clean shutdown. */
  const forgetCleanLedger = async (): Promise<void> => {
    try {
      const owned = (await ledger.readAll()).filter(entry => entry.hostPid === process.pid)
      if (owned.length === 0) return
      const pidsOf = (entry: typeof owned[number]): number[] =>
        [entry.root.pid, ...entry.tracked.map(identity => identity.pid)].filter(pid => pid > 1)
      const deadline = Date.now() + 500
      while (Date.now() < deadline && owned.some(entry => pidsOf(entry).some(pid => probe.isAlive(pid)))) {
        await new Promise<void>((resolve) => { setTimeout(resolve, 50) })
      }
      for (const entry of owned) {
        if (pidsOf(entry).every(pid => !probe.isAlive(pid))) await ledger.remove(entry.id)
      }
    } catch {
      /* best effort: a leftover record is still swept on the next startup */
    }
  }

  ctx.effect(() => async () => {
    process.removeListener('exit', onExit)
    await runs.dispose()
    await forgetCleanLedger()
  }, 'run-scripts: process cleanup')

  if (config.orphanPolicy !== 'off') {
    void ledger.prune(config.orphanRetentionHours * 60 * 60 * 1000).catch(() => {})
  }

  const orphans: OrphanServiceLike | undefined = config.orphanPolicy === 'off'
    ? undefined
    : createOrphanService({
      ledger,
      probe,
      bootId,
      hostPid: process.pid,
      retentionMs: config.orphanRetentionHours * 60 * 60 * 1000,
      graceMs: config.orphanGraceMs,
      activeRuns: () => ({ ids: runs.list().map(run => run.id), pids: runs.activePids() }),
    })

  // Crash fallback: clean shutdowns clear their own records and processes, so
  // only a killed Host reaches this sweep; verified leftovers are reaped.
  if (config.orphanPolicy === 'reap' && orphans !== undefined) {
    void (async () => {
      const list = await orphans.list()
      const ids = list.orphans.filter(entry => entry.verified).map(entry => entry.id)
      if (ids.length > 0) await orphans.reap(ids)
    })().catch(() => {})
  }

  const workspaces = (): readonly WorkspaceInfo[] => {
    const registry = ctx.get('workspaceRegistry') as WorkspaceRegistryLike | undefined
    if (registry === undefined) return []
    try {
      return registry.list().map(entry => ({
        id: entry.id,
        title: entry.title,
        path: registry.environments.mainDirectory(entry.defaultEnvironmentId),
      }))
    } catch {
      return []
    }
  }

  // A configuration write needs both the editor and this plugin's own Loader
  // row; without either the panel renders the values read-only.
  const editor = ctx.get('configEditor') as ConfigEditorLike | undefined
  const entry = (ctx as unknown as { fiber?: FiberLike }).fiber?.entry
  const saveConfig = editor !== undefined && entry !== undefined
    ? async (patch: Partial<RunScriptsConfig>): Promise<void> => {
      await editor.edit(entry, (current, inherited) => ({ ...inherited, ...current, ...patch }))
    }
    : undefined

  ctx.inject(['connection'], (scope) => {
    const connection = scope.get('connection') as ConnectionLike | undefined
    const fetch = connection?.fetch
    if (fetch === undefined) return
    scope.effect(
      () => registerRoutes({ config, runs, workspaces, fetch, saveConfig, orphans }),
      'run-scripts: routes',
    )
  })
}
