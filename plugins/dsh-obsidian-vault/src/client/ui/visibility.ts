/**
 * Whether an element is actually on screen. A collapsed DSH Sidebar keeps its
 * pane laid out and translated while setting `visibility: hidden`, so a
 * non-empty client-rect list alone would treat a hidden vault as visible.
 * @module dsh-obsidian-vault/client/ui/visibility
 */

/**
 * Check whether an element participates in rendering and can be seen.
 * @param element - candidate root element, or no element.
 * @returns false when the element is missing, detached, has no boxes, or is
 * hidden by its own or an inherited visibility/display rule.
 */
export function isElementVisible(element: HTMLElement | null | undefined): boolean {
  if (element === null || element === undefined || !element.isConnected) return false
  if (element.getClientRects().length === 0) return false
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return true
  const style = window.getComputedStyle(element)
  return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse'
}
