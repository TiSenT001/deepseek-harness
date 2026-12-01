/** 体检、表结构与存储概览类型。 */
export interface CheckupReport {
  empty_unknown: string[]
  orphan_tables: string[]
  bloated_tables: (string | number)[][]
  known_event_driven: number
  total_tables: number
}

/** 一次体检的摘要（历史对比用）。 */
export interface CheckupSummary {
  at: string
  total_tables: number | null
  orphan: number
  empty: number
  bloated: number
}

/** `/system/checkup` 的返回。 */
export interface CheckupResult {
  ok: boolean
  error?: string
  report?: CheckupReport
  elapsed_ms?: number
  at?: string
  previous?: CheckupSummary | null
  history?: CheckupSummary[]
}

/** 一列的表结构。 */
export interface TableColumn {
  name: string
  type: string
  notnull: boolean
  pk: boolean
}

/** 表的一个索引。 */
export interface TableIndex {
  name: string
  unique: boolean
  columns: string[]
}

/** `/system/table?name=` 的返回。 */
export interface TableInfo {
  ok: boolean
  error?: string
  name?: string
  rows?: number
  columns?: TableColumn[]
  indexes?: TableIndex[]
  triggers?: string[]
}

/** 源码里引用一张表的位置。 */
export interface UsageMatch {
  file: string
  line: number
  text: string
}

/** `/system/table/usage?name=` 的返回。 */
export interface TableUsage {
  ok: boolean
  error?: string
  name?: string
  scanned?: number
  matches?: UsageMatch[]
}

/** 存储概览的一项。 */
export interface StorageItem {
  key: string
  label: string
  path: string
  bytes: number
  files: number
  modified_at: string | null
}

/** 磁盘告警阈值：可用 GB 与剩余占比。 */
export interface StorageThresholds {
  warn_gb: number
  critical_percent: number
}

/** `/storage/summary` 的返回。 */
export interface StorageSummary {
  ok: boolean
  error?: string
  generated_at: string
  total_bytes: number
  items: StorageItem[]
  disk: { total_bytes: number | null; free_bytes: number | null }
  thresholds?: StorageThresholds
}

/** 自愈线程记录的一条恢复尝试。 */
