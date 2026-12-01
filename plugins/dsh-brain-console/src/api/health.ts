/** 体检、存储、阈值、失败边与索引/嵌入状态。 */
import type {
  CheckupResult, EmbedJobStatus, FailedEdgesListing, IndexHealth, StorageSummary, StorageThresholds, TableInfo,
  TableUsage, TrendThresholds,
} from '../ui/types.ts'
import { jget, postJson } from './core.ts'

/** 系统体检：只读跑 tools/system_checkup.py（约 2 秒）。 */
export const loadSystemCheckup = (): Promise<CheckupResult> => jget<CheckupResult>('/system/checkup')

/** 只读查看单张表的列结构与行数（名字经后端 sqlite_master 校验）。 */
export const loadTableInfo = (name: string): Promise<TableInfo> =>
  jget<TableInfo>(`/system/table?name=${encodeURIComponent(name)}`)

/** 只读扫描源码里引用某张表的位置（最多 30 处）。 */
export const loadTableUsage = (name: string): Promise<TableUsage> =>
  jget<TableUsage>(`/system/table/usage?name=${encodeURIComponent(name)}`)

/** 清空体检历史摘要文件（不动当前报告）。 */
export const clearCheckupHistory = (): Promise<{ ok: boolean; removed: number; error?: string }> =>
  postJson<{ ok: boolean; removed: number; error?: string }>('/checkup/history/clear', {})

/** 只读统计 .brain 的目录/数据库占用。 */
export const loadStorageSummary = (): Promise<StorageSummary> => jget<StorageSummary>('/storage/summary')

/** 保存磁盘告警阈值（warn_gb / critical_percent）。 */
export const saveStorageThresholds = (warnGb: number, criticalPercent: number): Promise<{ ok: boolean; thresholds?: StorageThresholds; error?: string }> =>
  postJson<{ ok: boolean; thresholds?: StorageThresholds; error?: string }>('/storage/thresholds', { warn_gb: warnGb, critical_percent: criticalPercent })

/** 清理代码里已不存在的僵尸心跳；返回删除的名字列表。 */
export const pruneZombieHeartbeats = (): Promise<{ ok: boolean; removed: string[]; kept?: number; error?: string }> =>
  postJson<{ ok: boolean; removed: string[]; kept?: number; error?: string }>('/crons/prune-zombies', {})

/** 趋势告警阈值。 */
export const loadTrendThresholds = (): Promise<TrendThresholds> => jget<TrendThresholds>('/trend/thresholds')

/** 定时任务过期阈值（兜底小时 / 周期倍数）。 */
export interface CronThresholds {
  stale_hours: number
  stale_factor: number
}

/** 读取定时任务过期阈值。 */
export const loadCronThresholds = (): Promise<CronThresholds> => jget<CronThresholds>('/cron/thresholds')

/** 保存定时任务过期阈值。 */
export const saveCronThresholds = (
  staleHours: number,
  staleFactor: number,
): Promise<{ ok: boolean; error?: string; thresholds?: CronThresholds }> =>
  postJson<{ ok: boolean; error?: string; thresholds?: CronThresholds }>(
    '/cron/thresholds', { stale_hours: staleHours, stale_factor: staleFactor })

/** 设置/清除某个指标的告警阈值（value 传 null 表示不画线）。 */
export const saveTrendThreshold = (
  metric: string,
  value: number | null,
): Promise<{ ok: boolean; error?: string; thresholds?: Record<string, number | null> }> =>
  postJson<{ ok: boolean; error?: string; thresholds?: Record<string, number | null> }>(
    '/trend/thresholds', { metric, value })

/** 失败边明细：KPI 点开时读一次实时清单。 */
export const loadFailedEdges = (): Promise<FailedEdgesListing> =>
  jget<FailedEdgesListing>('/quality/failed-edges?limit=80')

/** 索引与嵌入状态：只读覆盖与新鲜度。 */
export const loadIndexHealth = (): Promise<IndexHealth> => jget<IndexHealth>('/index/health')

/** 把一条失败边加入忽略名单（不删边，只从待消解清单隐藏）。 */
export const ignoreFailedEdge = (source: string, target: string): Promise<{ ok: boolean; ignored: number }> =>
  postJson<{ ok: boolean; ignored: number }>('/quality/failed-edges/ignore', { source, target })

/** 补嵌/重建任务状态。 */
export const loadEmbedStatus = (): Promise<EmbedJobStatus> => jget<EmbedJobStatus>('/embed/status')

/** 启动补嵌/重建任务（vec:fill / vec:rebuild / chunk:fill / chunk:rebuild）。 */
export const startEmbed = (mode: string): Promise<{ ok: boolean; error?: string; status?: EmbedJobStatus }> =>
  postJson<{ ok: boolean; error?: string; status?: EmbedJobStatus }>('/embed/start', { mode })

/** 请求取消当前任务（当前笔记处理完即停）。 */
export const cancelEmbed = (): Promise<{ ok: boolean; status?: EmbedJobStatus }> =>
  postJson<{ ok: boolean; status?: EmbedJobStatus }>('/embed/cancel', {})
