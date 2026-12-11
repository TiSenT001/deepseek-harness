/** 趋势图交互状态：序列、可见窗口、缩放/拖拽/悬停。 */
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { parseTs } from '../time.ts'
import { smoothAreaPath, smoothPath } from '../smooth.ts'
import { CHART_H, CHART_W, PAD, clampView, type ViewWindow } from './chartMath.ts'
import type { MetricSpec } from '../metrics.ts'
import type { MetricPoint } from '../types.ts'

/** 绘制趋势图所需的全部状态与事件。 */
export interface TrendChartState {
  total: number
  view: ViewWindow
  visible: MetricPointSeriesPoint[]
  count: number
  min: number
  max: number
  xAt: (index: number) => number
  yAt: (value: number) => number
  line: string
  area: string
  zoomed: boolean
  hover: number | null
  setHover: (index: number | null) => void
  chartRef: React.RefObject<HTMLDivElement | null>
  handleMove: (event: MouseEvent<HTMLDivElement>) => void
  handlePointerDown: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerMove: (event: PointerEvent<HTMLDivElement>) => void
  handlePointerUp: () => void
  resetZoom: () => void
}

/** 时间序列里的一个点。 */
export interface MetricPointSeriesPoint {
  ts: string
  value: number
}

/**
 * 管理趋势图状态。
 * @param metric - 指标定义
 * @param points - 全部采样点（升序）
 * @param days - 时间窗口天数
 * @returns 图表状态与事件
 */
export function useTrendChart(metric: MetricSpec, points: MetricPoint[], days: number): TrendChartState {
  const [hover, setHover] = useState<number | null>(null)
  const [zoom, setZoom] = useState<ViewWindow | null>(null)
  const chartRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ x: number; start: number; end: number } | null>(null)

  const series = useMemo(() => {
    const cutoff = Date.now() - days * 86400000
    return points
      .map((point) => ({ ts: point.ts, value: point[metric.key] }))
      .filter((point): point is MetricPointSeriesPoint =>
        point.value !== null && Number.isFinite(parseTs(point.ts)) && parseTs(point.ts) >= cutoff)
  }, [points, days, metric.key])

  const total = series.length
  const view = zoom === null ? { start: 0, end: Math.max(0, total - 1) } : clampView(zoom.start, zoom.end, total)
  const visible = total === 0 ? [] : series.slice(view.start, view.end + 1)
  const count = visible.length

  const values = visible.map((point) => point.value)
  const min = count > 0 ? Math.min(...values) : 0
  const max = count > 0 ? Math.max(...values) : 0
  const span = max - min || 1
  const xAt = (index: number): number => (count <= 1 ? CHART_W / 2 : (index / (count - 1)) * CHART_W)
  const yAt = (value: number): number => CHART_H - PAD - ((value - min) / span) * (CHART_H - PAD * 2)
  const plotPoints = visible.map((point, index) => ({ x: xAt(index), y: yAt(point.value) }))
  const line = smoothPath(plotPoints)
  const area = smoothAreaPath(plotPoints, CHART_H)
  const zoomed = zoom !== null && (view.end - view.start + 1) < total

  // 滚轮缩放：以光标为中心收放可见窗口（原生监听才能 preventDefault）
  useEffect(() => {
    const element = chartRef.current
    if (element === null) return
    const handleWheel = (event: WheelEvent): void => {
      if (total < 3) return
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
      const currentCount = view.end - view.start + 1
      const factor = event.deltaY > 0 ? 1.3 : 1 / 1.3
      const nextCount = Math.max(2, Math.min(total, Math.round(currentCount * factor)))
      if (nextCount >= total) {
        setZoom(null)
        return
      }
      const cursorIndex = view.start + ratio * (currentCount - 1)
      const start = Math.round(cursorIndex - ratio * (nextCount - 1))
      setZoom(clampView(start, start + nextCount - 1, total))
    }
    element.addEventListener('wheel', handleWheel, { passive: false })
    return () => element.removeEventListener('wheel', handleWheel)
  }, [total, view.start, view.end])

  // 切窗口/换指标时重置缩放和悬停，避免窗口对不上
  useEffect(() => {
    setZoom(null)
    setHover(null)
  }, [days, metric.key])

  const handleMove = (event: MouseEvent<HTMLDivElement>): void => {
    if (count === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    setHover(Math.round(ratio * (count - 1)))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (total < 3) return
    dragRef.current = { x: event.clientX, start: view.start, end: view.end }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag === null) return
    const rect = chartRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    const size = drag.end - drag.start + 1
    const shift = Math.round(((drag.x - event.clientX) / rect.width) * size)
    const start = Math.max(0, Math.min(total - size, drag.start + shift))
    setZoom(start === 0 && size >= total ? null : clampView(start, start + size - 1, total))
  }

  const handlePointerUp = (): void => {
    dragRef.current = null
  }

  const resetZoom = (): void => {
    setZoom(null)
    setHover(null)
  }

  return {
    total, view, visible, count, min, max, xAt, yAt, line, area, zoomed, hover, setHover,
    chartRef, handleMove, handlePointerDown, handlePointerMove, handlePointerUp, resetZoom,
  }
}
