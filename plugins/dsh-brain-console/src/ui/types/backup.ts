/** 备份快照、恢复与清理结果类型。 */
export interface BackupFile {
  /** 备份文件名，形如 `brain_backup_20261107_1701.db` */
  name: string
  /** 体积（MB，保留一位小数） */
  size_mb: number
  /** 生成时刻文本，形如 `2026-11-07 17:01` */
  at: string
}

/** `/actions/backups`：全部快照（列表已按时间倒序）。 */
export interface BackupListing {
  files: BackupFile[]
  /** 全部快照体积累计（MB） */
  total_mb: number
}

/** `/trend/thresholds`：告警阈值（未设置时为默认值，null 表示不画线）。 */

export interface RestoreResult {
  ok: boolean
  error?: string
  restored?: string
  safety?: string
  started?: string[]
  failed?: string[]
}

/** `/actions/prune-backups` 的结果。 */
export interface PruneResult {
  ok: boolean
  /** 实际删掉的文件名 */
  removed: string[]
  /** 释放的空间（MB） */
  freed_mb: number
  /** 保留下来的文件名 */
  kept: string[]
  /** 失败原因（ok=false 时才有） */
  error?: string
}

/** 缓存条目的风险等级。 */
