import type { JSX } from 'react'
/** 面板底部的全部对话框：把 JSX 从 page 里挪出来，页面只负责开关状态。 */
import type { MetricKey } from './metrics.ts'
import { metricSpec } from './metrics.ts'
import type { Unit } from './types.ts'
import type { useConsoleActions } from '../hooks/useConsoleActions.ts'
import type { useHistory } from '../hooks/useHistory.ts'
import type { useLogDock } from '../hooks/useLogDock.ts'
import { BackupDialog } from './BackupDialog.tsx'
import { CacheDialog } from './CacheDialog.tsx'
import { FailedEdgesDialog } from './FailedEdgesDialog.tsx'
import { IndexHealthDialog } from './IndexHealthDialog.tsx'
import { AutoRecoverDialog } from './AutoRecoverDialog.tsx'
import { SystemCheckupDialog } from './SystemCheckupDialog.tsx'
import { StorageDialog } from './StorageDialog.tsx'
import { DependencyDialog } from './DependencyDialog.tsx'
import { TrendDialog } from './TrendDialog.tsx'
import { UnitDetailDialog } from './UnitDetailDialog.tsx'
import { GroupActionDialog } from './GroupActionDialog.tsx'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { LogDock } from './LogDock.tsx'
import { loadBackups, loadCaches, loadFailedEdges, pruneBackups, pruneCaches, restoreBackup } from '../api.ts'

/** 可开关的对话框键。 */
export type PanelDialogKey = 'backup' | 'cache' | 'failed' | 'index' | 'autoRecover' | 'checkup' | 'storage' | 'dependency' | 'clearLog' | 'shutdown'

export interface ConsoleDialogsProps {
  open: Record<PanelDialogKey, boolean>
  trend: MetricKey | null
  detailUnit: Unit | undefined
  stopGroup: { group: string; names: string[] } | null
  restartGroup: { group: string; names: string[] } | null
  stopUnit: { name: string; dependents: string[] } | null
  units: Unit[]
  dependentsByUnit: Record<string, string[]>
  history: ReturnType<typeof useHistory>['history']
  now: number
  running: number
  busy: string | null
  actions: ReturnType<typeof useConsoleActions>
  logDock: ReturnType<typeof useLogDock>
  onClose: (key: PanelDialogKey) => void
  onCloseTrend: () => void
  onCloseDetail: () => void
  onCloseStopGroup: () => void
  onCloseRestartGroup: () => void
  onCloseStopUnit: () => void
  onOpenFailed: () => void
  onOpenUnit: (name: string) => void
  onChanged: () => void
  onShutdown: () => void
  onClearLog: () => void
}

/**
 * 渲染全部对话框与日志浮层。
 * @param props - 开关状态、数据与回调
 * @returns 对话框集合
 */
export function ConsoleDialogs(props: ConsoleDialogsProps): JSX.Element {
  const {
    open, trend, detailUnit, stopGroup, restartGroup, stopUnit, units, dependentsByUnit,
    history, now, running, busy, actions, logDock, onClose, onCloseTrend, onCloseDetail,
    onCloseStopGroup, onCloseRestartGroup, onCloseStopUnit, onOpenFailed, onOpenUnit, onChanged,
    onShutdown, onClearLog,
  } = props
  const openLog = logDock.log

  return (
    <>
      {open.backup && (
        <BackupDialog
          load={loadBackups}
          prune={pruneBackups}
          restore={restoreBackup}
          onChanged={onChanged}
          onClose={() => onClose('backup')}
        />
      )}

      {trend !== null && (
        <TrendDialog
          metric={metricSpec(trend)}
          points={history?.points ?? []}
          onOpenFailed={trend === 'failure_edges' ? onOpenFailed : undefined}
          onClose={onCloseTrend}
        />
      )}

      {open.failed && <FailedEdgesDialog load={loadFailedEdges} onClose={() => onClose('failed')} />}
      {open.index && <IndexHealthDialog onClose={() => onClose('index')} />}
      {open.autoRecover && <AutoRecoverDialog onClose={() => onClose('autoRecover')} />}
      {open.checkup && <SystemCheckupDialog onClose={() => onClose('checkup')} />}
      {open.storage && <StorageDialog onClose={() => onClose('storage')} />}
      {open.dependency && (
        <DependencyDialog units={units} onOpenUnit={onOpenUnit} onClose={() => onClose('dependency')} />
      )}

      {open.cache && (
        <CacheDialog load={loadCaches} prune={pruneCaches} onClose={() => onClose('cache')} />
      )}

      {stopGroup !== null && (
        <GroupActionDialog
          title={`停止「${stopGroup.group}」`}
          description={`将停止 ${stopGroup.names.length} 个正在运行的单元，并写入抑制清单`}
          names={stopGroup.names}
          note="停止后它们不会随管理器启动自动恢复，需要手动再点启动"
          confirmLabel={`停止 ${stopGroup.names.length} 个`}
          busyLabel="停止中…"
          busy={busy === `stop-group:${stopGroup.group}`}
          onCancel={onCloseStopGroup}
          onConfirm={() => { void actions.stopGroupNow(stopGroup.group, stopGroup.names).finally(onCloseStopGroup) }}
        />
      )}

      {restartGroup !== null && (
        <GroupActionDialog
          title={`重启「${restartGroup.group}」`}
          description={`将重启 ${restartGroup.names.length} 个正在运行的单元`}
          names={restartGroup.names}
          note="重启会中断它们几秒到十几秒；期间依赖它们的调用可能失败"
          confirmLabel={`重启 ${restartGroup.names.length} 个`}
          busyLabel="重启中…"
          busy={busy === `restart-group:${restartGroup.group}`}
          onCancel={onCloseRestartGroup}
          onConfirm={() => { void actions.restartGroupNow(restartGroup.group, restartGroup.names).finally(onCloseRestartGroup) }}
        />
      )}

      {openLog !== null && (
        <LogDock
          name={openLog.name}
          text={openLog.text}
          loading={openLog.loading}
          readAt={openLog.at}
          paused={logDock.paused}
          lines={logDock.lines}
          onRefresh={() => void logDock.readLog(openLog.name)}
          onTogglePause={() => logDock.setPaused(!logDock.paused)}
          onCycleLines={logDock.cycleLines}
          onClear={onClearLog}
          onClose={logDock.closeLog}
        />
      )}

      {detailUnit !== undefined && (
        <UnitDetailDialog
          unit={detailUnit}
          now={now}
          dependents={dependentsByUnit[detailUnit.name] ?? []}
          onClose={onCloseDetail}
        />
      )}

      {stopUnit !== null && (
        <ConfirmDialog
          title={`停止「${stopUnit.name}」`}
          description={`${stopUnit.dependents.join('、')} 依赖它，停止后这些单元会失去后端`}
          note="停止会写抑制清单并把持久意愿置为 False，不会随管理器启动自动恢复"
          confirmLabel="停止"
          busyLabel="停止中…"
          busy={busy === `${stopUnit.name}:stop`}
          onCancel={onCloseStopUnit}
          onConfirm={() => {
            void actions.act(stopUnit.name, 'stop')
            onCloseStopUnit()
          }}
        />
      )}

      {open.shutdown && (
        <ConfirmDialog
          title="关闭启动器"
          description={`将停止全部 ${running} 个正在运行的单元，并结束 brain_manager 进程`}
          note="之后面板无法启停任何单元；需要时可用连接提示里的「启动管理器」重新拉起（或运行 start_manager.cmd）"
          confirmLabel="关闭"
          busyLabel="关闭中…"
          busy={busy === 'manager-stop'}
          onCancel={() => onClose('shutdown')}
          onConfirm={onShutdown}
        />
      )}

      {open.clearLog && openLog !== null && (
        <ConfirmDialog
          title={`清空「${openLog.name}」日志`}
          description="把该单元的日志文件截断为空"
          note="旧内容不可恢复；正在运行的服务会从空文件继续写入"
          confirmLabel="清空"
          busyLabel="清空中…"
          busy={logDock.clearing}
          onCancel={() => onClose('clearLog')}
          onConfirm={onClearLog}
        />
      )}
    </>
  )
}
