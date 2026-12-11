/** Graph link geometry: branch-creation links and sync lines between local branches and upstreams. */

import type { TimelineLayout } from '../layout.ts'
import { laneChipLabel, laneTipChip } from '../layout.ts'
import type { Lane } from '../model.ts'
import type { BranchLink, GraphOperation, SyncLink } from './GraphCanvas.tsx'
import type { Translate } from '../translate.ts'

/** One point in the commit graph's SVG coordinate system. */
export interface GraphPoint {
  readonly x: number
  readonly y: number
}

/** Placement helpers shared by the graph links. */
export interface GraphLinkGeometry {
  readonly vertical: boolean
  readonly laneW: number
  readonly laneX: (lane: number) => number
  readonly laneY: (lane: number) => number
  readonly timeX: (time: number) => number
  readonly timeY: (time: number) => number
}

/**
 * Draw a ref-operation line with visible clearance around both endpoints.
 * @param from - operation source.
 * @param to - operation destination.
 * @param startGap - preferred source clearance in pixels.
 * @param endGap - preferred arrow-tip clearance in pixels.
 * @returns a straight SVG path, or null when both points coincide.
 */
export function operationPath(from: GraphPoint, to: GraphPoint, startGap: number, endGap: number): string | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  const ux = dx / length
  const uy = dy / length
  const start = { x: from.x + ux * Math.min(startGap, length / 2), y: from.y + uy * Math.min(startGap, length / 2) }
  const end = { x: to.x - ux * Math.min(endGap, length / 2), y: to.y - uy * Math.min(endGap, length / 2) }
  return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
}

/**
 * Anchor of one lane tip in the plot.
 * @param geometry - placement helpers.
 * @param timeline - plotted history.
 * @param lane - lane whose tip is anchored.
 * @param index - lane row index.
 * @param head - commit the lane points at.
 * @returns the anchor point, or null when the head is not plotted.
 */
export function laneAnchor(
  geometry: GraphLinkGeometry,
  timeline: TimelineLayout | null,
  lane: Lane,
  index: number,
  head = lane.head,
): GraphPoint | null {
  const tip = timeline?.nodes.find(node => node.commit.id === head)
  if (tip === undefined) return null
  return geometry.vertical
    ? { x: geometry.laneX(index), y: geometry.timeY(tip.x) }
    : { x: geometry.timeX(tip.x), y: geometry.laneY(index) }
}

/**
 * Build the create-branch link the graph highlights after a branch is created.
 * @param args - operation, lanes, history, geometry, and locale lookup.
 * @returns the link, or null when the operation is not a fresh branch.
 */
export function buildBranchLink(args: {
  readonly operation: GraphOperation | null
  readonly lanes: readonly Lane[]
  readonly timeline: TimelineLayout | null
  readonly geometry: GraphLinkGeometry
  readonly t: Translate
}): BranchLink | null {
  const { operation, lanes, timeline, geometry, t } = args
  if (operation?.kind !== 'createBranch') return null
  const baseId = operation.from
  if (baseId === null) return null
  const laneIndex = lanes.findIndex(lane => !lane.remote && lane.label === operation.name)
  const lane = lanes[laneIndex]
  const base = timeline?.nodes.find(node => node.commit.id === baseId)
  if (lane === undefined || base === undefined) return null
  const anchor = laneAnchor(geometry, timeline, lane, laneIndex, baseId)
  if (anchor === null) return null
  const from = geometry.vertical
    ? { x: geometry.laneX(base.y), y: geometry.timeY(base.x) }
    : { x: geometry.timeX(base.x), y: geometry.laneY(base.y) }
  const to = geometry.vertical ? anchor : { x: anchor.x + 10, y: anchor.y }
  const d = operationPath(from, to, 8, 10)
  if (d === null) return null
  const chip = laneTipChip(operation.name, baseId)
  return {
    d,
    anchor,
    chipX: geometry.vertical ? anchor.x - (geometry.laneW - 10) / 2 : anchor.x + 10,
    chipWidth: geometry.vertical ? geometry.laneW - 10 : chip.width,
    chipText: geometry.vertical ? laneChipLabel(operation.name, geometry.laneW) : chip.text,
    title: t('graph.createdBranch', { branch: operation.name, commit: baseId.slice(0, 7) }),
  }
}

/**
 * Build the sync lines between local branches and their upstreams.
 * @param args - lanes, recent operation, history, and geometry.
 * @returns one dashed line per pending direction.
 */
export function buildSyncLinks(args: {
  readonly lanes: readonly Lane[]
  readonly operation: GraphOperation | null
  readonly timeline: TimelineLayout | null
  readonly geometry: GraphLinkGeometry
}): readonly SyncLink[] {
  const { lanes, operation, timeline, geometry } = args
  return lanes.flatMap((lane, localIndex) => {
    if (lane.remote) return []
    const recent = (operation?.kind === 'pull' || operation?.kind === 'push')
      && operation.local === lane.label ? operation : null
    const upstream = recent?.upstream ?? lane.branch?.upstream
    if (upstream === null || upstream === undefined || (!lane.current && recent === null)) return []
    const remoteIndex = lanes.findIndex(candidate => candidate.remote && candidate.label === upstream)
    const remote = lanes[remoteIndex]
    if (remote === undefined) return []
    const localPoint = laneAnchor(geometry, timeline, lane, localIndex)
    const remotePoint = laneAnchor(geometry, timeline, remote, remoteIndex)
    if (localPoint === null || remotePoint === null) return []
    const kinds: ('pull' | 'push')[] = []
    if (lane.behind > 0 || recent?.kind === 'pull') kinds.push('pull')
    if (lane.ahead > 0 || recent?.kind === 'push') kinds.push('push')
    return kinds.flatMap((kind) => {
      const source = kind === 'pull' ? remotePoint : localPoint
      const target = kind === 'pull' ? localPoint : remotePoint
      const dx = target.x - source.x
      const dy = target.y - source.y
      const length = Math.hypot(dx, dy)
      if (length === 0) return []
      const offset = kinds.length === 1 ? 0 : kind === 'pull' ? 4 : -4
      const ox = -dy / length * offset
      const oy = dx / length * offset
      const from = { x: source.x + ox, y: source.y + oy }
      const to = { x: target.x + ox, y: target.y + oy }
      const d = operationPath(from, to, 10, 10)
      return d === null ? [] : [{ kind, local: lane.label, upstream, d, active: recent?.kind === kind }]
    })
  })
}
