import type { JSX } from 'react'
/**
 * 索引与嵌入状态：回答「知识真的进脑子了吗」，并提供补嵌 / 重建入口。
 *
 * 内容按关注点拆成四个标签页：概览（向量 + 领域 + 重试队列）、分块、定时任务
 * （心跳与失效心跳清理）、手动补嵌（动作与任务进度）。只读部分展示三条链路
 * 的最新覆盖；动作部分触发管理器里的后台任务，运行期间每秒轮询一次进度
 * （完成数 / 总数 / 当前笔记 / 失败 / ETA）。上次停留的标签会被记住。
 */
import { useEffect, useState } from 'react'
import { Button } from './primitives.ts'
import { Dialog } from './Dialog.tsx'
import { TAB_KEYS, TAB_LABELS, readStoredTab, storeTab, type TabKey } from './index/constants.ts'
import { IndexChunksPanel } from './index/ChunksPanel.tsx'
import { IndexCronPanel } from './index/CronPanel.tsx'
import { IndexEmbedPanel } from './index/EmbedPanel.tsx'
import { IndexOverviewPanel } from './index/OverviewPanel.tsx'
import { useIndexHealth } from './index/useIndexHealth.ts'

export interface IndexHealthDialogProps {
  /** 关闭对话框。 */
  onClose: () => void
}

/**
 * 渲染索引与嵌入状态对话框。
 * @param props - 关闭回调
 * @returns 对话框元素（挂载即拉一次状态，运行中每秒刷新）
 */
export function IndexHealthDialog({ onClose }: IndexHealthDialogProps): JSX.Element {
  const { health, job, error, busy, load, run, pruneZombies, cancel } = useIndexHealth()
  const [tab, setTab] = useState<TabKey>(() => readStoredTab())

  useEffect(() => { storeTab(tab) }, [tab])

  const running = job?.state === 'running'
  const cronAlerts = (health?.stale_crons ?? []).length + (health?.zombie_crons ?? []).length

  return (
    <Dialog open onClose={onClose} title="索引与嵌入" closeLabel="关闭"
      description="只读状态 + 手动补嵌；任务在管理器后台跑，关掉面板也会继续"
      footer={(
        <>
          <Button size="sm" variant="ghost" onClick={() => void load()}>刷新</Button>
          <Button size="sm" variant="ghost" onClick={onClose}>关闭</Button>
        </>
      )}>
      {error !== null && <div className="bc-backup-error">{error}</div>}
      {health === null && error === null && <div className="bc-backup-empty">读取中…</div>}
      {health !== null && (
        <div className="bc-index-health" data-tab={tab}>
          <div className="bc-tabs" role="tablist" aria-label="索引与嵌入分区">
            {TAB_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className="bc-tab"
                data-active={tab === key || undefined}
                onClick={() => setTab(key)}
              >
                {TAB_LABELS[key]}
                {key === 'crons' && cronAlerts > 0 && <span className="bc-tab-dot" data-tone="warn" aria-hidden="true" />}
                {key === 'embed' && running && <span className="bc-tab-dot" aria-hidden="true" />}
              </button>
            ))}
          </div>

          {tab === 'overview' && <IndexOverviewPanel health={health} />}
          {tab === 'chunks' && <IndexChunksPanel health={health} />}
          {tab === 'crons' && <IndexCronPanel health={health} busy={busy} onPrune={pruneZombies} />}
          {tab === 'embed' && (
            <IndexEmbedPanel
              health={health}
              job={job}
              busy={busy}
              running={running}
              onRun={run}
              onCancel={() => void cancel()}
            />
          )}
        </div>
      )}
    </Dialog>
  )
}
