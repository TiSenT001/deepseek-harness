/** Branch pane visibility: floating overlay on narrow rows, column on wide rows. */

import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { branchPaneOverlays } from '../layout.ts'

/** Visibility state of the branch pane. */
export interface BranchPaneState {
  /** Whether the pane floats over the graph instead of taking a column. */
  readonly floatingBranches: boolean
  /** Whether the floating pane is open. */
  readonly narrowBranchesOpen: boolean
  readonly setNarrowBranchesOpen: Dispatch<SetStateAction<boolean>>
  /** Whether the pane renders at all. */
  readonly branchesVisible: boolean
}

/**
 * Derive branch-pane visibility from the measured row width and the user's lane toggle.
 * @param rowWidth - measured width of the row hosting the pane.
 * @param lanesOpen - whether the user keeps the pane open.
 * @returns the float/open/visible state.
 */
export function useBranchPane(rowWidth: number, lanesOpen: boolean): BranchPaneState {
  const floatingBranches = branchPaneOverlays(rowWidth)
  /** Narrow rows start with the floating pane closed so it never hides the graph unasked. */
  const [narrowBranchesOpen, setNarrowBranchesOpen] = useState(false)
  const branchesVisible = lanesOpen && (!floatingBranches || narrowBranchesOpen)
  return { floatingBranches, narrowBranchesOpen, setNarrowBranchesOpen, branchesVisible }
}
