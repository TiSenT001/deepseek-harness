/** 图谱画布：canvas、指针/滚轮事件、悬停标签与展开提示。 */
import { useEffect, useRef, type RefObject } from 'react'

export interface GraphCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement>
  wrapRef: RefObject<HTMLDivElement>
  nodes: number
  edges: number
  zoomLabel: number
  selectedId: string | null
  hoveredId: string | null
  hoverPoint: { x: number; y: number } | null
  expanding: string | null
  /** 画布右下角操作提示 */
  hint: string
  /** 屏幕坐标 → 节点 id */
  hitTestAt: (x: number, y: number) => string | null
  onPan: (dx: number, dy: number) => void
  onHover: (id: string | null, point: { x: number; y: number } | null) => void
  onPick: (id: string) => void
  onWheel: (point: { x: number; y: number }, factor: number) => void
}

/**
 * 渲染图谱画布与交互层。
 * @param props - 画布引用、数据与事件回调
 * @returns 画布容器
 */
export function GraphCanvas(props: GraphCanvasProps): JSX.Element {
  const {
    canvasRef, wrapRef, nodes, edges, zoomLabel, selectedId, hoveredId, hoverPoint,
    expanding, hint, hitTestAt, onPan, onHover, onPick, onWheel,
  } = props
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  // 滚轮缩放需要非 passive 监听才能 preventDefault
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const handler = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      onWheel(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        Math.pow(1.0015, -event.deltaY),
      )
    }
    canvas.addEventListener('wheel', handler, { passive: false })
    return () => canvas.removeEventListener('wheel', handler)
  }, [canvasRef, onWheel])

  return (
    <div className="bc-graph-canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="bc-graph-canvas"
        data-nodes={nodes}
        data-edges={edges}
        data-zoom={zoomLabel.toFixed(2)}
        data-selected={selectedId ?? ''}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          dragRef.current = { x: event.clientX, y: event.clientY, moved: false }
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current
          const canvas = event.currentTarget
          if (drag !== null) {
            const dx = event.clientX - drag.x
            const dy = event.clientY - drag.y
            if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
            drag.x = event.clientX
            drag.y = event.clientY
            onPan(dx, dy)
            return
          }
          const rect = canvas.getBoundingClientRect()
          const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
          const hit = hitTestAt(point.x, point.y)
          onHover(hit, hit === null ? null : point)
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current
          dragRef.current = null
          if (drag === null || drag.moved) return
          const rect = event.currentTarget.getBoundingClientRect()
          const hit = hitTestAt(event.clientX - rect.left, event.clientY - rect.top)
          if (hit !== null) onPick(hit)
        }}
        onPointerLeave={() => onHover(null, null)}
      />
      {expanding !== null && <div className="bc-graph-expanding">正在展开 {expanding}…</div>}
      {hoveredId !== null && hoverPoint !== null && (
        <div className="bc-graph-tooltip" style={{ left: hoverPoint.x + 12, top: hoverPoint.y + 12 }}>
          {hoveredId}
        </div>
      )}
      <div className="bc-graph-hint">{hint}</div>
    </div>
  )
}
