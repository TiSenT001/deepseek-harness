import type { JSX } from 'react'
/**
 * 指标趋势对话框：点指标卡打开，默认 30 天，可切 7 / 30 / 90 / 365 天。
 *
 * 数据来自 `/status/history`（管理器每 6 小时采一次 metrics_snapshots）。
 * 图上支持滚轮缩放（以光标为中心）、拖拽平移、双击重置；悬停读出该采样点日期与数值。
 * 点数不足时明确提示「数据不足」，不画一条假线。失败边指标额外给一个「查看明细」入口。
 */
import { useEffect, useState } from 'react'
import { loadTrendThresholds, saveTrendThreshold } from '../api.ts'
import { reasonOf } from './errors.ts'
import { Button } from './primitives.ts'
import { Dialog } from './Dialog.tsx'
import type { MetricSpec } from './metrics.ts'
import { parseTs, shortDate } from './time.ts'
import type { MetricPoint } from './types.ts'
import { CHART_H, PAD } from './trend/chartMath.ts'
import { TrendChart } from './trend/TrendChart.tsx'
import { useTrendChart } from './trend/useTrendChart.ts'

/** 可选时间窗口（天）。 */
const RANGES = [
  { days: 7, label: '7 天' },
  { days: 30, label: '30 天' },
  { days: 90, label: '90 天' },
  { days: 365, label: '365 天' },
] as const

export interface TrendDialogProps {
  /** 指标定义（标签、单位、格式化） */
  metric: MetricSpec
  /** 接口返回的全部采样点（升序） */
  points: MetricPoint[]
  /** 失败边指标：打开明细清单 */
  onOpenFailed?: () => void
  onClose: () => void
}

/**
 * 渲染指标趋势对话框。
 * @param props - 指标、采样点与回调
 * @returns 对话框元素（挂载即打开）
 */
export function TrendDialog({ metric, points, onOpenFailed, onClose }: TrendDialogProps): JSX.Element {
  const [days, setDays] = useState(30)
  const [limits, setLimits] = useState<Record<string, number | null> | null>(null)
  const [limitOpen, setLimitOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [limitError, setLimitError] = useState<string | null>(null)
  const chart = useTrendChart(metric, points, days)
  const { visible, count, hover, zoomed } = chart

  // 阈值从管理器读（面板可改，跨会话保留）；读不到就用指标自带的默认值。
  useEffect(() => {
    void (async () => {
      try {
        setLimits((await loadTrendThresholds()).thresholds)
      } catch {
        setLimits(null)
      }
    })()
  }, [])

  const saveLimit = async (clear: boolean): Promise<void> => {
    const value = clear ? null : Number(draft)
    if (!clear && (draft.trim() === '' || !Number.isFinite(value) || (value as number) <= 0)) {
      setLimitError('请输入正数')
      return
    }
    try {
      const result = await saveTrendThreshold(metric.key, value)
      if (!result.ok) {
        setLimitError(result.error ?? '保存失败')
        return
      }
      if (result.thresholds !== undefined) setLimits(result.thresholds)
      setLimitOpen(false)
      setLimitError(null)
    } catch (e) {
      setLimitError(reasonOf(e))
    }
  }

  const latest = count > 0 ? visible[count - 1] ?? null : null
  // 24h 变化：取窗口内距现在最近、且不晚于 24h 前的那个点做基准；
  // 窗口更短时退回上一个采样点，并标记「较上次」。
  const change = (() => {
    if (latest === null || count < 2) return null
    const target = Date.now() - 86400000
    let best = visible[0]!
    let bestDistance = Math.abs(parseTs(best.ts) - target)
    for (const point of visible) {
      const distance = Math.abs(parseTs(point.ts) - target)
      if (distance < bestDistance) {
        best = point
        bestDistance = distance
      }
    }
    const older = bestDistance <= 6 * 3600000
    const base = older ? best : (visible[count - 2] ?? best)
    const delta = latest.value - base.value
    const percent = base.value === 0 ? null : (delta / base.value) * 100
    return { delta, percent, label: older ? '24h' : '较上次' }
  })()

  // 阈值线：面板里设置的值优先于指标默认值；null 表示不画。
  const configured = limits !== null && metric.key in limits ? limits[metric.key] : metric.threshold
  const threshold = configured ?? undefined
  const thresholdY = threshold === undefined ? null : Math.min(CHART_H - PAD, Math.max(PAD, chart.yAt(threshold)))
  const tagY = thresholdY === null ? null : Math.min(CHART_H - 11, Math.max(11, thresholdY))
  const overThreshold = threshold !== undefined && latest !== null && latest.value > threshold
  const readout = hover !== null && visible[hover] !== undefined
    ? `${shortDate(visible[hover].ts)} · ${metric.format(visible[hover].value)}`
    : latest !== null
      ? `最新 ${metric.format(latest.value)}`
      : '暂无采样'

  const footer = (
    <>
      {zoomed && <Button size="sm" variant="ghost" onClick={chart.resetZoom}>重置缩放</Button>}
      {onOpenFailed !== undefined && (
        <Button size="sm" variant="ghost" onClick={onOpenFailed}>查看失败边明细</Button>
      )}
      <Button size="sm" variant="ghost" onClick={onClose}>关闭</Button>
    </>
  )

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${metric.label}趋势`}
      closeLabel="关闭"
      description={`${days} 天窗口 · ${count} / ${chart.total} 个采样点 · 单位${metric.unit}`}
      footer={footer}
    >
      <div className="bc-trend">
        <div className="bc-trend-head">
          <div className="bc-trend-ranges">
            {RANGES.map((range) => (
              <Button
                key={range.days}
                size="sm"
                variant={days === range.days ? 'outline' : 'ghost'}
                onClick={() => setDays(range.days)}
              >
                {range.label}
              </Button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={() => {
            setLimitOpen((open) => !open)
            setDraft(threshold === undefined ? '' : String(threshold))
            setLimitError(null)
          }}>
            阈值
          </Button>
          <span className="bc-trend-readout">
            {change !== null && (
              <span
                className={`bc-trend-delta${(metric.badWhen === 'up' && change.delta > 0) ? ' bc-trend-delta-bad' : ''}`}
                title={change.label === '24h' ? '与 24 小时前的采样点比较' : '窗口里没有 24 小时前的点，与上一个采样点比较'}
              >
                {change.label} {change.delta > 0 ? '+' : ''}{metric.format(change.delta)}
                {change.percent === null ? '' : `（${change.percent > 0 ? '+' : ''}${change.percent.toFixed(1)}%）`}
              </span>
            )}
            {overThreshold && <span className="bc-trend-delta bc-trend-delta-bad">超告警</span>}
            {readout}
          </span>
        </div>

        {limitOpen && (
          <div className="bc-trend-limit-row">
            <span>告警线</span>
            <input
              type="number"
              min="0"
              className="bc-trend-limit-input"
              value={draft}
              placeholder={metric.threshold === undefined ? '留空 = 不画线' : String(metric.threshold)}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button size="sm" variant="ghost" onClick={() => void saveLimit(false)}>保存</Button>
            <Button size="sm" variant="ghost" onClick={() => void saveLimit(true)}>清除</Button>
            {limitError !== null && <span className="bc-index-warn">{limitError}</span>}
          </div>
        )}

        <TrendChart
          chart={chart}
          metric={metric}
          threshold={threshold}
          thresholdY={thresholdY}
          tagY={tagY}
          overThreshold={overThreshold}
        />
      </div>
    </Dialog>
  )
}
