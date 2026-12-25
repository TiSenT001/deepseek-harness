/**
 * Page-wide keyboard shortcuts: the quick switcher, full-text search, the
 * command palette, Escape, and history navigation.
 * @module dsh-obsidian-vault/client/ui/useVaultShortcuts
 */
import { useEffect } from 'react'

/** A mutable element ref, matching React's `useRef` result. */
export interface VaultShortcutRoot {
  readonly current: HTMLElement | null
}

/** Input for {@link useVaultShortcuts}. */
export interface VaultShortcutInput {
  /** Root of this workspace page; absent falls back to the window-wide behaviour. */
  readonly root?: VaultShortcutRoot | undefined
  /** Ctrl/Cmd+O: open the file quick switcher, or close it when already open. */
  readonly onToggleQuick: () => void
  /** Ctrl/Cmd+F: open full-text search. */
  readonly onSearch: () => void
  /** Ctrl/Cmd+P: open the palette in command mode. */
  readonly onCommands: () => void
  /** Ctrl/Cmd+T: open the switcher in new-tab mode. */
  readonly onNewTab: () => void
  /** Ctrl+Tab / Ctrl+Shift+Tab: cycle the active pane's tabs. */
  readonly onNextTab: () => void
  readonly onPrevTab: () => void
  /** Escape: close every transient surface. */
  readonly onEscape: () => void
  /** Alt+Left. */
  readonly onBack: () => void
  /** Alt+Right. */
  readonly onForward: () => void
}

/**
 * Visible workspace roots sharing the window: the main knowledge-base panel
 * and a right Sidebar instance can both be mounted for the same document tree.
 * @returns the roots that currently occupy layout boxes.
 */
function visibleWorkspaceRoots(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-ov-root="true"]'))
    .filter(element => element.getClientRects().length > 0)
}

/**
 * Root the last pointer press landed in, so a page with no focusable click
 * target (blank reading area, canvas background) still claims its shortcuts
 * after the click. `null` means the press landed outside every workspace.
 */
let lastPointerRoot: HTMLElement | null = null

/**
 * Find which visible workspace, if any, contains a pointer target.
 * @param target - pointer event target.
 * @returns the workspace root, or null outside every workspace.
 */
function pointerWorkspaceRoot(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Node)) return null
  return visibleWorkspaceRoots().find(element => element.contains(target)) ?? null
}

/**
 * Whether a focused control expects its own keyboard handling: text fields
 * and anything inside a dialog or menu layer.
 * @param element - the focused element.
 * @returns true when workspace shortcuts must stay out of the way.
 */
function ownsTextInput(element: Element): boolean {
  const tag = element.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (element instanceof HTMLElement && element.isContentEditable) return true
  return element.closest('[role="dialog"], [role="menu"]') !== null
}

/**
 * Decide whether this workspace page owns a window-level shortcut.
 *
 * A page containing the focused element owns it. A page inside the right
 * Sidebar never acts while focus is elsewhere (the chat or a dialog), because
 * the pinned workspace stays mounted behind the conversation. The main page
 * still acts when focus rests on the document body of the only visible
 * workspace, which is its historical behaviour after clicking blank chrome.
 * @param root - this workspace's root element.
 * @param active - the focused element.
 * @returns true when this page should run the shortcut.
 */
function ownsShortcut(root: HTMLElement, active: Element | null): boolean {
  if (!root.isConnected || root.getClientRects().length === 0) return false
  const roots = visibleWorkspaceRoots()
  if (active !== null) {
    const focusedRoot = roots.find(candidate => candidate.contains(active))
    if (focusedRoot !== undefined) return focusedRoot === root
    if (ownsTextInput(active)) return false
  }
  if (lastPointerRoot !== null && roots.includes(lastPointerRoot)) return lastPointerRoot === root
  if (root.closest('[data-sidebar-right-session]') !== null) return false
  return roots.length <= 1
}

/**
 * Install the page shortcuts on `window`.
 * @param input - the commands each shortcut runs.
 */
export function useVaultShortcuts({
  root, onToggleQuick, onSearch, onCommands, onNewTab, onNextTab, onPrevTab, onEscape, onBack, onForward,
}: VaultShortcutInput): void {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      lastPointerRoot = pointerWorkspaceRoot(event.target)
    }
    const onKey = (event: KeyboardEvent): void => {
      const element = root?.current ?? null
      if (element !== null && !ownsShortcut(element, document.activeElement)) return
      const accel = event.ctrlKey || event.metaKey
      if (accel && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        onToggleQuick()
        return
      }
      if (accel && event.key.toLowerCase() === 't') {
        event.preventDefault()
        onNewTab()
        return
      }
      if (accel && event.key === 'Tab') {
        event.preventDefault()
        if (event.shiftKey) onPrevTab()
        else onNextTab()
        return
      }
      if (accel && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        onSearch()
        return
      }
      if (accel && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        onCommands()
        return
      }
      if (event.key === 'Escape') {
        onEscape()
        return
      }
      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault()
        onBack()
        return
      }
      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault()
        onForward()
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKey)
      if (lastPointerRoot === (root?.current ?? null)) lastPointerRoot = null
    }
  }, [onBack, onCommands, onEscape, onForward, onNewTab, onNextTab, onPrevTab, onSearch, onToggleQuick, root])
}
