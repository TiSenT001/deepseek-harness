import type { JSX } from 'react'
/**
 * Main-bundle lazy boundary for optional workspace tools. The implementations
 * live in `client.tools.js` and arrive through the module loader.
 * @module dsh-obsidian-vault/client/ui/lazy-tools
 */
import { lazy, Suspense, type ComponentType } from 'react'
import type { PrintDialogProps } from './PrintDialog.tsx'
import type { PluginPanelProps } from './plugins/PluginPanel.tsx'

interface ToolsChunk {
  readonly PrintDialog: ComponentType<PrintDialogProps>
  readonly PluginPanel: ComponentType<PluginPanelProps>
}

interface AsyncRequire {
  readonly async?: (specifier: string) => Promise<unknown>
}

interface RequireHost {
  readonly __OV_REQUIRE__?: AsyncRequire
}

let pending: Promise<ToolsChunk> | undefined

/** Load the optional tools chunk once. */
function loadToolsChunk(): Promise<ToolsChunk> {
  if (pending !== undefined) return pending
  const asynchronous = (globalThis as typeof globalThis & RequireHost).__OV_REQUIRE__?.async
  if (asynchronous === undefined) return Promise.reject(new Error('Tools chunk loader is unavailable'))
  pending = asynchronous('./client.tools.js').then((module) => module as ToolsChunk)
  return pending
}

const LazyPrintDialog = lazy(async () => {
  const module = await loadToolsChunk()
  return { default: module.PrintDialog }
})

const LazyPluginPanel = lazy(async () => {
  const module = await loadToolsChunk()
  return { default: module.PluginPanel }
})

/**
 * Render the print dialog, loading the optional tools chunk on first use.
 * @param props - dialog props.
 */
export function PrintDialogLazy(props: PrintDialogProps): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyPrintDialog {...props} />
    </Suspense>
  )
}

/**
 * Render the plugin inventory, loading the optional tools chunk on first use.
 * @param props - panel props.
 */
export function PluginPanelLazy(props: PluginPanelProps): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyPluginPanel {...props} />
    </Suspense>
  )
}
