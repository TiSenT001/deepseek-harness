import type { JSX } from 'react'
/**
 * ConsolePage — TiSenT Brain 面板（大脑各项服务的查看与人工启停）。
 *
 * 数据源是独立进程 `brain_manager`（127.0.0.1:19998）。本页面**只做组合与下发**：
 * 轮询、日志、历史、动作都拆在 `hooks/` 里，这里只保留弹窗开关、派生值、快捷键和 JSX。
 *
 * 布局：
 *   1) 标题行 —— 运行计数、最后刷新、刷新图标与「更多」菜单（备份 / 清理 / 开机启动）
 *   2) 概览指标带 —— 只读观察值（库大小/边/笔记/记忆/失败边/上次备份）
 *   3) 分组卡片 —— 状态灯 + 名称/端口/说明/运行信息 + 图标操作（日志/启停）
 *   4) 底部日志控制台 —— 常驻面板，不遮挡卡片
 */
import { useEffect, useState } from 'react'
import { apiBaseUrl, diagnosticsBundleUrl } from './api.ts'
import { useConsoleActions } from './hooks/useConsoleActions.ts'
import { useConsoleFeed } from './hooks/useConsoleFeed.ts'
import { useCronAlerts } from './hooks/useCronAlerts.ts'
import { useHistory } from './hooks/useHistory.ts'
import { useLogDock } from './hooks/useLogDock.ts'
import { useDiskAlert } from './hooks/useDiskAlert.ts'
import { useConsoleShortcuts } from './hooks/useConsoleShortcuts.ts'
import { useManagerControls } from './hooks/useManagerControls.ts'
import { usePanelDialogState, findDetailUnit } from './hooks/usePanelDialogState.ts'
import { usePanelPrefs } from './hooks/usePanelPrefs.ts'
import { useUnitGroups } from './hooks/useUnitGroups.ts'
import { reasonOf } from './ui/errors.ts'
import { SettingsPage } from './ui/SettingsPage.tsx'
import { downloadUrl } from './ui/download.ts'
import { GraphView } from './ui/GraphView.tsx'
import { Button, StateDot } from './ui/primitives.ts'
import { OverviewTiles } from './ui/StatTiles.tsx'
import { UnitSection } from './ui/UnitSection.tsx'
import { PanelHeader } from './ui/PanelHeader.tsx'
import { ConsoleDialogs } from './ui/ConsoleDialogs.tsx'
import { ConsoleNotices } from './ui/ConsoleNotices.tsx'
import { ensureConsoleStyles } from './ui/styles.ts'

ensureConsoleStyles()

/**
 * 渲染大脑控制台。
 * @returns 页面元素
 */
export function ConsolePage(): JSX.Element {
  const { history, refreshHistory } = useHistory()
  const feed = useConsoleFeed(() => { void refreshHistory() })
  const logDock = useLogDock()
  const actions = useConsoleActions({
    units: feed.units,
    load: feed.load,
    log: logDock.log,
    readLog: logDock.readLog,
  })
  const dialogs = usePanelDialogState()
  const prefs = usePanelPrefs()
  const units = useUnitGroups(feed.units, prefs.prefs, prefs.toggleGroupCollapsed)
  const cronAlerts = useCronAlerts(feed.updatedAt)
  const controls = useManagerControls({
    autostart: feed.autostart,
    reload: feed.load,
    setActionError: actions.setActionError,
  })

  const disk = useDiskAlert(feed.updatedAt)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [graphOpen, setGraphOpen] = useState(false)

  useConsoleShortcuts({
    refresh: () => void feed.load(true),
    closeLog: logDock.closeLog,
    enabled: !graphOpen && !settingsOpen,
  })

  // 诊断包：19998 的响应带 Content-Disposition，锚点点击即下载，不需要页面内预览
  const downloadDiagnostics = (): void => {
    downloadUrl(diagnosticsBundleUrl(), 'brain-diagnostics.zip')
  }

  const busy = controls.workingBusy ?? actions.busy

  // 停止一个有「在跑依赖者」的单元时先确认：否则依赖它的服务会无声失去后端
  const handleAction = (name: string, action: 'start' | 'stop' | 'restart'): void => {
    if (action === 'stop') {
      const runningDependents = feed.units
        .filter((unit) => unit.running && (unit.depends ?? []).includes(name))
        .map((unit) => unit.name)
      if (runningDependents.length > 0) {
        dialogs.setStopUnit({ name, dependents: runningDependents })
        return
      }
    }
    void actions.act(name, action)
  }

  const confirmClearLog = async (): Promise<void> => {
    try {
      await logDock.clearLogNow()
    } catch (error) {
      actions.setActionError(`${logDock.logName ?? '日志'} 清空失败：${reasonOf(error)}`)
    } finally {
      dialogs.closeDialog('clearLog')
    }
  }

  const focusAbnormal = (): void => {
    document.querySelector<HTMLElement>('article.bc-card[data-abnormal="true"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const now = Date.now()
  const detailUnit = findDetailUnit(feed.units, dialogs.detailName)

  // 管理器没起来时首次拉历史会失败；面板一旦恢复（overview 到手）就自动补拉一次
  useEffect(() => {
    if (feed.overview !== null && history === null) void refreshHistory()
  }, [feed.overview, history, refreshHistory])

  // 恢复上次日志：仅在开关打开、单元仍存在、当前没有打开日志时执行一次
  useEffect(() => {
    if (!feed.loaded || !prefs.prefs.logDockOpen || prefs.prefs.lastLogUnit === '') return
    if (logDock.logName !== null) return
    if (!feed.units.some((unit) => unit.name === prefs.prefs.lastLogUnit)) return
    logDock.readLog(prefs.prefs.lastLogUnit)
  }, [feed.loaded, feed.units, prefs.prefs.logDockOpen, prefs.prefs.lastLogUnit, logDock.logName, logDock.readLog])

  return (
    <div className="bc-root" data-view={graphOpen ? 'graph' : settingsOpen ? 'settings' : undefined}>
      <div className="bc-scroll">
        <div className="bc-inner">
          <PanelHeader
            unitsCount={feed.units.length}
            runningCount={units.running}
            autostart={feed.autostart}
            abnormalCount={units.abnormalCount}
            cronAlerts={cronAlerts}
            diskFree={disk.diskFree}
            diskPercent={disk.diskPercent}
            diskThresholds={disk.diskThresholds}
            refreshing={feed.refreshing}
            busy={busy}
            graphOpen={graphOpen}
            settingsOpen={settingsOpen}
            onFocusAbnormal={focusAbnormal}
            onOpenIndex={dialogs.openIndex}
            onOpenStorage={dialogs.openStorage}
            onOpenGraph={() => {
              setGraphOpen((open) => !open)
              setSettingsOpen(false)
            }}
            onOpenSettings={() => {
              setSettingsOpen((open) => !open)
              setGraphOpen(false)
            }}
            onRefresh={() => void feed.load(true)}
            onBackup={() => void actions.backup()}
            onPrune={dialogs.openBackup}
            onCaches={dialogs.openCache}
            onAutoRecover={dialogs.openAutoRecover}
            onCheckup={dialogs.openCheckup}
            onDependencies={dialogs.openDependency}
            onDiagnostics={downloadDiagnostics}
            onToggleAutostart={() => void controls.toggleAutostart()}
            onShutdown={dialogs.openShutdown}
          />

          {settingsOpen ? (
            <SettingsPage
              onBack={() => setSettingsOpen(false)}
              onDiskThresholdsChanged={disk.setDiskThresholds}
            />
          ) : graphOpen ? (
            <GraphView onBack={() => setGraphOpen(false)} />
          ) : (
          <>
          <ConsoleNotices
            connectionError={feed.connectionError}
            apiBase={apiBaseUrl()}
            busy={busy}
            actionError={actions.actionError}
            onStartManager={() => void controls.startManager()}
            onRetry={() => void feed.load(true)}
            onDismissActionError={() => actions.setActionError(null)}
          />

          {feed.overview !== null && (
            <OverviewTiles
              overview={feed.overview}
              now={now}
              history={history}
              onOpenTrend={(key) => dialogs.setTrend(key)}
            />
          )}

          {!feed.loaded ? (
            <div className="bc-loading">
              <StateDot state="ongoing" />
              正在连接 brain_manager…
            </div>
          ) : feed.units.length === 0 ? (
            feed.connectionError === null ? <div className="bc-empty">管理器没有返回受管单元</div> : null
          ) : (
            units.groups.map((group) => (
              <UnitSection
                key={group}
                group={group}
                members={feed.units.filter((unit) => unit.group === group)}
                now={now}
                busy={busy}
                logName={logDock.logName}
                dependents={units.dependentsByUnit}
                onLog={logDock.toggleLog}
                onAction={handleAction}
                onStartAll={(group) => void actions.startGroup(group)}
                onStopAll={(group) => dialogs.setStopGroup({
                  group,
                  names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name),
                })}
                onRestartAll={(group) => dialogs.setRestartGroup({
                  group,
                  names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name),
                })}
                onToggleEnabled={(name, enabled) => void actions.setUnitEnabled(name, enabled)}
                onAdopt={(name) => void actions.adoptUnit(name)}
                onDetail={(name) => dialogs.setDetailName(name)}
                collapsed={prefs.prefs.collapsedGroups.includes(group)}
                onToggleCollapse={prefs.toggleGroupCollapsed}
              />
            ))
          )}
          </>
          )}
        </div>
      </div>

      <ConsoleDialogs
        open={dialogs.open}
        trend={dialogs.trend}
        detailUnit={detailUnit}
        stopGroup={dialogs.stopGroup}
        restartGroup={dialogs.restartGroup}
        stopUnit={dialogs.stopUnit}
        units={feed.units}
        dependentsByUnit={units.dependentsByUnit}
        history={history}
        now={now}
        running={units.running}
        busy={busy}
        actions={actions}
        logDock={logDock}
        onClose={dialogs.closeDialog}
        onCloseTrend={() => dialogs.setTrend(null)}
        onCloseDetail={() => dialogs.setDetailName(null)}
        onCloseStopGroup={() => dialogs.setStopGroup(null)}
        onCloseRestartGroup={() => dialogs.setRestartGroup(null)}
        onCloseStopUnit={() => dialogs.setStopUnit(null)}
        onOpenFailed={dialogs.showFailed}
        onOpenUnit={(name) => { dialogs.closeDialog('dependency'); dialogs.setDetailName(name) }}
        onChanged={() => void feed.load()}
        onShutdown={() => void controls.shutdownManager()}
        onClearLog={() => void confirmClearLog()}
      />

    </div>
  )
}
