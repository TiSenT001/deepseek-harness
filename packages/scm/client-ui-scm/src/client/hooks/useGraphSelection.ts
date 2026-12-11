/** Graph selection: reveal a commit, select a lane, and select a commit from the plot. */

import type { Dispatch, RefObject, SetStateAction } from 'react'
import type { TimelineLayout } from '../layout.ts'
import type { Lane } from '../model.ts'
import type { ScmTab } from './useSelection.ts'

/** Everything graph selection reads. */
export interface GraphSelectionOptions {
  readonly timeline: TimelineLayout | null
  readonly graphRef: RefObject<HTMLDivElement>
  readonly vertical: boolean
  readonly laneX: (lane: number) => number
  readonly laneY: (lane: number) => number
  readonly timeX: (time: number) => number
  readonly timeY: (time: number) => number
  readonly lanes: readonly Lane[]
  readonly tab: ScmTab
  readonly floatingBranches: boolean
  readonly setLaneKey: Dispatch<SetStateAction<string | null>>
  readonly setSelected: Dispatch<SetStateAction<string | null>>
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly setNarrowBranchesOpen: Dispatch<SetStateAction<boolean>>
}

/** Entries the graph and branch tree call. */
export interface GraphSelectionState {
  readonly revealCommit: (id: string) => void
  readonly selectLane: (lane: Lane) => void
  readonly selectInGraph: (id: string, laneIndex: number) => void
}

/**
 * Own graph selection and scrolling.
 * @param options - plot geometry and the selection state sinks.
 * @returns the selection entries.
 */
export function useGraphSelection(options: GraphSelectionOptions): GraphSelectionState {
  const {
    timeline, graphRef, vertical, laneX, laneY, timeX, timeY, lanes, tab, floatingBranches, setLaneKey, setSelected,
    setTab, setNarrowBranchesOpen,
  } = options

  /**
   * Center the graph on one commit, for picks made outside the graph.
   * @param id - commit object name.
   */
  const revealCommit = (id: string): void => {
    const node = timeline?.nodes.find(item => item.commit.id === id)
    const element = graphRef.current
    if (node === undefined || element === null) return
    element.scrollTo({
      left: Math.max(0, (vertical ? laneX(node.y) : timeX(node.x)) - element.clientWidth / 2),
      top: Math.max(0, (vertical ? timeY(node.x) : laneY(node.y)) - element.clientHeight / 2),
      behavior: 'smooth',
    })
  }

  /** Select one branch, reveal its head, and dismiss a floating explorer. */
  const selectLane = (lane: Lane): void => {
    setLaneKey(lane.key)
    setSelected(lane.head)
    revealCommit(lane.head)
    if (floatingBranches) setNarrowBranchesOpen(false)
  }

  /**
   * Select a commit from the graph: highlight its branch in the tree and keep
   * the changesets list open so both views stay linked.
   * @param id - commit object name.
   * @param laneIndex - lane row the node sits on.
   */
  const selectInGraph = (id: string, laneIndex: number): void => {
    setSelected(id)
    const lane = lanes[laneIndex]
    if (lane !== undefined) setLaneKey(lane.key)
    if (tab !== 'changesets') setTab('commit')
  }

  return { revealCommit, selectLane, selectInGraph }
}
