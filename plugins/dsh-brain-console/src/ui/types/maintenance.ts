/** 趋势、自动恢复、缓存、失败边、索引健康与历史类型。 */
export interface TrendThresholds {
  thresholds: Record<string, number | null>
  defaults: Record<string, number>
}

/** `/system/checkup` 的体检报告（脚本原始字段）。 */

export interface AutoRecoverEvent {
  unit: string
  at: number
  attempt: number
  ok: boolean
  exit_code: number | null
  error: string | null
  bundle?: string | null
  /** 诊断包文件是否还在（旧事件指向已删文件） */
  bundle_exists?: boolean
}

/** `/auto-recover` 的返回。 */
export interface AutoRecoverStatus {
  counters: Record<string, number>
  events: AutoRecoverEvent[]
  max_per_hour: number
  backoff_s: number[]
  last_error?: string | null
  thread_alive?: boolean
}

/** `/actions/restore` 的结果。 */

export type CacheRisk = 'safe' | 'confirm' | 'protected'

/** `/actions/caches` 里的一条缓存。 */
export interface CacheItem {
  id: string
  label: string
  risk: CacheRisk
  /** 一句话说明：删了会怎样 */
  note: string
  size_mb: number
  /** 命中多少个目录/文件 */
  count: number
  /** 当前是否真的存在 */
  available: boolean
  /** 默认是否勾选 */
  default_on: boolean
  /** 受保护：展示但不可选 */
  protected: boolean
}

/** `/actions/caches`：缓存登记表。 */
export interface CacheListing {
  items: CacheItem[]
  total_mb: number
  reclaimable_mb: number
  cache_dir: string
  /** 管理器侧取不到缓存位置时的说明（正常为 null） */
  error?: string | null
}

/** `/actions/caches/prune` 的单项结果。 */
export interface CachePruneItem {
  id: string
  label: string
  freed_mb: number
  removed: number
  failed: string[]
}

/** `/actions/caches/prune` 的结果。 */
export interface CachePruneResult {
  ok: boolean
  freed_mb: number
  items: CachePruneItem[]
  error?: string
}

/** `/quality/failed-edges` 里的一条失败边（failure_count > 0）。 */
export interface FailedEdge {
  /** 源笔记 id，形如 `note:目录/文件.md` */
  source: string
  /** 目标笔记 id */
  target: string
  weight: number
  confidence: number
  /** 被记失败（检索命中后未使用）的次数 */
  failures: number
  successes: number
  last_seen: string | null
  origin: string | null
}

/** `/quality/failed-edges` 的结果：实时总数 + 按失败次数排序的前 N 条。 */
export interface FailedEdgesListing {
  total: number | null
  edges: FailedEdge[]
  /** 已被「忽略」的失败边条数（不在 edges 里）。 */
  ignored_total?: number
}

/** `/index/health`：索引与嵌入覆盖。 */

export interface IndexHealth {
  notes: number | null
  vec: {
    total: number | null
    fresh_24h: number | null
    missing: number | null
    missing_sample: string[]
    /** 0 字节空笔记数（不需要向量，单列以避免误判为缺漏）。 */
    empty?: number | null
    empty_sample?: string[]
    orphans: number | null
    last_indexed_at: string | null
  }
  chunks: {
    notes: number | null
    rows: number | null
    /** 有内容但还没分块的笔记数。 */
    missing?: number | null
    missing_sample?: string[]
    /** 0 字节空笔记数。 */
    empty?: number | null
    last_indexed_at: string | null
    stale_days: number | null
  }
  pending: number | null
  db_size_mb: number | null
  /** 关键定时管道的心跳（分块/补嵌/索引/快照/备份） */
  crons?: {
    name: string
    interval_h: number
    last_run_at: string | null
    age_hours: number | null
    status: 'ok' | 'warn' | 'bad' | 'unknown'
  }[]
  /** 过期判定阈值（设置页可改） */
  cron_thresholds?: { stale_hours: number; stale_factor: number }
  /** 代码里存在但超过阈值未运行 */
  stale_crons?: {
    name: string
    last_run_at: string | null
    age_hours: number | null
    status: 'ok' | 'warn' | 'bad' | 'unknown'
  }[]
  /** 心跳表里有、但当前代码里已不存在的任务（僵尸行） */
  zombie_crons?: {
    name: string
    last_run_at: string | null
    age_hours: number | null
    status: 'ok' | 'warn' | 'bad' | 'unknown'
  }[]
  /** 全部定时任务的心跳（没有统一周期，按 24h/72h 粗判） */
  crons_all?: {
    name: string
    last_run_at: string | null
    age_hours: number | null
    status: 'ok' | 'warn' | 'bad' | 'unknown'
  }[]
  /** 按领域（domain 空则顶层目录）的向量覆盖 */
  by_domain?: {
    name: string
    total: number
    covered: number
    missing: number
  }[]
}

/** `/embed/status`：补嵌/重建任务的实时进度。 */
export interface EmbedJobStatus {
  state: 'idle' | 'running' | 'done' | 'cancelled' | 'error'
  mode: string | null
  label: string | null
  total: number
  done: number
  failed: number
  current: string | null
  started_at: string | null
  finished_at: string | null
  eta_s: number | null
  elapsed_s?: number | null
  error: string | null
  failures: { path: string; reason: string }[]
}

/** `/status/history` 里的一个采样点；老快照没有的字段为 null。 */
export interface MetricPoint {
  /** 采样时间，形如 `2026-11-07T23:18:28.510295` 或 `2026-11-07 01:42:42` */
  ts: string
  edges: number | null
  notes: number | null
  sessions: number | null
  db_size_mb: number | null
  failure_edges: number | null
}

/** `/status/history` 的结果：窗口天数 + 升序采样点。 */
export interface HistoryListing {
  days: number
  points: MetricPoint[]
}

/** 可下发的单元动作。 */
