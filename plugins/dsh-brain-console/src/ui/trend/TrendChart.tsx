import type { JSX } from 'react'
/** 趋势图：SVG 折线/面积/阈值线、悬停标记与坐标轴。 */
import { CHART_H, CHART_W } from './chartMath.ts'
import { shortDate } from '../time.ts'
import type { MetricSpec } from '../metrics.ts'
import type { TrendChartState } from './useTrendChart.ts'

export interface TrendChartProps {
  chart: TrendChartState
  metric: MetricSpec
  /** 阈值线数值；undefined 表示不画 */
  threshold?: number
  thresholdY: number | null
  tagY: number | null
  overThreshold: boolean
}

/**
 * 渲染趋势图主体。
 * @param props - 图表状态、指标与阈值
 * @returns 图表元素
 */
export function TrendChart({ chart, metric, threshold, thresholdY, tagY, overThreshold }: TrendChartProps): JSX.Element {
  const { visible, count, hover, xAt, yAt, line, area, chartRef } = chart
  const first = visible[0]
  const latest = count > 0 ? visible[count - 1] ?? null : null

  return (
    <>
      <div
        ref={chartRef}
        className="bc-trend-chart"
        onMouseMove={chart.handleMove}
        onMouseLeave={() => chart.setHover(null)}
        onPointerDown={chart.handlePointerDown}
        onPointerMove={chart.handlePointerMove}
        onPointerUp={chart.handlePointerUp}
        onPointerCancel={chart.handlePointerUp}
        onDoubleClick={chart.resetZoom}
      >
        <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} width="100%" height="170" preserveAspectRatio="none" role="img" aria-label={`${metric.label}趋势图`}>
          {count > 1 && <path d={area} className="bc-trend-area" />}
          {threshold !== undefined && thresholdY !== null && (
            <line
              x1={0} x2={CHART_W} y1={thresholdY} y2={thresholdY}
              className="bc-trend-threshold" vectorEffect="non-scaling-stroke"
            />
          )}
          {count > 1 && <path d={line} className="bc-trend-line" vectorEffect="non-scaling-stroke" />}
          {hover !== null && visible[hover] !== undefined && (
            <line x1={xAt(hover)} x2={xAt(hover)} y1={0} y2={CHART_H} className="bc-trend-guide" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {hover !== null && visible[hover] !== undefined && (
          <span
            className="bc-trend-marker"
            style={{
              left: `${(xAt(hover) / CHART_W) * 100}%`,
              top: `${(yAt(visible[hover].value) / CHART_H) * 100}%`,
            }}
          />
        )}
        {count === 1 && visible[0] !== undefined && (
          <span
            className="bc-trend-marker"
            style={{
              left: '50%',
              top: `${(yAt(visible[0].value) / CHART_H) * 100}%`,
            }}
          />
        )}
        {threshold !== undefined && thresholdY !== null && (
          <span
            className={`bc-trend-threshold-tag${overThreshold ? ' bc-trend-threshold-tag-over' : ''}`}
            style={{ top: `${((tagY ?? thresholdY) / CHART_H) * 100}%` }}
          >
            {overThreshold ? '已超告警线' : '告警线'} {metric.format(threshold)}
          </span>
        )}
      </div>

      <div className="bc-trend-axis">
        <span>{first !== undefined ? shortDate(first.ts) : '—'}</span>
        <span>{count > 0 ? `最高 ${metric.format(chart.max)} · 最低 ${metric.format(chart.min)}` : ''}</span>
        <span>{latest !== null ? shortDate(latest.ts) : '—'}</span>
      </div>

      {count < 2 ? (
        <div className="bc-trend-empty">
          数据不足：当前窗口只有 {count} 个采样点。管理器每小时采一次，攒两次就会有折线。
        </div>
      ) : (
        <div className="bc-trend-hint">滚轮缩放 · 拖拽平移 · 双击重置</div>
      )}
    </>
  )
}
