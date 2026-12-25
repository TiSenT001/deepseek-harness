/**
 * Last opened page in the vault workspace. Persisted so reopening the
 * knowledge base (or reloading the page) lands on the note, canvas, or graph
 * view the user left. One record per vault root, because switching vaults must
 * not carry a foreign path across.
 * @module dsh-obsidian-vault/client/ui/viewMemory
 */
import { request } from '../api.ts'
import type { SavedTab, SavedWorkspace } from './panes.ts'

/** Reading area the user left open. */
export type RememberedView = 'note' | 'graph'

/** One named workspace layout, mirroring the Obsidian Workspaces core plugin. */
export interface WorkspaceLayout {
  /** User-chosen name; unique per vault. */
  readonly name: string
  /** Pane and tab arrangement. */
  readonly workspace: SavedWorkspace
  /** Reading area the layout opens. */
  readonly view: RememberedView
  /** Right-rail panel id. */
  readonly rail: string
  /** Epoch milliseconds, used to show the newest layouts first. */
  readonly savedAt: number
}

/** What the workspace restores on the next mount. */
export interface ViewMemory {
  /** Vault root the record belongs to; empty until the first status report. */
  readonly root?: string
  /** Path of the active tab, if one was open. */
  readonly path?: string
  /** Reading area: the note itself or the graph. */
  readonly view?: RememberedView
  /** Right-rail panel. */
  readonly rail?: string
  /** Whether the explorer column is open, when the record was written while docked. */
  readonly explorerOpen?: boolean
  /** Whether the right rail column is open, when the record was written while docked. */
  readonly railOpen?: boolean
  /** Every pane and tab, so a restart keeps the whole workspace. */
  readonly workspace?: SavedWorkspace
  /** Most recently opened documents, newest first. */
  readonly recent?: readonly string[]
  /** Named layouts the user saved for this vault. */
  readonly layouts?: readonly WorkspaceLayout[]
}

/** localStorage key holding the JSON record. */
export const VIEW_MEMORY_KEY = 'ov.view.last.v1'

/** Bounds for records read from storage or the Host. */
const MAX_PANES = 8
const MAX_TABS = 50
const MAX_PATH = 4096
const MAX_RAIL = 64
const MAX_LAYOUTS = 20
const MAX_NAME = 60

/**
 * Validate a persisted workspace record.
 * @param value - untrusted value from storage or the Host.
 * @returns the record, or undefined when it cannot be trusted.
 */
function sanitizeWorkspace(value: unknown): SavedWorkspace | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const input = value as { readonly panes?: unknown; readonly activePane?: unknown; readonly direction?: unknown }
  if (!Array.isArray(input.panes) || input.panes.length === 0 || input.panes.length > MAX_PANES) return undefined
  if (input.direction !== 'row' && input.direction !== 'column') return undefined
  const panes = []
  for (const paneValue of input.panes) {
    if (paneValue === null || typeof paneValue !== 'object') return undefined
    const pane = paneValue as { readonly tabs?: unknown; readonly active?: unknown; readonly size?: unknown }
    if (!Array.isArray(pane.tabs) || pane.tabs.length > MAX_TABS) return undefined
    if (typeof pane.active !== 'number' || typeof pane.size !== 'number') return undefined
    const tabs: SavedTab[] = []
    for (const tabValue of pane.tabs) {
      if (tabValue === null || typeof tabValue !== 'object') return undefined
      const tab = tabValue as { readonly path?: unknown; readonly preview?: unknown; readonly empty?: unknown }
      if (typeof tab.path !== 'string' || tab.path.length > MAX_PATH) return undefined
      if (tab.path.length === 0) {
        // Only the explicit new-tab placeholder may have no path.
        if (tab.empty !== true) return undefined
        tabs.push({ path: '', empty: true })
        continue
      }
      tabs.push({ path: tab.path, ...(tab.preview === true ? { preview: true } : {}) })
    }
    panes.push({ tabs, active: pane.active, size: pane.size })
  }
  if (typeof input.activePane !== 'number') return undefined
  return { panes, activePane: input.activePane, direction: input.direction }
}

/**
 * Read the stored record.
 * @param raw - stored JSON, or null when absent.
 * @returns the record, or undefined when missing or unreadable.
 */
/**
 * Validate the recent list.
 * @param value - untrusted value from storage or the Host.
 * @returns at most 20 non-empty paths.
 */
function sanitizeRecent(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const paths = value
    .filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= MAX_PATH)
    .slice(0, 20)
  return paths.length === 0 ? undefined : paths
}

/**
 * Validate saved layouts. A layout whose workspace cannot be trusted is
 * dropped on its own, not the whole record.
 * @param value - untrusted value from storage or the Host.
 * @returns at most 20 layouts with unique names.
 */
export function sanitizeLayouts(value: unknown): readonly WorkspaceLayout[] | undefined {
  if (!Array.isArray(value)) return undefined
  const layouts: WorkspaceLayout[] = []
  const seen = new Set<string>()
  for (const layoutValue of value) {
    if (layoutValue === null || typeof layoutValue !== 'object') continue
    const layout = layoutValue as {
      readonly name?: unknown
      readonly workspace?: unknown
      readonly view?: unknown
      readonly rail?: unknown
      readonly savedAt?: unknown
    }
    if (typeof layout.name !== 'string') continue
    const name = layout.name.trim()
    if (name.length === 0 || name.length > MAX_NAME || seen.has(name)) continue
    if (layout.view !== 'note' && layout.view !== 'graph') continue
    if (typeof layout.rail !== 'string' || layout.rail.length > MAX_RAIL) continue
    if (typeof layout.savedAt !== 'number' || !Number.isFinite(layout.savedAt)) continue
    const workspace = sanitizeWorkspace(layout.workspace)
    if (workspace === undefined) continue
    seen.add(name)
    layouts.push({ name, workspace, view: layout.view, rail: layout.rail, savedAt: layout.savedAt })
    if (layouts.length >= MAX_LAYOUTS) break
  }
  return layouts.length === 0 ? undefined : layouts
}

export function parseViewMemory(raw: string | null): ViewMemory | undefined {
  if (raw === null) return undefined
  try {
    const parsed = JSON.parse(raw) as { readonly root?: unknown; readonly path?: unknown; readonly view?: unknown; readonly rail?: unknown; readonly explorerOpen?: unknown; readonly railOpen?: unknown; readonly workspace?: unknown; readonly recent?: unknown; readonly layouts?: unknown }
    const workspace = sanitizeWorkspace(parsed.workspace)
    const recent = sanitizeRecent(parsed.recent)
    const layouts = sanitizeLayouts(parsed.layouts)
    const memory: ViewMemory = {
      ...(typeof parsed.root === 'string' ? { root: parsed.root } : {}),
      ...(typeof parsed.path === 'string' && parsed.path.length > 0 ? { path: parsed.path } : {}),
      ...(parsed.view === 'graph' || parsed.view === 'note' ? { view: parsed.view } : {}),
      ...(typeof parsed.rail === 'string' ? { rail: parsed.rail } : {}),
      ...(typeof parsed.explorerOpen === 'boolean' ? { explorerOpen: parsed.explorerOpen } : {}),
      ...(typeof parsed.railOpen === 'boolean' ? { railOpen: parsed.railOpen } : {}),
      ...(workspace === undefined ? {} : { workspace }),
      ...(recent === undefined ? {} : { recent }),
      ...(layouts === undefined ? {} : { layouts }),
    }
    return memory
  } catch {
    // A truncated or hand-edited entry just means "open the first paint state".
    return undefined
  }
}

/**
 * Serialize a record for storage.
 * @param memory - current view state.
 * @returns the JSON string.
 */
export function serializeViewMemory(memory: ViewMemory): string {
  return JSON.stringify({
    ...(memory.root === undefined ? {} : { root: memory.root }),
    ...(memory.path === undefined ? {} : { path: memory.path }),
    ...(memory.view === undefined ? {} : { view: memory.view }),
    ...(memory.rail === undefined ? {} : { rail: memory.rail }),
    ...(memory.explorerOpen === undefined ? {} : { explorerOpen: memory.explorerOpen }),
    ...(memory.railOpen === undefined ? {} : { railOpen: memory.railOpen }),
    ...(memory.workspace === undefined ? {} : { workspace: memory.workspace }),
    ...(memory.recent === undefined ? {} : { recent: memory.recent }),
    ...(memory.layouts === undefined ? {} : { layouts: memory.layouts }),
  })
}

/**
 * Read the stored record; storage failures fall back to no record.
 * @returns the record, or undefined.
 */
export function readViewMemory(): ViewMemory | undefined {
  try {
    return parseViewMemory(window.localStorage.getItem(VIEW_MEMORY_KEY))
  } catch {
    // Private mode or a blocked store: start from the first paint state.
    return undefined
  }
}

/**
 * Persist a record; a failed write keeps the current session working.
 * @param memory - current view state.
 */
export function writeViewMemory(memory: ViewMemory): void {
  try {
    window.localStorage.setItem(VIEW_MEMORY_KEY, serializeViewMemory(memory))
  } catch {
    // Nothing to retry: the next change tries again.
  }
}

/**
 * Read the durable copy from the Host. localStorage is per browser profile, so
 * the Host copy lets another browser or cleared site data find the page again.
 * @param root - absolute vault root.
 * @returns the record, or undefined when absent or unreachable.
 */
export async function readHostViewMemory(root: string): Promise<ViewMemory | undefined> {
  try {
    const body = await request<{ readonly memory?: unknown }>(`view-memory?root=${encodeURIComponent(root)}`)
    if (body.memory === null || body.memory === undefined) return undefined
    return parseViewMemory(JSON.stringify(body.memory))
  } catch {
    return undefined
  }
}

/**
 * Persist the durable copy. Failures stay silent: the local copy still works
 * for this browser.
 * @param root - absolute vault root.
 * @param memory - current view state.
 */
export function writeHostViewMemory(root: string, memory: ViewMemory): void {
  void request('view-memory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ root, memory }),
  }).catch(() => undefined)
}
