import type { JSX } from 'react'
/** 体检指标卡与「较上次」对比。 */
import { diff, seconds } from './format.ts'
import type { CheckupResult } from '../types.ts'

export interface CheckupSummaryProps {
  result: CheckupResult | null
}

/**
 * 渲染指标网格与对比行。
 * @param props - 体检结果
 * @returns 指标区元素
 */
export function CheckupSummary({ result }: CheckupSummaryProps): JSX.Element | null {
  const report = result?.ok ? result.report : undefined
  if (report === undefined || result === null) return null
  const orphans = report.orphan_tables
  const empty = report.empty_unknown
  const bloated = report.bloated_tables
  const previous = result.previous ?? null

  return (
    <>
      <div className="bc-checkup-grid">
        <div className="bc-checkup-cell">
          <span>总表数</span>
          <strong>{report.total_tables}</strong>
        </div>
        <div className="bc-checkup-cell" data-tone={orphans.length > 0 ? 'bad' : undefined}>
          <span>孤儿表</span>
          <strong>{orphans.length}</strong>
        </div>
        <div className="bc-checkup-cell" data-tone={empty.length > 0 ? 'warn' : undefined}>
          <span>待核实空表</span>
          <strong>{empty.length}</strong>
        </div>
        <div className="bc-checkup-cell" data-tone={bloated.length > 0 ? 'warn' : undefined}>
          <span>膨胀表</span>
          <strong>{bloated.length}</strong>
        </div>
        <div className="bc-checkup-cell">
          <span>耗时</span>
          <strong>{seconds(result.elapsed_ms)}</strong>
        </div>
      </div>

      {previous !== null && (
        <div className="bc-checkup-delta">
          较上次（{previous.at}）：总表 {previous.total_tables ?? '—'} → {report.total_tables}{diff(previous.total_tables, report.total_tables)}
          {' · '}孤儿 {previous.orphan} → {orphans.length}{diff(previous.orphan, orphans.length)}
          {' · '}空表 {previous.empty} → {empty.length}{diff(previous.empty, empty.length)}
          {' · '}膨胀 {previous.bloated} → {bloated.length}{diff(previous.bloated, bloated.length)}
        </div>
      )}
    </>
  )
}
