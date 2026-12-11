/** Graph stage: the scrolling plot plus its headers, date axes, lane labels, and pan/zoom input. */

import type { MutableRefObject, ReactNode, RefObject } from 'react'
import type { Lane } from '../model.ts'
import type { TimelineLayout } from '../layout.ts'
import { laneAtViewportCenter } from '../layout.ts'
import { GraphCanvas } from './GraphCanvas.tsx'
import type { BranchLink, GraphOperation, SyncLink } from './GraphCanvas.tsx'
import { HorizontalGraphDateAxis, HorizontalGraphLabels, VerticalGraphDateAxis, VerticalGraphHeader } from '../GraphChrome.tsx'
import type { Translate } from '../translate.ts'

/** A context-menu request anchored at a viewport point. */
export interface MenuPoint {
  readonly x: number
  readonly y: number
  readonly kind: 'branch' | 'commit'
  readonly key: string
}

/** Everything the graph stage renders and the input it forwards. */
export interface GraphStageProps {
  readonly t: Translate
  readonly vertical: boolean
  readonly detailMax: boolean
  readonly lanes: readonly Lane[]
  readonly laneKey: string | null
  readonly width: number
  readonly height: number
  readonly rowH: number
  readonly colW: number
  readonly padX: number
  readonly padTop: number
  readonly padXConst: number
  readonly padYConst: number
  readonly localCount: number
  readonly laneX: (lane: number) => number
  readonly laneY: (lane: number) => number
  readonly timeX: (time: number) => number
  readonly timeY: (time: number) => number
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
  readonly graphArrowId: string
  readonly selectLane: (lane: Lane) => void
  readonly selectInGraph: (id: string, laneIndex: number) => void
  readonly onOpenCommit: (id: string) => void
  readonly onMenu: (point: MenuPoint) => void
  readonly onHoverHead: (id: string | null) => void
  readonly setViewportLaneKey: (key: string | null) => void
  readonly graphRef: RefObject<HTMLDivElement>
  readonly verticalHeaderContentRef: RefObject<HTMLDivElement>
  readonly verticalDateContentRef: RefObject<HTMLDivElement>
  readonly horizontalDateContentRef: RefObject<HTMLDivElement>
  readonly horizontalLaneContentRef: RefObject<HTMLDivElement>
  readonly drag: MutableRefObject<{ x: number; y: number; left: number; top: number; captured: boolean } | null>
}

/**
 * Render the graph stage.
 * @param props - plot geometry, data, refs, and the input callbacks.
 * @returns the stage.
 */
export function GraphStage(props: GraphStageProps): ReactNode {
  const {
    t, vertical, detailMax, lanes, laneKey, width, height, rowH, colW, padX, padTop, padXConst, padYConst, localCount,
    laneX, laneY, timeX, timeY, timeline, selected, selectedRow, selectedLaneIndex, incomingIds, workspaceHead, recent,
    recentBranch, headsByCommit, currentHeads, syncLinks, branchLink, graphOperation, hoveredMergeX, hoverHead, graphArrowId,
    selectLane, selectInGraph, onOpenCommit, onMenu: setMenu, onHoverHead: setHoverHead, setViewportLaneKey,
    graphRef, verticalHeaderContentRef, verticalDateContentRef, horizontalDateContentRef, horizontalLaneContentRef, drag,
  } = props
  const PAD_X = padXConst
  const PAD_Y = padYConst
  return (
        <div
          data-graph-shell
          style={{
            position: 'relative',
            display: detailMax ? 'none' : 'flex',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {vertical && (
            <VerticalGraphHeader
              contentRef={verticalHeaderContentRef}
              lanes={lanes}
              selectedKey={laneKey}
              width={width}
              laneX={laneX}
              onSelect={selectLane}
              onMenu={(lane, point) =>{  setMenu({ ...point, kind: 'branch', key: lane.key }) }}
            />
          )}
          <div
            ref={graphRef}
            data-commit-graph
            onScroll={(event) => {
              const graph = event.currentTarget
              if (verticalHeaderContentRef.current !== null) {
                verticalHeaderContentRef.current.style.transform = `translateX(${-graph.scrollLeft}px)`
              }
              if (verticalDateContentRef.current !== null) {
                verticalDateContentRef.current.style.transform = `translateY(${-graph.scrollTop}px)`
              }
              if (horizontalDateContentRef.current !== null) {
                horizontalDateContentRef.current.style.transform = `translateX(${-graph.scrollLeft}px)`
              }
              if (horizontalLaneContentRef.current !== null) {
                horizontalLaneContentRef.current.style.transform = `translateY(${-graph.scrollTop}px)`
              }
              if (vertical) return
              const index = laneAtViewportCenter({
                scrollTop: graph.scrollTop,
                viewportHeight: graph.clientHeight,
                lanes: timeline?.lanes ?? lanes.length,
                rowH,
                padTop,
              })
              setViewportLaneKey(index === null ? null : lanes[index]?.key ?? null)
            }}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: 'auto',
              cursor: 'grab',
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.preventDefault()
              drag.current = {
                x: event.clientX,
                y: event.clientY,
                left: event.currentTarget.scrollLeft,
                top: event.currentTarget.scrollTop,
                captured: false,
              }
            }}
            onPointerMove={(event) => {
              const state = drag.current
              if (state === null) return
              const dx = event.clientX - state.x
              const dy = event.clientY - state.y
              if (!state.captured) {
              // Below the threshold the press stays a click: node selection must still fire.
                if (Math.abs(dx) + Math.abs(dy) < 4) return
                state.captured = true
                event.currentTarget.setPointerCapture(event.pointerId)
              }
              event.currentTarget.scrollLeft = state.left - dx
              event.currentTarget.scrollTop = state.top - dy
            }}
            onPointerUp={() => { drag.current = null }}
            onPointerCancel={() => { drag.current = null }}
            onPointerLeave={() => { drag.current = null }}
            onMouseLeave={() =>{  setHoverHead(null) }}
          >
            <GraphCanvas
              width={width}
              height={height}
              vertical={vertical}
              rowH={rowH}
              padX={padX}
              padTop={padTop}
              padXConst={PAD_X}
              padYConst={PAD_Y}
              localCount={localCount}
              lanes={lanes}
              timeline={timeline}
              selected={selected}
              selectedRow={selectedRow}
              selectedLaneIndex={selectedLaneIndex}
              incomingIds={incomingIds}
              workspaceHead={workspaceHead}
              recent={recent}
              recentBranch={recentBranch}
              headsByCommit={headsByCommit}
              currentHeads={currentHeads}
              syncLinks={syncLinks}
              branchLink={branchLink}
              graphOperation={graphOperation}
              hoveredMergeX={hoveredMergeX}
              hoverHead={hoverHead}
              arrowId={graphArrowId}
              laneX={laneX}
              laneY={laneY}
              timeX={timeX}
              timeY={timeY}
              t={t}
              onSelectCommit={selectInGraph}
              onMenu={setMenu}
              onOpenCommit={onOpenCommit}
              onHoverHead={setHoverHead}
            />
          </div>
          {vertical && (
            <VerticalGraphDateAxis
              contentRef={verticalDateContentRef}
              nodes={timeline?.nodes ?? []}
              graphHeight={height}
              rowH={rowH}
              padX={padX}
              padTop={padTop}
            />
          )}
          {!vertical && (
            <HorizontalGraphDateAxis
              contentRef={horizontalDateContentRef}
              nodes={timeline?.nodes ?? []}
              width={width}
              colW={colW}
              padX={PAD_X}
            />
          )}
          {!vertical && (
            <HorizontalGraphLabels
              contentRef={horizontalLaneContentRef}
              lanes={lanes}
              selectedKey={laneKey}
              graphHeight={height}
              laneY={laneY}
              onSelect={selectLane}
              onMenu={(lane, point) =>{  setMenu({ ...point, kind: 'branch', key: lane.key }) }}
            />
          )}
        </div>
  )
}