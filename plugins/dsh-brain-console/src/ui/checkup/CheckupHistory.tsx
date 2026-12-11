import type { JSX } from 'react'
/** 体检历史：按天聚合、趋势、导出与清空。 */
import { useState } from 'react'
import { Button } from '../primitives.ts'
import { IconButton } from '../IconButton.tsx'
import { DownloadIcon } from '../DownloadIcon.tsx'
import { downloadCsv, downloadJson, todayStamp } from '../download.ts'
import { Sparkline } from '../Sparkline.tsx'
import { aggregateDaily, buildTrendRows } from './format.ts'
import type { CheckupReport, CheckupSummary } from '../types.ts'

export interface CheckupHistoryProps {
  history: CheckupSummary[]
  report: CheckupReport | undefined
  clearing: boolean
  onClear: () => Promise<void>
  onError: (message: string) => void
}

/** 一条历史记录的摘要行。 */
function HistoryRow({ item }: { item: CheckupSummary }): JSX.Element {
  return (
    <div className="bc-checkup-history-row">
      <span className="bc-checkup-history-at">{item.at}</span>
      <span>总表 {item.total_tables ?? '—'}</span>
      <span>孤儿 {item.orphan}</span>
      <span>空表 {item.empty}</span>
      <span>膨胀 {item.bloated}</span>
    </div>
  )
}

/**
 * 渲染历史体检区。
 * @param props - 历史记录、清空回调与错误上报
 * @returns 历史区元素
 */
export function CheckupHistory({ history, report, clearing, onClear, onError }: CheckupHistoryProps): JSX.Element | null {
  const [armedClear, setArmedClear] = useState(false)
  const [exported, setExported] = useState<string | null>(null)
  const daily = aggregateDaily(history)
  const trendRows = buildTrendRows(daily, report)

  if (history.length === 0) return null

  const clear = async (): Promise<void> => {
    try {
      await onClear()
      setArmedClear(false)
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    }
  }

  const exportCsv = (): void => {
    downloadCsv(
      `brain-checkup-${todayStamp()}.csv`,
      ['at', 'total_tables', 'orphan', 'empty', 'bloated'],
      history.map((item) => [item.at, item.total_tables ?? '', item.orphan, item.empty, item.bloated]),
    )
  }

  const exportJson = (): void => {
    downloadJson(`brain-checkup-history-${todayStamp()}.json`, {
      exported_at: new Date().toISOString(),
      count: history.length,
      history,
    })
  }

  const flashExported = (kind: string): void => {
    setExported(kind)
    window.setTimeout(() => setExported(null), 1500)
  }

  return (
    <details className="bc-checkup-history">
      <summary>历史体检（{history.length} 条 / {daily.length} 天）</summary>
      <div className="bc-checkup-history-actions">
        <IconButton
          label="导出 CSV"
          icon={DownloadIcon}
          disabled={history.length === 0}
          onClick={() => { exportCsv(); flashExported('CSV') }}
        />
        <IconButton
          label="导出 JSON"
          icon={DownloadIcon}
          disabled={history.length === 0}
          onClick={() => { exportJson(); flashExported('JSON') }}
        />
        {exported !== null && <span className="bc-index-note">已导出 {exported}</span>}
        {armedClear ? (
          <>
            <Button size="sm" variant="ghost" disabled={clearing} onClick={() => void clear()}>
              确认清空
            </Button>
            <Button size="sm" variant="ghost" disabled={clearing} onClick={() => setArmedClear(false)}>
              取消
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={clearing} onClick={() => setArmedClear(true)}>
            清空历史
          </Button>
        )}
      </div>
      {daily.length >= 2 && (
        <div className="bc-checkup-trend">
          {trendRows.map((row) => {
            const min = row.values.length > 0 ? Math.min(...row.values) : null
            const max = row.values.length > 0 ? Math.max(...row.values) : null
            return (
              <div className="bc-checkup-trend-row" key={row.label}>
                <span>{row.label}</span>
                <Sparkline values={row.values} height={18} className="bc-checkup-spark" />
                <span className="bc-checkup-trend-range">{min === null ? '—' : `${min}–${max}`}</span>
                <strong>{row.current ?? '—'}</strong>
              </div>
            )
          })}
        </div>
      )}
      <div className="bc-checkup-history-list">
        {[...daily].reverse().map((item) => <HistoryRow key={`day-${item.at}`} item={item} />)}
      </div>
      <div className="bc-index-note">
        {history.length} 条记录按天聚合为 {daily.length} 天（列表与趋势都显示每天最后一次）
      </div>
    </details>
  )
}
