/**
 * One-shot handoff from the compact Sidebar reader to the main vault panel.
 * The request survives a not-yet-mounted main panel in localStorage and uses
 * an in-window event when that panel is already mounted.
 * @module dsh-obsidian-vault/client/ui/vaultRequest
 */

const STORAGE_KEY = 'dsh.obsidian.open-main-path'
const REQUEST_EVENT = 'dsh-obsidian:open-main-path'

/**
 * Ask the main vault panel to open one path.
 * @param path - vault-relative Markdown path.
 */
export function requestMainPath(path: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, path)
  } catch {
    // A disabled localStorage still has the in-window event below.
  }
  window.dispatchEvent(new CustomEvent(REQUEST_EVENT, { detail: path }))
}

/**
 * Read and clear the pending path from a fresh main-panel mount.
 * @returns the requested path, when one is pending.
 */
export function takeRequestedMainPath(): string | undefined {
  try {
    const path = window.localStorage.getItem(STORAGE_KEY) ?? undefined
    if (path !== undefined) window.localStorage.removeItem(STORAGE_KEY)
    return path
  } catch {
    return undefined
  }
}

/**
 * Subscribe to requests made while the main panel is already mounted.
 * @param handler - open the requested path.
 * @returns the disposer.
 */
export function onMainPathRequested(handler: (path: string) => void): () => void {
  const listener = (event: Event): void => {
    const path = (event as CustomEvent<string>).detail
    if (typeof path !== 'string' || path.length === 0) return
    takeRequestedMainPath()
    handler(path)
  }
  window.addEventListener(REQUEST_EVENT, listener)
  return () => window.removeEventListener(REQUEST_EVENT, listener)
}
