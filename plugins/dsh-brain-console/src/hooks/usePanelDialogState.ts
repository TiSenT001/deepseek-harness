/** 面板弹窗状态：只负责开关与关闭分发，不含业务数据。 */
import { useState } from 'react'
import type { Unit } from '../ui/types.ts'
import type { PanelDialogKey } from '../ui/ConsoleDialogs.tsx'
import type { MetricKey } from '../ui/metrics.ts'

/** 弹窗开关集合。 */
export interface PanelDialogOpen {
  backup: boolean
  cache: boolean
  failed: boolean
  index: boolean
  autoRecover: boolean
  checkup: boolean
  storage: boolean
  dependency: boolean
  clearLog: boolean
  shutdown: boolean
}

export interface PanelDialogState {
  open: PanelDialogOpen
  trend: MetricKey | null
  detailName: string | null
  stopGroup: { group: string; names: string[] } | null
  restartGroup: { group: string; names: string[] } | null
  stopUnit: { name: string; dependents: string[] } | null
  setTrend: (key: MetricKey | null) => void
  setDetailName: (name: string | null) => void
  setStopGroup: (value: { group: string; names: string[] } | null) => void
  setRestartGroup: (value: { group: string; names: string[] } | null) => void
  setStopUnit: (value: { name: string; dependents: string[] } | null) => void
  openBackup: () => void
  openCache: () => void
  openFailed: () => void
  openIndex: () => void
  openAutoRecover: () => void
  openCheckup: () => void
  openStorage: () => void
  openDependency: () => void
  openClearLog: () => void
  openShutdown: () => void
  closeDialog: (key: PanelDialogKey) => void
  /** 从趋势对话框跳到失败边明细 */
  showFailed: () => void
}

/**
 * 管理面板弹窗开关。
 * @returns 开关状态与操作
 */
export function usePanelDialogState(): PanelDialogState {
  const [backupOpen, setBackupOpen] = useState(false)
  const [cacheOpen, setCacheOpen] = useState(false)
  const [failedOpen, setFailedOpen] = useState(false)
  const [indexOpen, setIndexOpen] = useState(false)
  const [autoRecoverOpen, setAutoRecoverOpen] = useState(false)
  const [checkupOpen, setCheckupOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [dependencyOpen, setDependencyOpen] = useState(false)
  const [clearLogOpen, setClearLogOpen] = useState(false)
  const [shutdownOpen, setShutdownOpen] = useState(false)
  const [trend, setTrend] = useState<MetricKey | null>(null)
  const [detailName, setDetailName] = useState<string | null>(null)
  const [stopGroup, setStopGroup] = useState<{ group: string; names: string[] } | null>(null)
  const [restartGroup, setRestartGroup] = useState<{ group: string; names: string[] } | null>(null)
  const [stopUnit, setStopUnit] = useState<{ name: string; dependents: string[] } | null>(null)

  const open = {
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

  return {
    open, trend, detailName, stopGroup, restartGroup, stopUnit,
    setTrend, setDetailName, setStopGroup, setRestartGroup, setStopUnit,
    openBackup: () => setBackupOpen(true),
    openCache: () => setCacheOpen(true),
    openFailed: () => setFailedOpen(true),
    openIndex: () => setIndexOpen(true),
    openAutoRecover: () => setAutoRecoverOpen(true),
    openCheckup: () => setCheckupOpen(true),
    openStorage: () => setStorageOpen(true),
    openDependency: () => setDependencyOpen(true),
    openClearLog: () => setClearLogOpen(true),
    openShutdown: () => setShutdownOpen(true),
    closeDialog,
    showFailed: () => { setTrend(null); setFailedOpen(true) },
  }
}

/** 单元详情弹窗的目标单元。 */
export function findDetailUnit(units: Unit[], detailName: string | null): Unit | undefined {
  return detailName === null ? undefined : units.find((unit) => unit.name === detailName)
}
