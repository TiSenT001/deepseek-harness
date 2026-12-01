/** 体检结果里的纯格式化/聚合逻辑。 */
import type { CheckupReport, CheckupResult, CheckupSummary } from '../types.ts'

/** 把毫秒格式化成一位小数的秒。 */
export function seconds(ms: number | undefined): string {
  return ms === undefined ? '—' : `${(ms / 1000).toFixed(1)}s`
}

/** 数字变化：上涨用 +，下降用 −，不变返回空。 */
export function diff(before: number | null | undefined, after: number | null | undefined): string {
  if (before === null || before === undefined || after === null || after === undefined) return ''
  const delta = after - before
  if (delta === 0) return ''
  return delta > 0 ? `（+${delta}）` : `（${delta}）`
}

/** 按天聚合历史：每天取最后一次。 */
export function aggregateDaily(history: CheckupSummary[]): CheckupSummary[] {
  const byDay = new Map<string, CheckupSummary>()
  for (const item of history) {
    const day = item.at.slice(0, 10)
    const existing = byDay.get(day)
    if (existing === undefined || item.at > existing.at) byDay.set(day, item)
  }
  return [...byDay.values()].sort((left, right) => left.at.localeCompare(right.at))
}

/** 一条趋势行：历史值 + 当前值。 */
export interface TrendRow {
  label: string
  values: number[]
  current: number | null
}

/** 生成三行趋势数据。 */
export function buildTrendRows(daily: CheckupSummary[], report: CheckupReport | undefined): TrendRow[] {
  return [
    {
      label: '总表',
      values: daily.map((item) => item.total_tables).filter((value): value is number => value !== null),
      current: report?.total_tables ?? null,
    },
    { label: '待核实空表', values: daily.map((item) => item.empty), current: report?.empty_unknown.length ?? null },
    { label: '膨胀表', values: daily.map((item) => item.bloated), current: report?.bloated_tables.length ?? null },
  ]
}

/** 复制摘要用的 Markdown。 */
export function buildSummary(result: CheckupResult | null): string {
  const report = result?.ok ? result.report : undefined
  const orphans = report?.orphan_tables ?? []
  const empty = report?.empty_unknown ?? []
  const bloated = report?.bloated_tables ?? []
  const previous = result?.previous ?? null
  const lines = [`## 系统体检 ${result?.at ?? ''}`.trim(), '']
  lines.push(`- 总表：${report?.total_tables ?? '—'}`)
  lines.push(`- 孤儿表：${orphans.length}`)
  lines.push(`- 待核实空表：${empty.length}${empty.length > 0 ? `（${empty.join('、')}）` : ''}`)
  const bloatText = bloated
    .map(([table, count]) => `${table} ${typeof count === 'number' ? count.toLocaleString('zh-CN') : String(count)} 行`)
    .join('、')
  lines.push(`- 膨胀表：${bloated.length}${bloatText === '' ? '' : `（${bloatText}）`}`)
  lines.push(`- 耗时：${seconds(result?.elapsed_ms)}`)
  if (previous !== null) {
    lines.push(`- 较上次（${previous.at}）：总表 ${previous.total_tables ?? '—'} · 空表 ${previous.empty} · 膨胀 ${previous.bloated}`)
  }
  return lines.join('\n')
}
