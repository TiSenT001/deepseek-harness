/**
 * Docked-column responsiveness, measured against the workspace's own box so the
 * same page adapts both as the main panel and inside the right Sidebar: at or
 * below the rail breakpoint the rail becomes a drawer, and at or below the tree
 * breakpoint so does the explorer.
 * @module dsh-obsidian-vault/client/ui/useResponsivePanes
 */
import { useLayoutEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'

const RAIL_BREAKPOINT = 1100
const TREE_BREAKPOINT = 860

/** Drawer state for both docked columns. */
export interface ResponsivePanes {
  readonly railNarrow: boolean
  readonly treeNarrow: boolean
  readonly treeOpen: boolean
  readonly railOpen: boolean
  readonly setTreeOpen: Dispatch<SetStateAction<boolean>>
  readonly setRailOpen: Dispatch<SetStateAction<boolean>>
}

/** Docked-column open state restored from the workspace record. */
export interface ResponsivePaneMemory {
  /** Whether the explorer column was open when the record was written. */
  readonly treeOpen?: boolean
  /** Whether the right rail was open when the record was written. */
  readonly railOpen?: boolean
}

/**
 * Follow the two breakpoints on the workspace box and keep each pane open while
 * it is docked. Falling back to the viewport width covers a hidden mount and
 * environments without ResizeObserver.
 * @param containerRef - element whose width drives the breakpoints.
 * @param remembered - open state from the workspace record; docked columns
 *   start in that state, while narrow drawers still start closed.
 * @returns the drawer flags and the open setters.
 */
export function useResponsivePanes(
  containerRef?: RefObject<HTMLElement | null>,
  remembered?: ResponsivePaneMemory,
): ResponsivePanes {
  const [railNarrow, setRailNarrow] = useState(false)
  const [treeNarrow, setTreeNarrow] = useState(false)
  const [treeOpen, setTreeOpen] = useState(remembered?.treeOpen ?? true)
  const [railOpen, setRailOpen] = useState(remembered?.railOpen ?? true)

  useLayoutEffect(() => {
    let lastRail: boolean | undefined
    let lastTree: boolean | undefined
    const measure = (): void => {
      const element = containerRef?.current
      const width = element !== null && element !== undefined && element.clientWidth > 0
        ? element.clientWidth
        : window.innerWidth
      const nextRail = width <= RAIL_BREAKPOINT
      const nextTree = width <= TREE_BREAKPOINT
      if (nextRail !== lastRail) {
        const first = lastRail === undefined
        lastRail = nextRail
        setRailNarrow(nextRail)
        setRailOpen(nextRail ? false : first ? remembered?.railOpen ?? true : true)
      }
      if (nextTree !== lastTree) {
        const first = lastTree === undefined
        lastTree = nextTree
        setTreeNarrow(nextTree)
        setTreeOpen(nextTree ? false : first ? remembered?.treeOpen ?? true : true)
      }
    }
    measure()
    const element = containerRef?.current
    let observer: ResizeObserver | undefined
    if (element !== null && element !== undefined && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(element)
    } else {
      window.addEventListener('resize', measure)
    }
    return () => {
      observer?.disconnect()
      if (observer === undefined) window.removeEventListener('resize', measure)
    }
  }, [containerRef, remembered])

  return { railNarrow, treeNarrow, treeOpen, railOpen, setTreeOpen, setRailOpen }
}
