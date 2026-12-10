/** 备份、缓存、历史与自愈记录的读写。 */
import type {
  AutoRecoverStatus, BackupListing, CacheListing, CachePruneResult, HistoryListing, PruneResult, RestoreResult,
} from '../ui/types.ts'
import { jget, postJson } from './core.ts'

/** 备份对话框的回调做成模块级常量：引用稳定，对话框只在挂载时拉一次列表。 */
export const loadBackups = (): Promise<BackupListing> => jget<BackupListing>('/actions/backups')
export const pruneBackups = (keep: number): Promise<PruneResult> =>
  postJson<PruneResult>('/actions/prune-backups', { keep })

/** 从备份快照恢复（停服 → 安全备份 → 覆盖 → 恢复运行）。 */
export const restoreBackup = (name: string): Promise<RestoreResult> =>
  postJson<RestoreResult>('/actions/restore', { name })

/** 缓存对话框的回调同样模块级（引用稳定）。 */
export const loadCaches = (): Promise<CacheListing> => jget<CacheListing>('/actions/caches')
export const pruneCaches = (ids: string[]): Promise<CachePruneResult> =>
  postJson<CachePruneResult>('/actions/caches/prune', { ids })

/** 只保留最近若干份自动诊断包。 */
export const pruneAutoRecoverBundles = (): Promise<{ ok: boolean; kept: number; removed: string[]; errors: string[] }> =>
  postJson<{ ok: boolean; kept: number; removed: string[]; errors: string[] }>('/auto-recover/prune-bundles', {})

/** 移除指向已删除诊断包的旧自动恢复事件。 */
export const pruneAutoRecoverEvents = (): Promise<{ ok: boolean; removed: number; kept: number; error?: string }> =>
  postJson<{ ok: boolean; removed: number; kept: number; error?: string }>('/auto-recover/prune-events', {})

/** 自愈记录：最近 20 次自动恢复尝试。 */
export const loadAutoRecover = (): Promise<AutoRecoverStatus> => jget<AutoRecoverStatus>('/auto-recover')

/** 指标趋势：一次取满一年，对话框里再按 7/30/90/365 天切窗口。 */
export const loadHistory = (): Promise<HistoryListing> => jget<HistoryListing>('/status/history?days=365')
