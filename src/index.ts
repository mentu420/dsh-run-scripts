/**
 * Host half: own the run table and register the browser-facing routes.
 *
 * The plugin is inert when the profile has no Workspace registry or no
 * connection fetch service: nothing throws, the browser half simply finds no
 * routes and reports that scanning is unavailable.
 */
import type { Context } from '@deepseek-ai/cordis'
import { Config, type RunScriptsConfig } from './config.ts'
import { registerRoutes, type ConnectionFetchLike, type WorkspaceInfo } from './routes.ts'
import { RunManager } from './runs.ts'

export { Config }
export type { RunScriptsConfig }

/** Registry face this plugin needs. */
interface WorkspaceRegistryLike {
  list(): readonly { readonly id: string; readonly title: string; readonly path: string }[]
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
  const runs = new RunManager(config)
  const onExit = (): void => { runs.dispose() }
  process.once('exit', onExit)
  ctx.effect(() => () => {
    process.removeListener('exit', onExit)
    runs.dispose()
  }, 'run-scripts: process cleanup')

  const workspaces = (): readonly WorkspaceInfo[] => {
    const registry = ctx.get('workspaceRegistry') as WorkspaceRegistryLike | undefined
    if (registry === undefined) return []
    try {
      return registry.list().map(entry => ({ id: entry.id, title: entry.title, path: entry.path }))
    } catch {
      return []
    }
  }

  ctx.inject(['connection'], (scope) => {
    const connection = scope.get('connection') as ConnectionLike | undefined
    const fetch = connection?.fetch
    if (fetch === undefined) return
    scope.effect(() => registerRoutes({ config, runs, workspaces, fetch }), 'run-scripts: routes')
  })
}