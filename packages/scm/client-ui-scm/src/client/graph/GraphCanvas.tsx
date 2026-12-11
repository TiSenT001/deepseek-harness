/** Graph canvas: the SVG plot of lanes, edges, commits, tips, and the workspace marker. */

import type { ReactNode } from 'react'
import type { Lane } from '../model.ts'
import type { TimelineLayout } from '../layout.ts'
import { authorColor, laneTipChipX } from '../layout.ts'
import type { Translate } from '../translate.ts'

/** One sync line between a local branch and its upstream. */
export interface SyncLink {
  readonly kind: 'pull' | 'push'
  readonly local: string
  readonly upstream: string
  readonly d: string
  readonly active: boolean
}

/** One create-branch link drawn from a base commit to the new lane tip. */
export interface BranchLink {
  readonly d: string
  readonly anchor: { readonly x: number; readonly y: number }
  readonly chipX: number
  readonly chipWidth: number
  readonly chipText: string
  readonly title: string
}

/** The latest ref operation highlighted independently of commit topology. */
export type GraphOperation =
  | { readonly kind: 'createBranch'; readonly name: string; readonly from: string | null }
  | { readonly kind: 'pull' | 'push'; readonly local: string; readonly upstream: string }
  | { readonly kind: 'merge'; readonly commit: string; readonly source: string }

/** Everything the plot needs: geometry, plot state, and callbacks. */
export interface GraphCanvasProps {
  readonly width: number
  readonly height: number
  readonly vertical: boolean
  readonly rowH: number
  readonly padX: number
  readonly padTop: number
  readonly padXConst: number
  readonly padYConst: number
  readonly localCount: number
  readonly lanes: readonly Lane[]
  readonly timeline: TimelineLayout | null
  readonly selected: string | null
  readonly selectedRow: number | null
  readonly selectedLaneIndex: number
  readonly incomingIds: ReadonlySet<string>
  readonly workspaceHead: string | null
  readonly recent: string | null
  readonly recentBranch: string | null
  readonly headsByCommit: ReadonlyMap<string, readonly string[]>
  readonly currentHeads: ReadonlySet<string>
  readonly syncLinks: readonly SyncLink[]
  readonly branchLink: BranchLink | null
  readonly graphOperation: GraphOperation | null
  readonly hoveredMergeX: number | null
  readonly hoverHead: string | null
  readonly arrowId: string
  readonly laneX: (lane: number) => number
  readonly laneY: (lane: number) => number
  readonly timeX: (time: number) => number
  readonly timeY: (time: number) => number
  readonly t: Translate
  readonly onSelectCommit: (id: string, lane: number) => void
  readonly onMenu: (point: { x: number; y: number; kind: 'branch' | 'commit'; key: string }) => void
  readonly onOpenCommit: (id: string) => void
  readonly onHoverHead: (id: string | null) => void
}

/**
 * Render the branch graph.
 * @param props - geometry, plot state, and the graph's callbacks.
 * @returns the SVG plot.
 */
export function GraphCanvas(props: GraphCanvasProps): ReactNode {
  const {
    width, height, vertical, rowH, padX, padTop, padXConst, padYConst, localCount,
    lanes, timeline, selected, selectedRow, selectedLaneIndex, incomingIds, workspaceHead, recent,
    recentBranch, headsByCommit, currentHeads, syncLinks, branchLink, graphOperation, hoveredMergeX,
    hoverHead, arrowId, laneX, laneY, timeX, timeY, t,
    onSelectCommit: selectInGraph,
    onMenu: setMenu,
    onOpenCommit: setSelected,
    onHoverHead: setHoverHead,
  } = props
  const PAD_X = padXConst
  const PAD_Y = padYConst
  const graphArrowId = arrowId
  const laneOfRow = (row: number): Lane | undefined => lanes[row]
  const setTab = (_tab: string): void => undefined
  return (
            <svg width={width} height={height} style={{ display: 'block' }}>
              <defs>
                <marker
                  id={graphArrowId}
                  viewBox="0 0 8 8"
                  refX={7}
                  refY={4}
                  markerWidth={8}
                  markerHeight={8}
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M 1 1 L 7 4 L 1 7 Z" fill="context-stroke" />
                </marker>
              </defs>
              {lanes.map((lane, index) => vertical
                ? (
                  <line
                    key={`lane${lane.key}`}
                    x1={laneX(index)}
                    x2={laneX(index)}
                    y1={padTop}
                    y2={height - PAD_Y}
                    stroke="var(--dsw-alias-border-l1)"
                    strokeWidth={1}
                    strokeDasharray={lane.remote ? '4 4' : undefined}
                    opacity={lane.remote ? 0.6 : 1}
                  />
                )
                : (
                  <line
                    key={`lane${lane.key}`}
                    x1={PAD_X}
                    x2={width - PAD_X}
                    y1={laneY(index)}
                    y2={laneY(index)}
                    stroke="var(--dsw-alias-border-l1)"
                    strokeWidth={1}
                    strokeDasharray={lane.remote ? '4 4' : undefined}
                    opacity={lane.remote ? 0.6 : 1}
                  />
                ))}
              {!vertical && localCount > 0 && localCount < lanes.length && (
                <line
                  x1={PAD_X}
                  x2={width - PAD_X}
                  y1={PAD_Y + localCount * rowH}
                  y2={PAD_Y + localCount * rowH}
                  stroke="var(--dsw-alias-border-l2)"
                  strokeDasharray="2 3"
                />
              )}
              {vertical && localCount > 0 && localCount < lanes.length && (() => {
                const step = laneX(1) - laneX(0)
                const x = laneX(localCount) - step / 2
                return (
                  <line
                    x1={x}
                    x2={x}
                    y1={padTop}
                    y2={height - PAD_Y}
                    stroke="var(--dsw-alias-border-l2)"
                    strokeDasharray="2 3"
                  />
                )
              })()}
              {timeline?.edges.map((edge, index) => {
              // Edges point from the older parent to the newer child.
                const parentX = vertical ? laneX(edge.toY) : timeX(edge.toX)
                const parentY = vertical ? timeY(edge.toX) : laneY(edge.toY)
                const childX = vertical ? laneX(edge.fromY) : timeX(edge.fromX)
                const childY = vertical ? timeY(edge.fromX) : laneY(edge.fromY)
                const dx = childX - parentX
                const dy = childY - parentY
                const length = Math.hypot(dx, dy)
                const arrowGap = Math.min(10, length / 2)
                const endX = childX - dx / length * arrowGap
                const endY = childY - dy / length * arrowGap
                const laneActive = selectedLaneIndex >= 0 && (edge.fromY === selectedLaneIndex || edge.toY === selectedLaneIndex)
                const active = laneActive || (selectedRow !== null && (edge.fromX === selectedRow || edge.toX === selectedRow))
                const child = timeline.nodes.find(node => node.x === edge.fromX && node.y === edge.fromY)
                const parent = timeline.nodes.find(node => node.x === edge.toX && node.y === edge.toY)
                const operated = edge.merge && graphOperation?.kind === 'merge'
                && child?.commit.id === graphOperation.commit && parent?.commit.id === graphOperation.source
                const hovered = edge.merge && ((hoveredMergeX !== null && edge.fromX === hoveredMergeX) || operated)
                const bend = Math.max((vertical ? parentY - childY : parentX - childX) / 2, 10)
                // An axial end segment keeps the arrow marker aligned with the timeline.
                const tangent = Math.min(6, length / 4)
                const curveEndX = vertical ? endX : endX - Math.sign(dx) * tangent
                const curveEndY = vertical ? endY - Math.sign(dy) * tangent : endY
                const edgeLane = laneOfRow(edge.fromY)
                const stroke = hovered || laneActive
                  ? 'var(--dsw-alias-brand-primary)'
                  : edgeLane === undefined ? 'var(--dsw-alias-border-l2)' : authorColor(edgeLane.key)
                return (
                  <path
                    key={`e${index}`}
                    data-graph-edge={edge.merge ? 'merge' : 'commit'}
                    data-merge-edge={edge.merge ? '' : undefined}
                    data-operation-edge={operated ? 'merge' : undefined}
                    data-selected-lane={laneActive ? lanes[selectedLaneIndex]?.key : undefined}
                    d={vertical
                      ? `M ${parentX} ${parentY} C ${parentX} ${parentY - bend}, ${curveEndX} ${curveEndY + bend}, ${curveEndX} ${curveEndY} L ${endX} ${endY}`
                      : `M ${parentX} ${parentY} C ${parentX - bend} ${parentY}, ${curveEndX + bend} ${curveEndY}, ${curveEndX} ${curveEndY} L ${endX} ${endY}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={operated ? 2.4 : hovered ? 2.2 : active ? 2.2 : edge.merge ? 1.8 : 1.6}
                    strokeLinecap="round"
                    markerEnd={`url(#${graphArrowId})`}
                    opacity={hovered || edge.merge || active ? 1 : 0.85}
                  />
                )
              })}
              {syncLinks.map(link => (
                <path
                  key={`${link.local}-${link.kind}`}
                  data-operation-edge={link.kind}
                  d={link.d}
                  fill="none"
                  stroke={link.kind === 'pull' ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-brand-primary)'}
                  strokeWidth={link.active ? 2.2 : 1.6}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  markerEnd={`url(#${graphArrowId})`}
                  opacity={link.active ? 1 : 0.8}
                >
                  <title>{t(link.kind === 'pull' ? 'graph.pull' : 'graph.push', { branch: link.local, upstream: link.upstream })}</title>
                </path>
              ))}
              {branchLink !== null && (
                <path
                  data-operation-edge="createBranch"
                  d={branchLink.d}
                  fill="none"
                  stroke="var(--dsw-alias-label-secondary)"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  markerEnd={`url(#${graphArrowId})`}
                  opacity={0.9}
                >
                  <title>{branchLink.title}</title>
                </path>
              )}
              {timeline?.nodes.map((node) => {
                const isSelected = node.commit.id === selected
                const x = vertical ? laneX(node.y) : timeX(node.x)
                const y = vertical ? timeY(node.x) : laneY(node.y)
                const lane = laneOfRow(node.y)
                const isIncoming = incomingIds.has(node.commit.id)
                const color = lane === undefined ? 'var(--dsw-alias-label-secondary)' : authorColor(lane.key)
                const headLabels = vertical ? undefined : headsByCommit.get(node.commit.id)
                const isTip = headLabels !== undefined
                const currentTip = isTip && currentHeads.has(node.commit.id)
                return (
                  <g
                    key={node.commit.id}
                    data-branch-head={isTip ? node.commit.id : undefined}
                    data-merge={node.commit.parents.length > 1 ? '' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => { selectInGraph(node.commit.id, node.y) }}
                    onMouseEnter={isTip || node.commit.parents.length > 1 ? () =>{  setHoverHead(node.commit.id) } : undefined}
                    onMouseLeave={isTip || node.commit.parents.length > 1 ? () =>{  setHoverHead(null) } : undefined}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setMenu({ x: event.clientX, y: event.clientY, kind: 'commit', key: node.commit.id })
                    }}
                  >
                    {isSelected && (vertical
                      ? <line x1={padX} x2={width - PAD_X} y1={y} y2={y} stroke="var(--dsw-alias-border-l2)" strokeDasharray="2 4" />
                      : <line x1={x} x2={x} y1={PAD_Y} y2={PAD_Y + timeline.lanes * rowH} stroke="var(--dsw-alias-border-l2)" strokeDasharray="2 4" />)}
                    <circle cx={x} cy={y} r={6.5} fill={authorColor(node.commit.email)} opacity={0.18} />
                    {isTip && (
                      <circle
                        cx={x}
                        cy={y}
                        r={8}
                        fill="none"
                        stroke={currentTip ? 'var(--dsw-alias-brand-primary)' : color}
                        strokeOpacity={currentTip ? 0.9 : 0.4}
                        strokeWidth={1.4}
                      />
                    )}
                    {recent === node.commit.id && (
                      <circle cx={x} cy={y} r={9.5} fill="none" stroke="var(--dsw-alias-brand-primary)" strokeWidth={1.6} />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={4.2}
                      fill={isIncoming ? 'var(--dsw-alias-bg-base)' : color}
                      stroke={isIncoming ? 'var(--dsw-alias-state-warn-primary)' : isSelected ? 'var(--dsw-alias-label-primary)' : color}
                      strokeWidth={isIncoming || isSelected ? 1.8 : 1}
                    />
                    <title>
                      {`${node.commit.short} ${node.commit.subject}\n${node.commit.author} 路 ${new Date(node.commit.time).toLocaleString()}`
                      + (headLabels === undefined ? '' : `\n${headLabels.join(', ')}`)
                      + (node.commit.parents.length > 1
                        ? `\n${t('graph.mergedFrom', { commits: node.commit.parents.slice(1).map(parent => parent.slice(0, 7)).join(', ') })}`
                        : '')}
                    </title>
                  </g>
                )
              })}
              {branchLink !== null && (
                <g data-branch-operation={recentBranch ?? undefined} style={{ pointerEvents: 'none' }}>
                  <title>{branchLink.title}</title>
                  <rect
                    x={branchLink.chipX}
                    y={branchLink.anchor.y - 9}
                    width={branchLink.chipWidth}
                    height={18}
                    rx={9}
                    fill="var(--dsw-alias-bg-layer-2)"
                    stroke="var(--dsw-alias-label-secondary)"
                  />
                  <text
                    x={vertical ? branchLink.anchor.x : branchLink.chipX + 7}
                    y={branchLink.anchor.y + 4}
                    fontSize={vertical ? 9 : 10}
                    textAnchor={vertical ? 'middle' : 'start'}
                    fill="var(--dsw-alias-label-primary)"
                  >
                    {branchLink.chipText}
                  </text>
                </g>
              )}
              {vertical ? null : (() => {
                if (hoverHead === null) return null
                const hovered = timeline?.nodes.find(node => node.commit.id === hoverHead)
                if (hovered === undefined || hovered.commit.parents.length < 2) return null
                if (lanes.some(lane => lane.head === hovered.commit.id)) return null
                const text = t('graph.mergedFrom', {
                  commits: hovered.commit.parents.slice(1).map((parent) => {
                    const head = lanes.find(lane => lane.head === parent)
                    if (head !== undefined) return head.label
                    const source = timeline?.nodes.find(node => node.commit.id === parent)
                    // Fall back to the lane the merged commit sits on, then to its short hash.
                    return (source === undefined ? undefined : laneOfRow(source.y)?.label) ?? parent.slice(0, 7)
                  }).join(', '),
                })
                const chipW = Math.ceil(text.length * 5.4 + 14)
                const x = laneTipChipX(timeX(hovered.x), chipW, width)
                const y = laneY(hovered.y) + 7
                return (
                  <g data-merge-tip style={{ pointerEvents: 'none' }}>
                    <rect x={x} y={y} width={chipW} height={16} rx={8} fill="var(--dsw-alias-bg-layer-2)" stroke="var(--dsw-alias-border-l1)" />
                    <text x={x + 7} y={y + 11} fontSize={9} fill="var(--dsw-alias-label-secondary)">{text}</text>
                  </g>
                )
              })()}
              {timeline?.nodes
                .filter(node => workspaceHead !== null && node.commit.id === workspaceHead)
                .map((node) => {
                  const x = vertical ? laneX(node.y) : timeX(node.x)
                  const y = vertical ? timeY(node.x) : laneY(node.y)
                  return (
                    <g
                      key="workspace-head"
                      data-workspace-head={node.commit.id}
                      style={{ cursor: 'pointer' }}
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelected(node.commit.id)
                        setTab('commit')
                      }}
                    >
                      <circle cx={x} cy={y} r={10} fill="none" stroke="var(--dsw-alias-state-success-primary)" strokeWidth={2} />
                      <title>{t('repo.workspace')} 路 {node.commit.short}</title>
                    </g>
                  )
                })}
            </svg>
  )
}