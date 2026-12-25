/**
 * Locate the canvas document a note's `pur.studio` image link names. The
 * exporter writes the canvas base name into `Pur画布/<canvas>.PurStudio`, but
 * canvases may live in subfolders; resolution prefers the same paths the Host
 * image resolver tries before falling back to the first matching file name.
 * @module dsh-obsidian-vault/client/ui/pur-canvas-link
 */
import type { TreeNodeDto } from '../../protocol.ts'
import type { PanesState } from './panes.ts'
import type { DocTab, TabHistory, TabsState } from './tabs.ts'

/** Folder generated canvas links name. */
const CANVAS_DIR = 'Pur画布'

/** Extension generated canvas links carry. */
const CANVAS_EXT = '.PurStudio'

/** Prefix of one link the exporter writes. */
const LINK_PREFIX = `${CANVAS_DIR}/`

/**
 * Build a resolver for generated note canvas links against one vault tree.
 * @param tree - explorer tree of the active vault.
 * @returns a function mapping a vault-relative target to the actual canvas
 *   path; other paths, and canvas names with no file in the tree, stay as given.
 */
export function createCanvasLinkResolver(tree: readonly TreeNodeDto[]): (path: string) => string {
  const paths = new Set<string>()
  const byName = new Map<string, string>()
  const walk = (nodes: readonly TreeNodeDto[]): void => {
    for (const node of nodes) {
      if (node.kind === 'dir') {
        walk(node.children ?? [])
        continue
      }
      paths.add(node.path)
      const name = baseNameOf(node.path)
      if (!byName.has(name)) byName.set(name, node.path)
    }
  }
  walk(tree)
  return (path: string): string => {
    const name = generatedCanvasName(path)
    if (name === null) return path
    if (paths.has(path)) return path
    if (paths.has(name)) return name
    return byName.get(name) ?? path
  }
}

/**
 * Rewrite one pane's tab paths and histories through a canvas-link resolver.
 * Tabs that resolve to the same document collapse to the first one; empty
 * new-tab pages stay distinct.
 * @param tabs - one pane's tabs.
 * @param resolve - path resolver from {@link createCanvasLinkResolver}.
 * @returns the same `tabs` object when every path already matches.
 */
export function resolveCanvasTabsLinks(tabs: TabsState, resolve: (path: string) => string): TabsState {
  let changed = false
  const items: DocTab[] = []
  const positions = new Map<string, number>()
  let active = -1
  for (let index = 0; index < tabs.items.length; index += 1) {
    const tab = tabs.items[index]!
    if (tab.path === '') {
      if (index === tabs.active) active = items.length
      items.push(tab)
      continue
    }
    const path = resolve(tab.path)
    const history = resolveTabHistory(tab.history, resolve)
    if (path !== tab.path || history !== tab.history) changed = true
    const existing = positions.get(path)
    if (existing !== undefined) {
      if (index === tabs.active) active = existing
      changed = true
      continue
    }
    positions.set(path, items.length)
    if (index === tabs.active) active = items.length
    items.push(path === tab.path && history === tab.history ? tab : { ...tab, path, history })
  }
  if (!changed) return tabs
  if (active === -1) active = Math.min(tabs.active, Math.max(0, items.length - 1))
  return { items, active: Math.min(Math.max(0, active), Math.max(0, items.length - 1)) }
}

/**
 * Rewrite every pane of a saved workspace through a canvas-link resolver.
 * @param state - restored or saved panes.
 * @param resolve - path resolver from {@link createCanvasLinkResolver}.
 * @returns the same state when no tab path changed.
 */
export function resolvePanesCanvasLinks(state: PanesState, resolve: (path: string) => string): PanesState {
  let changed = false
  const panes = state.panes.map((pane) => {
    const tabs = resolveCanvasTabsLinks(pane.tabs, resolve)
    if (tabs === pane.tabs) return pane
    changed = true
    return { ...pane, tabs }
  })
  return changed ? { ...state, panes } : state
}

/** The canvas base name in `Pur画布/<canvas>.PurStudio`, or null for other paths. */
function generatedCanvasName(path: string): string | null {
  if (!path.startsWith(LINK_PREFIX)) return null
  const name = path.slice(LINK_PREFIX.length)
  if (name.includes('/') || !name.endsWith(CANVAS_EXT) || name.length <= CANVAS_EXT.length) return null
  return name
}

/** The final path segment; tree paths always use forward slashes. */
function baseNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Map one tab history, collapsing consecutive duplicates created by resolution. */
function resolveTabHistory(history: TabHistory, resolve: (path: string) => string): TabHistory {
  let changed = false
  const items: string[] = []
  const positions: number[] = []
  for (let index = 0; index < history.items.length; index += 1) {
    const mapped = resolve(history.items[index]!)
    if (mapped !== history.items[index]) changed = true
    if (items[items.length - 1] === mapped) changed = true
    else items.push(mapped)
    positions.push(items.length - 1)
  }
  if (!changed) return history
  const index = history.index < 0 ? -1 : (positions[history.index] ?? items.length - 1)
  return { items, index }
}
