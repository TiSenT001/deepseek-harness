/** Fixed branch labels and date axis surrounding the scrolling commit plot. */

import type { ReactNode, RefObject } from 'react'
import type { BranchExplorerLane } from './BranchExplorer.tsx'
import {
  authorColor,
  HORIZONTAL_DATE_AXIS_HEIGHT,
  LANE_CHIP_LENGTH,
  LANE_CHIP_THICKNESS,
  timelineDateBands,
  timelineDateLabel,
  verticalLaneLabel,
  VERTICAL_LANE_HEADER_HEIGHT,
  verticalTimelineDateBands,
} from './layout.ts'
import type { TimelineNode } from './layout.ts'

interface LaneChromeProps {
  readonly lanes: readonly BranchExplorerLane[]
  readonly selectedKey: string | null
  readonly onSelect: (lane: BranchExplorerLane) => void
  readonly onMenu: (lane: BranchExplorerLane, point: { x: number; y: number }) => void
}

interface VerticalGraphHeaderProps extends LaneChromeProps {
  readonly contentRef: RefObject<HTMLDivElement | null>
  readonly width: number
  readonly laneX: (lane: number) => number
}

/** Fixed vertical-orientation branch names; the content follows horizontal plot scrolling. */
export function VerticalGraphHeader({
  contentRef, lanes, selectedKey, width, laneX, onSelect, onMenu,
}: VerticalGraphHeaderProps): ReactNode {
  return (
    <div
      data-vertical-lane-header
      style={{
        height: VERTICAL_LANE_HEADER_HEIGHT,
        flex: 'none',
        overflow: 'hidden',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)',
      }}
    >
      <div ref={contentRef} style={{ width, height: VERTICAL_LANE_HEADER_HEIGHT, willChange: 'transform' }}>
        <svg width={width} height={VERTICAL_LANE_HEADER_HEIGHT} style={{ display: 'block' }}>
          {lanes.map((lane, index) => {
            const selected = lane.key === selectedKey
            const label = verticalLaneLabel(lane.label)
            return (
              <g
                key={lane.key}
                data-vertical-lane-label={lane.key}
                style={{ cursor: 'pointer' }}
                onClick={() => { onSelect(lane) }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  onMenu(lane, { x: event.clientX, y: event.clientY })
                }}
              >
                <title>{lane.label}</title>
                <rect
                  x={laneX(index) - LANE_CHIP_THICKNESS / 2}
                  y={6}
                  width={LANE_CHIP_THICKNESS}
                  height={LANE_CHIP_LENGTH}
                  rx={6}
                  fill={selected || lane.current
                    ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-2))'
                    : 'var(--dsw-alias-bg-layer-2)'}
                  stroke={selected || lane.current ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)'}
                  strokeDasharray={lane.remote ? '3 3' : undefined}
                />
                <circle cx={laneX(index)} cy={13} r={3} fill={authorColor(lane.key)} />
                <text
                  transform={`translate(${laneX(index) + 3} ${LANE_CHIP_LENGTH}) rotate(-90)`}
                  fontSize={10}
                  textAnchor="start"
                  fill={selected || lane.current ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-primary)'}
                >
                  {label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

interface HorizontalGraphLabelsProps extends LaneChromeProps {
  readonly contentRef: RefObject<HTMLDivElement | null>
  readonly graphHeight: number
  readonly laneY: (lane: number) => number
}

/** Branch names pinned to the right edge of a horizontal plot. */
export function HorizontalGraphLabels({
  contentRef, lanes, selectedKey, graphHeight, laneY, onSelect, onMenu,
}: HorizontalGraphLabelsProps): ReactNode {
  const chipH = LANE_CHIP_THICKNESS
  return (
    <div
      data-horizontal-lane-labels
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: HORIZONTAL_DATE_AXIS_HEIGHT,
        width: 172,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      <div ref={contentRef} style={{ position: 'relative', height: graphHeight, willChange: 'transform' }}>
        {lanes.map((lane, index) => {
          const selected = lane.key === selectedKey
          return (
            <button
              key={lane.key}
              type="button"
              data-horizontal-lane-label={lane.key}
              title={lane.label}
              onClick={() => { onSelect(lane) }}
              onContextMenu={(event) => {
                event.preventDefault()
                onMenu(lane, { x: event.clientX, y: event.clientY })
              }}
              style={{
                position: 'absolute',
                top: laneY(index) - chipH / 2,
                right: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                width: LANE_CHIP_LENGTH,
                height: chipH,
                boxSizing: 'border-box',
                padding: '0 7px',
                border: `1px ${lane.remote ? 'dashed' : 'solid'} ${selected || lane.current ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)'}`,
                borderRadius: 6,
                background: selected || lane.current
                  ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-2))'
                  : 'var(--dsw-alias-bg-layer-2)',
                color: selected || lane.current ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-primary)',
                fontSize: 10,
                cursor: 'pointer',
                pointerEvents: 'auto',
                boxShadow: '0 1px 4px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent)',
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: lane.remote ? 1 : 3, background: authorColor(lane.key), flex: 'none' }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lane.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Fixed local-day bands below a horizontal plot. */
export function HorizontalGraphDateAxis({ contentRef, nodes, width, colW, padX }: {
  readonly contentRef: RefObject<HTMLDivElement | null>
  readonly nodes: readonly TimelineNode[]
  readonly width: number
  readonly colW: number
  readonly padX: number
}): ReactNode {
  const bands = timelineDateBands(nodes, colW, padX)
  return (
    <div
      data-horizontal-date-axis
      style={{
        height: HORIZONTAL_DATE_AXIS_HEIGHT,
        flex: 'none',
        overflow: 'hidden',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)',
      }}
    >
      <div ref={contentRef} style={{ width, height: HORIZONTAL_DATE_AXIS_HEIGHT, willChange: 'transform' }}>
        <svg width={width} height={HORIZONTAL_DATE_AXIS_HEIGHT} style={{ display: 'block' }}>
          {bands.map((band, index) => {
            const label = timelineDateLabel(band)
            return (
              <g key={`${band.key}:${index}`} data-date-band={band.key} data-date-tone={band.tone} aria-label={band.label}>
                <title>{band.label}</title>
                <rect
                  x={band.x}
                  y={0}
                  width={band.width}
                  height={HORIZONTAL_DATE_AXIS_HEIGHT}
                  fill={band.tone === 0 ? 'var(--dsw-alias-bg-layer-1)' : 'var(--dsw-alias-bg-layer-2)'}
                />
                <line x1={band.x} x2={band.x} y1={0} y2={HORIZONTAL_DATE_AXIS_HEIGHT} stroke="var(--dsw-alias-border-l1)" />
                {label.length > 0 && <text x={band.x + 8} y={19} fontSize={9} fill="var(--dsw-alias-label-secondary)">{label}</text>}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

/** Fixed local-day bands beside a vertical plot. */
export function VerticalGraphDateAxis({ contentRef, nodes, graphHeight, rowH, padX, padTop }: {
  readonly contentRef: RefObject<HTMLDivElement | null>
  readonly nodes: readonly TimelineNode[]
  readonly graphHeight: number
  readonly rowH: number
  readonly padX: number
  readonly padTop: number
}): ReactNode {
  const bands = verticalTimelineDateBands(nodes, rowH, padTop)
  return (
    <div
      data-vertical-date-axis
      style={{
        position: 'absolute',
        top: VERTICAL_LANE_HEADER_HEIGHT,
        bottom: 0,
        left: 0,
        width: padX,
        overflow: 'hidden',
        pointerEvents: 'none',
        borderRight: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)',
        zIndex: 2,
      }}
    >
      <div ref={contentRef} style={{ position: 'relative', width: padX, height: graphHeight, willChange: 'transform' }}>
        <svg width={padX} height={graphHeight} style={{ display: 'block' }}>
          {bands.map((band, index) => {
            const label = timelineDateLabel({ ...band, width: band.height })
            const labelY = band.y + band.height / 2
            return (
              <g key={`${band.key}:${index}`} data-date-band={band.key} data-date-tone={band.tone} aria-label={band.label}>
                <title>{band.label}</title>
                <rect
                  x={0}
                  y={band.y}
                  width={padX}
                  height={band.height}
                  fill={band.tone === 0 ? 'var(--dsw-alias-bg-layer-1)' : 'var(--dsw-alias-bg-layer-2)'}
                />
                <line x1={0} x2={padX} y1={band.y} y2={band.y} stroke="var(--dsw-alias-border-l1)" />
                {label.length > 0 && (
                  <text
                    transform={`translate(${padX - 12} ${labelY}) rotate(-90)`}
                    fontSize={9}
                    textAnchor="middle"
                    fill="var(--dsw-alias-label-secondary)"
                  >
                    {label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
