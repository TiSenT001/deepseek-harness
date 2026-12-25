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

/**
 * Follow the two breakpoints on the workspace box and keep each pane open while
 * it is docked. Falling back to the viewport width covers a hidden mount and
 * environments without ResizeObserver.
 * @param containerRef - element whose width drives the breakpoints.
 * @returns the drawer flags and the open setters.
 */
export function useResponsivePanes(containerRef?: RefObject<HTMLElement | null>): ResponsivePanes {
  const [railNarrow, setRailNarrow] = useState(false)
  const [treeNarrow, setTreeNarrow] = useState(false)
  const [treeOpen, setTreeOpen] = useState(true)
  const [railOpen, setRailOpen] = useState(true)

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
        lastRail = nextRail
        setRailNarrow(nextRail)
        setRailOpen(!nextRail)
      }
      if (nextTree !== lastTree) {
        lastTree = nextTree
        setTreeNarrow(nextTree)
        setTreeOpen(!nextTree)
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
  }, [containerRef])

  return { railNarrow, treeNarrow, treeOpen, railOpen, setTreeOpen, setRailOpen }
}
