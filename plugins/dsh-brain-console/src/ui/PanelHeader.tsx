import type { JSX } from 'react'
/** 面板顶部：logo、运行计数、四类告警与操作入口。 */
import { BrainConsoleIcon } from '../icon.tsx'
import { GraphIcon } from './GraphIcon.tsx'
import { SettingsIcon } from './SettingsIcon.tsx'
import { IconButton } from './IconButton.tsx'
import { MoreMenu, type AutostartState } from './MoreMenu.tsx'
import { IconRefresh, Tooltip } from './primitives.ts'

export interface PanelHeaderProps {
  unitsCount: number
  runningCount: number
  autostart: AutostartState | null
  abnormalCount: number
  cronAlerts: { stale: number; zombies: number } | null
  diskFree: number | null
  diskPercent: number | null
  diskThresholds: { warn_gb: number; critical_percent: number } | null
  refreshing: boolean
  busy: string | null
  /** 图谱视图是否打开；按钮同时作为开关态的指示。 */
  graphOpen?: boolean
  /** 设置视图是否打开。 */
  settingsOpen?: boolean
  onFocusAbnormal: () => void
  onOpenIndex: () => void
  onOpenStorage: () => void
  onOpenGraph: () => void
  onOpenSettings: () => void
  onRefresh: () => void
  onBackup: () => void
  onPrune: () => void
  onCaches: () => void
  onAutoRecover: () => void
  onCheckup: () => void
  onDependencies: () => void
  onDiagnostics: () => void
  onToggleAutostart: () => void
  onShutdown: () => void
}

/**
 * 渲染面板顶部栏。
 * @param props - 运行状态、告警与操作回调
 * @returns 顶部栏元素
 */
export function PanelHeader(props: PanelHeaderProps): JSX.Element {
  const {
    unitsCount, runningCount, autostart, abnormalCount, cronAlerts,
    diskFree, diskPercent, diskThresholds, refreshing, busy, graphOpen = false, settingsOpen = false,
    onFocusAbnormal, onOpenIndex, onOpenStorage, onOpenGraph, onOpenSettings, onRefresh,
    onBackup, onPrune, onCaches, onAutoRecover, onCheckup, onDependencies, onDiagnostics,
    onToggleAutostart, onShutdown,
  } = props
  const autostartOn = autostart?.supported === true && autostart.enabled

  return (
    <header className="bc-header">
      <span className="bc-logo" aria-hidden="true"><BrainConsoleIcon size={18} title="TiSenT Brain" /></span>
      <h1 className="bc-title">TiSenT Brain</h1>
      <Tooltip
        label={autostartOn ? '开机启动：已开启（⋯ 菜单里可关）' : '开机启动：未开启（⋯ 菜单里可开）'}
        side="bottom"
        delayMs={150}
        portal
        disabled={autostart === null || !autostart.supported}
      >
        <span
          className="bc-count"
          data-tone={unitsCount > 0 && runningCount === unitsCount ? 'all' : undefined}
          data-autostart={autostartOn ? 'on' : 'off'}
        >
          <span className="bc-count-dot" />
          {unitsCount === 0 ? '—' : `${runningCount} / ${unitsCount} 运行中`}
        </span>
      </Tooltip>
      {abnormalCount > 0 && (
        <button
          type="button"
          className="bc-header-alert"
          title="定位到第一个异常单元"
          onClick={onFocusAbnormal}
        >
          <span className="bc-status-dot" aria-hidden="true" />
          {abnormalCount} 个异常
        </button>
      )}
      {((cronAlerts?.stale ?? 0) > 0 || (cronAlerts?.zombies ?? 0) > 0) && (
        <button
          type="button"
          className="bc-header-alert"
          title="查看定时任务状态"
          onClick={onOpenIndex}
        >
          <span className="bc-status-dot" aria-hidden="true" />
          {(cronAlerts?.stale ?? 0) > 0 && (cronAlerts?.zombies ?? 0) > 0
            ? `定时任务：${cronAlerts?.stale} 过期 · ${cronAlerts?.zombies} 失效`
            : (cronAlerts?.stale ?? 0) > 0
              ? `${cronAlerts?.stale} 个定时任务过期`
              : `${cronAlerts?.zombies} 条失效心跳`}
        </button>
      )}
      {diskFree !== null && diskThresholds !== null && diskFree / 1024 ** 3 < diskThresholds.warn_gb && (
        <button
          type="button"
          className="bc-header-alert"
          data-tone={diskPercent !== null && diskPercent < diskThresholds.critical_percent ? 'bad' : 'warn'}
          title="打开存储概览"
          onClick={onOpenStorage}
        >
          <span className="bc-status-dot" aria-hidden="true" />
          磁盘可用 {(diskFree / 1024 ** 3).toFixed(1)} GB{diskPercent !== null ? ` · ${diskPercent.toFixed(1)}%` : ''}
        </button>
      )}
      <div className="bc-header-actions">
        <IconButton label="图谱" icon={GraphIcon} active={graphOpen} onClick={onOpenGraph} />
        <IconButton label="设置" icon={SettingsIcon} active={settingsOpen} onClick={onOpenSettings} />
        <IconButton label="刷新" icon={IconRefresh} busy={refreshing} onClick={onRefresh} />
        <MoreMenu
          autostart={autostart}
          busy={busy}
          onBackup={onBackup}
          onPrune={onPrune}
          onCaches={onCaches}
          onIndex={onOpenIndex}
          onAutoRecover={onAutoRecover}
          onCheckup={onCheckup}
          onStorage={onOpenStorage}
          onDependencies={onDependencies}
          onDiagnostics={onDiagnostics}
          onToggleAutostart={onToggleAutostart}
          onShutdown={onShutdown}
        />
      </div>
    </header>
  )
}
