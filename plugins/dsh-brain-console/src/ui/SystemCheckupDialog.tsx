import type { JSX } from 'react'
/**
 * 系统体检：跑 `tools/system_checkup.py --json` 的四类只读检查。
 *
 * 空表 / 孤儿表 / 膨胀表来自 sqlite 统计与源码 grep，约 2 秒；结果只读展示，
 * 不提供任何清理动作（DROP 表这类操作留给命令行）。每次体检会留一行摘要，
 * 本对话框展示「较上次」对比与最近几次历史；膨胀表可下钻看列结构与行数。
 */
import { useState } from 'react'
import { Button, IconEllipsis, Menu } from './primitives.ts'
import { Dialog } from './Dialog.tsx'
import { useCopy } from './useCopy.ts'
import { CheckupSummary } from './checkup/CheckupSummary.tsx'
import { CheckupTables } from './checkup/CheckupTables.tsx'
import { CheckupHistory } from './checkup/CheckupHistory.tsx'
import { buildSummary } from './checkup/format.ts'
import { useSystemCheckup } from './checkup/useSystemCheckup.ts'

export interface SystemCheckupDialogProps {
  /** 关闭对话框。 */
  onClose: () => void
}

/**
 * 渲染系统体检对话框。
 * @param props - 关闭回调
 * @returns 对话框元素（挂载即跑一次，可重跑）
 */
export function SystemCheckupDialog({ onClose }: SystemCheckupDialogProps): JSX.Element {
  const { result, running, error, clearing, setError, run, clearHistory } = useSystemCheckup()
  const { copied, copy } = useCopy()
  const [menuOpen, setMenuOpen] = useState(false)

  const report = result?.ok ? result.report : undefined
  const history = result?.history ?? []
  const problemCount = report === undefined
    ? 0
    : report.orphan_tables.length + report.empty_unknown.length + report.bloated_tables.length

  const copySummary = async (): Promise<void> => {
    const ok = await copy(buildSummary(result))
    if (!ok) setError('复制失败：浏览器拒绝了剪贴板写入')
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="系统体检"
      closeLabel="关闭"
      description="只读检查：空表 / 孤儿表 / 膨胀表；不会修改任何数据"
      footer={(
        <>
          <Button size="sm" variant="ghost" disabled={running} onClick={() => void copySummary()}>
            {copied ? '已复制' : '复制摘要'}
          </Button>
          <Menu
            open={menuOpen}
            anchor={(
              <Button
                size="sm"
                variant="ghost"
                className="bc-icon-btn"
                icon={<IconEllipsis size={16} />}
                aria-label="更多体检操作"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={running}
                onClick={() => setMenuOpen((value) => !value)}
              />
            )}
            items={[{ id: 'rerun', label: '重新体检' }]}
            onSelect={(id) => {
              setMenuOpen(false)
              if (id === 'rerun') void run()
            }}
            onClose={() => setMenuOpen(false)}
            align="end"
            side="bottom"
            portal
          />
          <Button size="sm" variant="ghost" onClick={onClose}>关闭</Button>
        </>
      )}
    >
      {error !== null && <div className="bc-backup-error">{error}</div>}
      {result !== null && !result.ok && <div className="bc-backup-error">{result.error ?? '体检失败'}</div>}
      {running && result === null && <div className="bc-backup-empty">体检中…（约 2 秒）</div>}
      {report !== undefined && (
        <div className="bc-checkup">
          <CheckupSummary result={result} />
          {problemCount === 0 && (
            <div className="bc-backup-done" role="status">没有发现需要处理的问题。</div>
          )}
          <CheckupTables report={report} />
          <CheckupHistory
            history={history}
            report={report}
            clearing={clearing}
            onClear={clearHistory}
            onError={setError}
          />
        </div>
      )}
    </Dialog>
  )
}
