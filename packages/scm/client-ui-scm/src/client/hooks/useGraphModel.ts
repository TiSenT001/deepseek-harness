/** Plotted lanes, the timeline layout, and the hovered merge column. */

import { useMemo } from 'react'
import type { ScmSnapshot } from '@deepseek-ai/dsh-scm/types'
import { buildLanes } from '../model.ts'
import type { Lane } from '../model.ts'
import { layoutTimeline } from '../layout.ts'
import type { TimelineLane, TimelineLayout } from '../layout.ts'

/** Everything the graph model reads. */
export interface GraphModelOptions {
  readonly data: ScmSnapshot | null
  readonly recentBranch: string | null
  readonly laneScope: 'all' | 'local' | 'remote'
  readonly filter: string
  readonly hideMerges: boolean
  readonly hoverHead: string | null
}

/** Values the graph and menus plot. */
export interface GraphModelState {
  readonly lanes: readonly Lane[]
  readonly timeline: TimelineLayout | null
  readonly hoveredMergeX: number | null
}

/**
 * Build the plotted lanes, their timeline, and the hovered merge column.
 * @param options - snapshot, scope, filter, and hover state.
 * @returns the graph model.
 */
export function useGraphModel(options: GraphModelOptions): GraphModelState {
  const { data, recentBranch, laneScope, filter, hideMerges, hoverHead } = options

  const lanes = useMemo<readonly Lane[]>(() => {
    if (data === null) return []
    const built = buildLanes(data, recentBranch)
    const scoped = laneScope === 'all'
      ? built
      : built.filter(lane => laneScope === 'remote' ? lane.branch?.remote === true : lane.branch?.remote !== true)
    const query = filter.trim().toLowerCase()
    const visible = query.length === 0 ? scoped : scoped.filter(lane => lane.label.toLowerCase().includes(query))
    return [
      ...visible.filter(lane => lane.branch?.remote !== true),
      ...visible.filter(lane => lane.branch?.remote === true),
    ]
  }, [data, recentBranch, laneScope, filter])

  const timeline = useMemo(() => {
    if (data === null) return null
    return layoutTimeline(
      data.commits,
      lanes.map((lane): TimelineLane => ({ key: lane.key, head: lane.head })),
      { hideMerges },
    )
  }, [data, lanes, hideMerges])

  /** Column of the hovered merge commit, used to light up the branches it pulled in. */
  const hoveredMergeX = useMemo(() => {
    if (hoverHead === null) return null
    const node = timeline?.nodes.find(entry => entry.commit.id === hoverHead)
    return node !== undefined && node.commit.parents.length > 1 ? node.x : null
  }, [hoverHead, timeline])

  return { lanes, timeline, hoveredMergeX }
}
