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
import {
  apiBaseUrl, diagnosticsBundleUrl, loadBackups, loadCaches, loadFailedEdges, loadIndexHealth, postManager, pruneBackups, pruneCaches, restoreBackup,
} from './api.ts'
import { useConsoleActions } from './hooks/useConsoleActions.ts'
import { useConsoleFeed } from './hooks/useConsoleFeed.ts'
import { useHistory } from './hooks/useHistory.ts'
import { useLogDock } from './hooks/useLogDock.ts'
import { useDiskAlert } from './hooks/useDiskAlert.ts'
import { useConsoleShortcuts } from './hooks/useConsoleShortcuts.ts'
import { loadPrefs, savePrefs, subscribePrefs } from './prefs.ts'
import { reasonOf } from './ui/errors.ts'
import { SettingsPage } from './ui/SettingsPage.tsx'
import { downloadUrl } from './ui/download.ts'
import { GraphView } from './ui/GraphView.tsx'
import { IndexHealthDialog } from './ui/IndexHealthDialog.tsx'
import { Button, StateDot } from './ui/primitives.ts'
import { OverviewTiles } from './ui/StatTiles.tsx'
import { UnitSection } from './ui/UnitSection.tsx'
import { PanelHeader } from './ui/PanelHeader.tsx'
import { ConsoleDialogs, type PanelDialogKey } from './ui/ConsoleDialogs.tsx'
import { ConsoleNotices } from './ui/ConsoleNotices.tsx'
import { metricSpec, type MetricKey } from './ui/metrics.ts'
import { ensureConsoleStyles } from './ui/styles.ts'
import type { Overview, Unit } from './ui/types.ts'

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

  const disk = useDiskAlert(feed.updatedAt)
  useConsoleShortcuts({ refresh: () => void feed.load(true), closeLog: logDock.closeLog })

  // 弹窗开关（只属于页面）
  const [backupOpen, setBackupOpen] = useState(false)
  const [cacheOpen, setCacheOpen] = useState(false)
  const [failedOpen, setFailedOpen] = useState(false)
  const [indexOpen, setIndexOpen] = useState(false)
  const [cronAlerts, setCronAlerts] = useState<{ stale: number; zombies: number } | null>(null)
  const [autoRecoverOpen, setAutoRecoverOpen] = useState(false)
  const [checkupOpen, setCheckupOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [dependencyOpen, setDependencyOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [graphOpen, setGraphOpen] = useState(false)
  const [uiPrefs, setUiPrefs] = useState(() => loadPrefs())
  const [trend, setTrend] = useState<MetricKey | null>(null)
  const [detailName, setDetailName] = useState<string | null>(null)
  const [stopGroup, setStopGroup] = useState<{ group: string; names: string[] } | null>(null)
  const [restartGroup, setRestartGroup] = useState<{ group: string; names: string[] } | null>(null)
  const [stopUnit, setStopUnit] = useState<{ name: string; dependents: string[] } | null>(null)
  const [clearLogOpen, setClearLogOpen] = useState(false)
  const [shutdownOpen, setShutdownOpen] = useState(false)

  // 诊断包：19998 的响应带 Content-Disposition，锚点点击即下载，不需要页面内预览
  const downloadDiagnostics = (): void => {
    downloadUrl(diagnosticsBundleUrl(), 'brain-diagnostics.zip')
  }

  // 开机启动开关（写 HKCU Run；管理器下次登录自启并按上次状态恢复服务）
  const [workingBusy, setWorkingBusy] = useState<string | null>(null)
  const toggleAutostart = async (): Promise<void> => {
    const autostart = feed.autostart
    if (autostart === null || !autostart.supported) return
    setWorkingBusy('autostart')
    actions.setActionError(null)
    try {
      await postManager('/autostart', { enabled: !autostart.enabled })
      await feed.load()
    } catch (error) {
      actions.setActionError(`开机启动设置失败：${reasonOf(error)}`)
    } finally {
      setWorkingBusy(null)
    }
  }

  // 管理器没跑时，由 DSH 宿主代为拉起（浏览器无法 spawn 进程）
  const startManager = async (): Promise<void> => {
    setWorkingBusy('manager')
    try {
      const res = await fetch('/brain-console/api/manager/start', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await feed.load()
    } finally {
      setWorkingBusy(null)
    }
  }

  // 关闭启动器：停掉全部在跑单元并结束管理器；之后面板会看到连接失败，可用「启动管理器」重新拉起
  const shutdownManager = async (): Promise<void> => {
    setWorkingBusy('manager-stop')
    try {
      await postManager('/manager/stop')
    } catch (error) {
      actions.setActionError(`关闭启动器失败：${reasonOf(error)}`)
    } finally {
      setWorkingBusy(null)
      setShutdownOpen(false)
    }
  }

  const busy = workingBusy ?? actions.busy

  // 停止一个有「在跑依赖者」的单元时先确认：否则依赖它的服务会无声失去后端
  const handleAction = (name: string, action: 'start' | 'stop' | 'restart'): void => {
    if (action === 'stop') {
      const runningDependents = feed.units
        .filter((unit) => unit.running && (unit.depends ?? []).includes(name))
        .map((unit) => unit.name)
      if (runningDependents.length > 0) {
        setStopUnit({ name, dependents: runningDependents })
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
      setClearLogOpen(false)
    }
  }

  const closeDialog = (key: PanelDialogKey): void => {
    switch (key) {
      case 'backup': setBackupOpen(false); break
      case 'cache': setCacheOpen(false); break
      case 'failed': setFailedOpen(false); break
      case 'index': setIndexOpen(false); break
      case 'autoRecover': setAutoRecoverOpen(false); break
      case 'checkup': setCheckupOpen(false); break
      case 'storage': setStorageOpen(false); break
      case 'dependency': setDependencyOpen(false); break
      case 'clearLog': setClearLogOpen(false); break
      case 'shutdown': setShutdownOpen(false); break
    }
  }

  const running = feed.units.filter((unit) => unit.running).length
  // 运行中但健康探测失败的单元：顶部给一个红 chip，点一下滚到第一张异常卡
  const abnormalCount = feed.units.filter((unit) => unit.state !== '运行中' && unit.state !== '已停止').length
  const focusAbnormal = (): void => {
    document.querySelector<HTMLElement>('article.bc-card[data-abnormal="true"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const rawGroups = Array.from(new Set(feed.units.map((unit) => unit.group)))
  // 用户自定义顺序优先；新出现的分组按后端顺序追加在后面
  const groups = [
    ...uiPrefs.groupOrder.filter((name) => rawGroups.includes(name)),
    ...rawGroups.filter((name) => !uiPrefs.groupOrder.includes(name)),
  ]
  const toggleGroupCollapsed = (group: string): void => {
    const collapsed = uiPrefs.collapsedGroups.includes(group)
    savePrefs({
      collapsedGroups: collapsed
        ? uiPrefs.collapsedGroups.filter((name) => name !== group)
        : [...uiPrefs.collapsedGroups, group],
    })
  }
  const autostartOn = feed.autostart?.supported === true && feed.autostart.enabled
  // 依赖反查：brain_server 被 mcp_server 依赖 → { brain_server: ['mcp_server'] }
  const dependentsByUnit: Record<string, string[]> = {}
  for (const unit of feed.units) {
    for (const dependency of unit.depends ?? []) {
      dependentsByUnit[dependency] = [...(dependentsByUnit[dependency] ?? []), unit.name]
    }
  }
  const now = Date.now()
  const detailUnit = detailName === null ? undefined : feed.units.find((unit) => unit.name === detailName)
  const openLog = logDock.log

  // 管理器没起来时首次拉历史会失败；面板一旦恢复（overview 到手）就自动补拉一次，
  // 否则 KPI 卡的趋势线要手动刷新页面才出现。
  useEffect(() => {
    if (feed.overview !== null && history === null) void refreshHistory()
  }, [feed.overview, history, refreshHistory])

  useEffect(() => subscribePrefs(setUiPrefs), [])

  // 恢复上次日志：仅在开关打开、单元仍存在、当前没有打开日志时执行一次
  useEffect(() => {
    if (!feed.loaded || !uiPrefs.logDockOpen || uiPrefs.lastLogUnit === '') return
    if (logDock.logName !== null) return
    if (!feed.units.some((unit) => unit.name === uiPrefs.lastLogUnit)) return
    logDock.readLog(uiPrefs.lastLogUnit)
  }, [feed.loaded, feed.units, uiPrefs.logDockOpen, uiPrefs.lastLogUnit, logDock.logName, logDock.readLog])

  // 定时任务健康度：顶部只显示计数，详情在「索引与嵌入」里；管理器不可达时保留上一次读数
  useEffect(() => {
    void (async () => {
      try {
        const health = await loadIndexHealth()
        setCronAlerts({
          stale: health.stale_crons?.length ?? 0,
          zombies: health.zombie_crons?.length ?? 0,
        })
      } catch {
        // 管理器短暂不可用：不清空读数，下次刷新再试
      }
    })()
  }, [feed.updatedAt])

  // 磁盘余量：低于 10GB 时顶部给告警；读取失败时保留上一次读数


  return (
    <div className="bc-root">
      <div className="bc-scroll">
        <div className="bc-inner">
          <PanelHeader
            unitsCount={feed.units.length}
            runningCount={running}
            autostart={feed.autostart}
            abnormalCount={abnormalCount}
            cronAlerts={cronAlerts}
            diskFree={disk.diskFree}
            diskPercent={disk.diskPercent}
            diskThresholds={disk.diskThresholds}
            updatedAt={feed.updatedAt}
            refreshing={feed.refreshing}
            busy={busy}
            onFocusAbnormal={focusAbnormal}
            onOpenIndex={() => setIndexOpen(true)}
            onOpenStorage={() => setStorageOpen(true)}
            onOpenGraph={() => setGraphOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onRefresh={() => void feed.load(true)}
            onBackup={() => void actions.backup()}
            onPrune={() => setBackupOpen(true)}
            onCaches={() => setCacheOpen(true)}
            onAutoRecover={() => setAutoRecoverOpen(true)}
            onCheckup={() => setCheckupOpen(true)}
            onDependencies={() => setDependencyOpen(true)}
            onDiagnostics={downloadDiagnostics}
            onToggleAutostart={() => void toggleAutostart()}
            onShutdown={() => setShutdownOpen(true)}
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
            onStartManager={() => void startManager()}
            onRetry={() => void feed.load(true)}
            onDismissActionError={() => actions.setActionError(null)}
          />

          {feed.overview !== null && (
            <OverviewTiles
              overview={feed.overview}
              now={now}
              history={history}
              onOpenTrend={(key) => setTrend(key)}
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
            groups.map((group) => (
              <UnitSection
                key={group}
                group={group}
                members={feed.units.filter((unit) => unit.group === group)}
                now={now}
                busy={busy}
                logName={logDock.logName}
                dependents={dependentsByUnit}
                onLog={logDock.toggleLog}
                onAction={handleAction}
                onStartAll={(group) => void actions.startGroup(group)}
                onStopAll={(group) => setStopGroup({
                  group,
                  names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name),
                })}
                onRestartAll={(group) => setRestartGroup({
                  group,
                  names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name),
                })}
                onToggleEnabled={(name, enabled) => void actions.setUnitEnabled(name, enabled)}
                onAdopt={(name) => void actions.adoptUnit(name)}
                onDetail={(name) => setDetailName(name)}
                collapsed={uiPrefs.collapsedGroups.includes(group)}
                onToggleCollapse={toggleGroupCollapsed}
              />
            ))
          )}
          </>
          )}
        </div>
      </div>

      <ConsoleDialogs
        open={{
          backup: backupOpen,
          cache: cacheOpen,
          failed: failedOpen,
          index: indexOpen,
          autoRecover: autoRecoverOpen,
          checkup: checkupOpen,
          storage: storageOpen,
          dependency: dependencyOpen,
          clearLog: clearLogOpen,
          shutdown: shutdownOpen,
        }}
        trend={trend}
        detailUnit={detailUnit}
        stopGroup={stopGroup}
        restartGroup={restartGroup}
        stopUnit={stopUnit}
        units={feed.units}
        dependentsByUnit={dependentsByUnit}
        history={history}
        now={now}
        running={running}
        busy={busy}
        actions={actions}
        logDock={logDock}
        onClose={closeDialog}
        onCloseTrend={() => setTrend(null)}
        onCloseDetail={() => setDetailName(null)}
        onCloseStopGroup={() => setStopGroup(null)}
        onCloseRestartGroup={() => setRestartGroup(null)}
        onCloseStopUnit={() => setStopUnit(null)}
        onOpenFailed={() => { setTrend(null); setFailedOpen(true) }}
        onOpenUnit={(name) => { setDependencyOpen(false); setDetailName(name) }}
        onChanged={() => void feed.load()}
        onShutdown={() => void shutdownManager()}
        onClearLog={() => void confirmClearLog()}
      />

    </div>
  )
}
