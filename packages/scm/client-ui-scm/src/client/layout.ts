/** Timeline layout of the commit graph: time on the X axis, branches as horizontal lanes. */

import type { ScmBlame, ScmBlameLine, ScmCommit } from '@deepseek-ai/dsh-scm/types'

/** One lane the caller wants plotted, anchored at a branch head. */
export interface TimelineLane {
  /** Stable identity of the lane, such as `refs/heads/main`. */
  readonly key: string
  /** Head commit object name the lane starts at. */
  readonly head: string
}

/** One commit placed on the timeline. */
export interface TimelineNode {
  readonly commit: ScmCommit
  /** Column, counting the loaded commits newest first. */
  readonly x: number
  /** Lane row. */
  readonly y: number
}

/** One parent link between two timeline positions. */
export interface TimelineEdge {
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  /** True for the extra parents of a merge commit, which merge another branch in. */
  readonly merge: boolean
}

/** Placed timeline of one commit list. */
export interface TimelineLayout {
  readonly nodes: readonly TimelineNode[]
  readonly edges: readonly TimelineEdge[]
  /** Number of commit columns. */
  readonly columns: number
  /** Number of lane rows used. */
  readonly lanes: number
}

/** Options that reshape the plotted history without touching the commit list. */
export interface TimelineOptions {
  /** Skip merge commits and connect their children straight to the merged history. */
  readonly hideMerges?: boolean
}

/**
 * Place the commits of one `log` listing on branch lanes.
 *
 * Each branch's first-parent chain reserves its lane before merged side
 * branches take free lanes, so an extra parent stays distinct from the first
 * parent and its merge link remains visible. A commit no lane reached inherits
 * the previous row's lane so the chain never jumps.
 * @param commits - commits newest first, as Git printed them.
 * @param lanes - lanes to plot, in display order.
 * @param options - history reshaping; hiding merges follows each merge's first parent.
 * @returns columns, rows, and parent links; a parent beyond the listing ends one column past it.
 */
export function layoutTimeline(
  commits: readonly ScmCommit[],
  lanes: readonly TimelineLane[],
  options: TimelineOptions = {},
): TimelineLayout {
  const byId = new Map(commits.map(commit => [commit.id, commit]))
  const hidden = (commit: ScmCommit | undefined): boolean =>
    options.hideMerges === true && commit !== undefined && commit.parents.length > 1
  /** First plotted ancestor reached through hidden merge commits. */
  const resolve = (id: string): string => {
    let current = id
    const seen = new Set<string>()
    while (!seen.has(current)) {
      seen.add(current)
      const commit = byId.get(current)
      if (!hidden(commit)) return current
      const first = commit?.parents[0]
      if (first === undefined) return current
      current = first
    }
    return current
  }

  const visible = commits.filter(commit => !hidden(commit))
  /** Reserve every branch's first-parent chain before placing merged side branches. */
  const reserved = new Map<string, number>()
  for (const [laneIndex, lane] of lanes.entries()) {
    let current = resolve(lane.head)
    const seen = new Set<string>()
    while (current.length > 0 && !reserved.has(current) && !seen.has(current)) {
      seen.add(current)
      reserved.set(current, laneIndex)
      const first = byId.get(current)?.parents[0]
      if (first === undefined) break
      current = resolve(first)
    }
  }

  const expected = new Map<string, number>()
  const occupied = new Set(reserved.values())
  const sideLane = (exclude: number): number => {
    let lane = 0
    while (lane === exclude || occupied.has(lane)) lane += 1
    occupied.add(lane)
    return lane
  }
  const placed = new Map<string, TimelineNode>()
  const nodes: TimelineNode[] = []
  let previous = 0
  for (const [x, commit] of visible.entries()) {
    let y = reserved.get(commit.id) ?? expected.get(commit.id)
    if (y === undefined) y = previous
    previous = y
    occupied.add(y)
    const node: TimelineNode = { commit, x, y }
    nodes.push(node)
    placed.set(commit.id, node)
    for (const [parentIndex, parent] of commit.parents.entries()) {
      const target = resolve(parent)
      if (reserved.has(target) || expected.has(target)) continue
      expected.set(target, parentIndex === 0 ? y : sideLane(y))
    }
  }
  const edges: TimelineEdge[] = []
  for (const node of nodes) {
    const linked = new Set<string>()
    for (const [parentIndex, parent] of node.commit.parents.entries()) {
      const targetId = resolve(parent)
      if (targetId === node.commit.id || linked.has(targetId)) continue
      linked.add(targetId)
      const target = placed.get(targetId)
      const merge = parentIndex > 0 && options.hideMerges !== true
      edges.push(target === undefined
        ? { fromX: node.x, fromY: node.y, toX: visible.length, toY: node.y, merge }
        : { fromX: node.x, fromY: node.y, toX: target.x, toY: target.y, merge })
    }
  }
  const laneCount = nodes.reduce((count, node) => Math.max(count, node.y + 1), Math.max(lanes.length, 1))
  return { nodes, edges, columns: visible.length, lanes: laneCount }
}

/**
 * Stable color of one lane.
 * @param lane - lane index.
 * @param offset - palette rotation, so consecutive graphs differ.
 * @returns a CSS color.
 */
export function laneColor(lane: number, offset = 0): string {
  return `hsl(${(lane * 67 + 197 + offset) % 360} 62% 55%)`
}

/**
 * Stable color of one author, derived from the email address.
 * @param email - author email.
 * @returns a CSS color.
 */
export function authorColor(email: string): string {
  let hash = 0
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) % 360
  }
  return `hsl(${hash} 58% 58%)`
}

/** One branch the explorer tree places, addressed by its lane key. */
export interface BranchTreeLeaf {
  /** Stable lane identity. */
  readonly key: string
  /** Branch name; `/` separates folders. */
  readonly label: string
  /** Whether the branch lives on a remote. */
  readonly remote: boolean
}

/** One flattened row of the branch explorer tree. */
export interface BranchTreeRow {
  /** Row kind: a scope or folder container, or one branch. */
  readonly kind: 'folder' | 'branch'
  /** Row identity; folder rows carry `folder:<scope>:<path>` and scope rows `scope:<scope>`. */
  readonly id: string
  /** Row text: the folder segment, the scope title, or the branch name. */
  readonly label: string
  /** Nesting level; 0 is a scope row. */
  readonly depth: number
  /** Lane key of a branch row; empty for a folder row. */
  readonly key: string
  /** Whether the row belongs to the remote scope. */
  readonly remote: boolean
  /** Folder rows: whether their subtree is hidden. */
  readonly collapsed: boolean
  /** Folder rows: number of branches inside the subtree. */
  readonly count: number
}

interface BranchTreeNode {
  readonly segment: string
  readonly path: string
  leaf?: BranchTreeLeaf
  readonly children: Map<string, BranchTreeNode>
}

/**
 * Place branch lanes in a two-level tree: one row per scope, then folders for
 * `/`-separated name segments, then the branches themselves. Branch order
 * follows the caller's lane order, so the current branch stays on top; folders
 * appear where their first branch does.
 * @param branches - lanes to place, in display order.
 * @param collapsed - ids of folders and scopes whose subtrees stay hidden.
 * @returns the visible rows, parents before children.
 */
export function branchTreeRows(
  branches: readonly BranchTreeLeaf[],
  collapsed: readonly string[],
): readonly BranchTreeRow[] {
  const hidden = new Set(collapsed)
  const rows: BranchTreeRow[] = []
  for (const remote of [false, true]) {
    const roots: BranchTreeNode[] = []
    for (const leaf of branches) {
      if (leaf.remote !== remote) continue
      let prefix = ''
      let parent: BranchTreeNode | undefined
      for (const segment of leaf.label.split('/')) {
        let node = parent === undefined
          ? roots.find(item => item.segment === segment)
          : parent.children.get(segment)
        if (node === undefined) {
          node = { segment, path: prefix.length === 0 ? segment : `${prefix}/${segment}`, children: new Map() }
          if (parent === undefined) roots.push(node)
          else parent.children.set(segment, node)
        }
        prefix = node.path
        parent = node
      }
      if (parent !== undefined) parent.leaf = leaf
    }
    if (roots.length === 0) continue
    const scope = remote ? 'remote' : 'local'
    const scopeId = `scope:${scope}`
    // A scope row doubles as the folder of its top-level segments.
    rows.push({
      kind: 'folder',
      id: scopeId,
      label: scope,
      depth: 0,
      key: '',
      remote,
      collapsed: hidden.has(scopeId),
      count: countLeaves({ segment: '', path: '', children: new Map(roots.map(node => [node.segment, node])) }),
    })
    if (hidden.has(scopeId)) continue
    appendRows(rows, roots, scope, remote, hidden, 1)
  }
  return rows
}

/**
 * Append one level of a branch tree.
 * @param rows - rows collected so far.
 * @param nodes - siblings at this level, in display order.
 * @param scope - `local` or `remote`, used to build folder ids.
 * @param remote - whether these branches are remote-tracking.
 * @param hidden - collapsed ids.
 * @param depth - nesting level of the siblings.
 */
function appendRows(
  rows: BranchTreeRow[],
  nodes: readonly BranchTreeNode[],
  scope: string,
  remote: boolean,
  hidden: ReadonlySet<string>,
  depth: number,
): void {
  for (const node of nodes) {
    if (node.leaf !== undefined) {
      rows.push({
        kind: 'branch',
        id: node.leaf.key,
        label: node.leaf.label,
        depth,
        key: node.leaf.key,
        remote,
        collapsed: false,
        count: 0,
      })
    }
    if (node.children.size === 0) continue
    const id = `folder:${scope}:${node.path}`
    const collapsed = hidden.has(id)
    rows.push({ kind: 'folder', id, label: node.segment, depth, key: '', remote, collapsed, count: countLeaves(node) })
    if (!collapsed) appendRows(rows, [...node.children.values()], scope, remote, hidden, depth + 1)
  }
}

/**
 * Count the branches under one tree node.
 * @param node - tree node to count.
 * @returns number of leaves in the subtree, including the node itself.
 */
function countLeaves(node: BranchTreeNode): number {
  let total = node.leaf === undefined ? 0 : 1
  for (const child of node.children.values()) total += countLeaves(child)
  return total
}

/** Consecutive lines one commit owns in an annotate view. */
export interface BlameGroup {
  /** Commit that last changed every line of the group. */
  readonly commit: string
  /** Abbreviated commit object name. */
  readonly short: string
  /** Author of that commit. */
  readonly author: string
  /** Author time in milliseconds. */
  readonly time: number
  /** Lines in file order. */
  readonly lines: readonly ScmBlameLine[]
}

/**
 * Collapse a blame listing into per-commit blocks of consecutive lines.
 * @param blame - attribution to group.
 * @returns groups in file order.
 */
export function blameGroups(blame: ScmBlame): readonly BlameGroup[] {
  const groups: { commit: string; short: string; author: string; time: number; lines: ScmBlameLine[] }[] = []
  for (const line of blame.lines) {
    const last = groups.length === 0 ? undefined : groups[groups.length - 1]
    if (last !== undefined && last.commit === line.commit) last.lines.push(line)
    else groups.push({ commit: line.commit, short: line.short, author: line.author, time: line.time, lines: [line] })
  }
  return groups
}

/** Pixel metrics of one rendered graph, in either orientation. */
export interface GraphGeometry {
  /** Height of one lane row (horizontal) or commit row (vertical). */
  readonly rowH: number
  /** Width of one commit column (horizontal only). */
  readonly colW: number
  /** Width of one branch lane column (vertical only). */
  readonly laneW: number
  /** Left margin: the scrolling date axis sits inside it in vertical mode. */
  readonly padX: number
  /** Top padding of the scrolling plot; the vertical lane header is outside it. */
  readonly padTop: number
  /** Total SVG width. */
  readonly width: number
  /** Total SVG height. */
  readonly height: number
  /** X center of one vertical lane. */
  readonly laneX: (lane: number) => number
  /** Y center of one horizontal lane. */
  readonly laneY: (lane: number) => number
  /** X of one commit on the horizontal time axis. */
  readonly timeX: (time: number) => number
  /** Y of one commit on the vertical time axis. */
  readonly timeY: (time: number) => number
}

/**
 * Measure the character budget of a lane header chip.
 * @param laneW - lane column width in pixels.
 * @returns the maximum number of characters the chip can show.
 */
export function laneChipChars(laneW: number): number {
  return Math.max(4, Math.floor((laneW - 10 - 12) / 5.4))
}

/**
 * Fit one lane label into its header chip.
 * @param label - full branch or lane name.
 * @param laneW - lane column width in pixels.
 * @returns the label, truncated with an ellipsis when it overflows the chip.
 */
export function laneChipLabel(label: string, laneW: number): string {
  return truncateLaneLabel(label, laneChipChars(laneW))
}

/** Truncate one lane label to a fixed character budget. */
function truncateLaneLabel(label: string, chars: number): string {
  return label.length > chars ? `${label.slice(0, chars - 1)}…` : label
}

/**
 * Measure the character budget of a vertical lane header chip.
 * @returns the maximum number of characters the fixed-length chip can show.
 */
export function verticalLaneChars(): number {
  return Math.max(4, Math.floor((LANE_CHIP_LENGTH - 16) / 5.8))
}

/**
 * Fit a vertical branch name into the fixed header without crossing into the plot.
 * @param label - full branch or lane name.
 * @returns the label, truncated with an ellipsis when it overflows the header height.
 */
export function verticalLaneLabel(label: string): string {
  return truncateLaneLabel(label, verticalLaneChars())
}

/** Text and fixed width of one horizontal branch-tip chip. */
export interface LaneTipChip {
  readonly text: string
  readonly width: number
}

/**
 * Label a branch tip with its name and abbreviated head, truncating the name
 * before the commit id so both remain recognizable in the horizontal graph.
 * @param label - full branch or lane name.
 * @param head - head commit object name.
 * @returns display text and the chip width, including horizontal padding.
 */
export function laneTipChip(label: string, head: string): LaneTipChip {
  const chars = Math.max(4, Math.floor((LANE_CHIP_LENGTH - 14) / 5.4) - 9)
  const text = `${truncateLaneLabel(label, chars)} · ${head.slice(0, 7)}`
  return { text, width: LANE_CHIP_LENGTH }
}

/**
 * Place a horizontal branch-tip chip beside its node without leaving the graph.
 * A tip near the right edge pulls its chip left instead of clipping the label.
 * @param nodeX - x of the branch head node.
 * @param chipWidth - chip width including horizontal padding.
 * @param graphWidth - total SVG width.
 * @returns the chip's left edge.
 */
export function laneTipChipX(nodeX: number, chipWidth: number, graphWidth: number): number {
  return Math.max(GRAPH_PAD_X / 2, Math.min(nodeX + 9, graphWidth - chipWidth - 9))
}

/** One consecutive run of commits from the same local calendar day. */
export interface TimelineDateBand {
  /** Local calendar date, formatted as YYYY-MM-DD. */
  readonly key: string
  /** Full localized date used by the band's accessible name and tooltip. */
  readonly label: string
  /** Left edge in graph coordinates. */
  readonly x: number
  /** Band width in graph coordinates. */
  readonly width: number
  /** Alternating background index. */
  readonly tone: number
}

/**
 * Group the horizontal time axis into consecutive local-day bands.
 * @param nodes - plotted commits, newest first.
 * @param colW - horizontal distance between commit columns.
 * @param padX - x of the first commit column.
 * @returns day bands covering each commit's column without overlapping.
 */
export function timelineDateBands(nodes: readonly TimelineNode[], colW: number, padX: number): readonly TimelineDateBand[] {
  const bands: { key: string; label: string; start: number; end: number }[] = []
  for (const node of nodes) {
    const date = new Date(node.commit.time)
    const key = localDateKey(date)
    const x = padX + node.x * colW
    const previous = bands[bands.length - 1]
    if (previous !== undefined && previous.key === key) previous.end = x + colW / 2
    else bands.push({ key, label: date.toLocaleDateString(), start: x - colW / 2, end: x + colW / 2 })
  }
  return bands.map((band, index) => ({
    key: band.key,
    label: band.label,
    x: Math.max(0, band.start),
    width: Math.max(0, band.end - Math.max(0, band.start)),
    tone: index % 2,
  }))
}

/** One consecutive run of commits from the same local day on a vertical time axis. */
export interface VerticalTimelineDateBand extends Omit<TimelineDateBand, 'x' | 'width'> {
  /** Top edge in graph coordinates. */
  readonly y: number
  /** Band height in graph coordinates. */
  readonly height: number
}

/**
 * Group the vertical time axis into consecutive local-day bands.
 * @param nodes - plotted commits, newest first.
 * @param rowH - vertical distance between commit rows.
 * @param padTop - top padding before the first commit row.
 * @returns day bands aligned with the vertical commit-node centers.
 */
export function verticalTimelineDateBands(
  nodes: readonly TimelineNode[],
  rowH: number,
  padTop: number,
): readonly VerticalTimelineDateBand[] {
  return timelineDateBands(nodes, rowH, padTop + rowH / 2).map(({ x, width, ...band }) => ({ ...band, y: x, height: width }))
}

/**
 * Fit a date into one time-axis band without crossing into its neighbor.
 * @param band - date band with its full reader-visible label and available pixel span.
 * @returns the full date, `MM-DD`, or `DD` that fits; empty when even the day is too wide.
 */
export function timelineDateLabel(band: Pick<TimelineDateBand, 'key' | 'label' | 'width'>): string {
  return [band.label, band.key.slice(5), band.key.slice(8)]
    .find(label => dateLabelWidth(label) + 16 <= band.width) ?? ''
}

/** Conservative 9px text width, including full-width characters in localized dates. */
function dateLabelWidth(label: string): number {
  let width = 0
  for (const character of label) width += character.charCodeAt(0) > 0xff ? 9 : 5
  return width
}

/** Format a date in the reader's local calendar, not UTC. */
function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Row width below which the branch pane floats over the graph instead of taking its own column. */
export const BRANCH_PANE_OVERLAY_WIDTH = 760

/**
 * Decide whether the branch pane should stop consuming row width.
 * The inline pane needs room for the commit graph and the open detail pane;
 * below that the pane floats so the graph keeps a usable width.
 * @param rowWidth - measured width of the branch and commit row, or 0 before measurement.
 * @returns true while the row is too narrow for an inline branch pane.
 */
export function branchPaneOverlays(rowWidth: number): boolean {
  return rowWidth > 0 && rowWidth < BRANCH_PANE_OVERLAY_WIDTH
}

const GRAPH_PAD_X = 24
const GRAPH_PAD_Y = 16
/** Fixed bottom date axis below a horizontal plot. */
export const HORIZONTAL_DATE_AXIS_HEIGHT = 30
/** Long dimension of every branch label chip, in pixels. */
export const LANE_CHIP_LENGTH = 156
/** Short dimension of every branch label chip, in pixels. */
export const LANE_CHIP_THICKNESS = 22
/** Fixed branch header above a vertical plot, including seven-pixel vertical margins. */
export const VERTICAL_LANE_HEADER_HEIGHT = LANE_CHIP_LENGTH + 14
// Right-edge labels live outside the SVG; this padding lets the oldest nodes scroll clear of them.
const GRAPH_CHIP = 184

/**
 * Find the horizontal lane nearest the graph viewport's vertical center.
 * @param options - scroll position, viewport height, lane count, and graph metrics.
 * @returns the lane index, or null when the graph has no lanes.
 */
export function laneAtViewportCenter(options: {
  readonly scrollTop: number
  readonly viewportHeight: number
  readonly lanes: number
  readonly rowH: number
  readonly padTop: number
}): number | null {
  if (options.lanes === 0) return null
  const center = options.scrollTop + options.viewportHeight / 2
  const index = Math.floor((center - options.padTop) / options.rowH)
  return Math.min(Math.max(index, 0), options.lanes - 1)
}

/**
 * Measure the scrolling commit plot. Horizontal mode plots time along X and
 * lanes along Y; vertical mode plots lanes as columns. Fixed branch labels and
 * both date axes are rendered outside this plot by the graph chrome.
 * @param options - orientation, zoom factor, lane count, and commit count.
 * @returns pixel metrics and the position functions the renderer consumes.
 */
export function graphGeometry(options: {
  readonly vertical: boolean
  readonly zoom: number
  readonly lanes: number
  readonly columns: number
}): GraphGeometry {
  const { vertical, zoom } = options
  const lanes = Math.max(options.lanes, 1)
  const columns = Math.max(options.columns, 1)
  const rowH = Math.max(Math.round(30 * zoom), 18)
  const colW = Math.max(Math.round(26 * zoom), 10)
  const laneW = Math.max(Math.round(64 * zoom), 48)
  const padX = vertical ? 64 : GRAPH_PAD_X
  const padTop = GRAPH_PAD_Y
  return {
    rowH,
    colW,
    laneW,
    padX,
    padTop,
    width: vertical ? padX + lanes * laneW + GRAPH_PAD_X : GRAPH_PAD_X * 2 + columns * colW + GRAPH_CHIP,
    height: padTop + (vertical ? columns : lanes) * rowH + GRAPH_PAD_Y,
    laneX: lane => padX + lane * laneW + laneW / 2,
    laneY: lane => GRAPH_PAD_Y + lane * rowH + rowH / 2,
    timeX: time => GRAPH_PAD_X + time * colW,
    timeY: time => padTop + time * rowH + rowH / 2,
  }
}
