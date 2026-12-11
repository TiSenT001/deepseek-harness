import type { JSX } from 'react'
/** 手动补嵌页：动作按钮与任务进度。 */
import { Button } from '../primitives.ts'
import { Coverage } from './Coverage.tsx'
import { num } from './constants.ts'
import type { EmbedJobStatus, IndexHealth } from '../types.ts'

/** 运行中的任务：进度条 + 计数 + 当前笔记 + 取消。 */
function JobProgress({ job, onCancel }: { job: EmbedJobStatus; onCancel: () => void }): JSX.Element {
  const percent = job.total > 0 ? Math.min(100, (job.done / job.total) * 100) : 0
  const summary = job.state === 'running'
    ? `${job.done} / ${job.total} 篇 · 失败 ${job.failed} · 已用 ${job.elapsed_s ?? 0}s${job.eta_s === null ? '' : ` · 预计剩余 ${job.eta_s}s`}`
    : job.state === 'done'
      ? `完成：${job.done} / ${job.total} 篇，失败 ${job.failed}`
      : job.state === 'cancelled'
        ? `已取消：处理到 ${job.done} / ${job.total} 篇`
        : `出错：${job.error ?? '未知原因'}`
  return (
    <div className="bc-embed-job">
      <div className="bc-embed-job-head">
        <strong>{job.label ?? job.mode}</strong>
        <span>{summary}</span>
        {job.state === 'running' && (
          <Button size="sm" variant="ghost" onClick={onCancel}>取消</Button>
        )}
      </div>
      <Coverage percent={percent} />
      {job.current !== null && job.state === 'running' && (
        <div className="bc-embed-current" title={job.current}>当前：{job.current}</div>
      )}
      {job.failures.length > 0 && (
        <details className="bc-embed-failures">
          <summary>失败 {job.failed} 篇（点开看前 {job.failures.length} 条）</summary>
          <ul>
            {job.failures.map((item) => (
              <li key={item.path}><code>{item.path}</code> — {item.reason}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export interface IndexEmbedPanelProps {
  health: IndexHealth
  job: EmbedJobStatus | null
  busy: boolean
  running: boolean
  onRun: (mode: string) => void
  onCancel: () => void
}

/**
 * 渲染手动补嵌页。
 * @param props - 健康数据、任务状态与动作
 * @returns 补嵌面板
 */
export function IndexEmbedPanel({ health, job, busy, running, onRun, onCancel }: IndexEmbedPanelProps): JSX.Element {
  return (
    <div className="bc-tab-panel" role="tabpanel" aria-label="手动补嵌">
      <section className="bc-tab-section">
        <h4>手动补嵌</h4>
        <div className="bc-embed-actions">
          <Button size="sm" variant="ghost" disabled={busy || running || (health.vec.missing ?? 0) === 0}
            onClick={() => onRun('vec:fill')}>
            补向量缺失（{num(health.vec.missing)} 篇）
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || running}
            onClick={() => onRun('vec:rebuild')}>
            全量重建向量（{num(health.notes)} 篇）
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || running}
            onClick={() => onRun('chunk:rebuild')}>
            分块增量重建（{num(health.notes)} 篇）
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || running}
            title="忽略内容哈希，逐篇重建全部分块（会重写数万分块行）；数十秒到数分钟，期间可取消"
            onClick={() => onRun('chunk:force')}>
            分块全量重建（强制）
          </Button>
          {(health.chunks.missing ?? 0) > 0 && (
            <Button size="sm" variant="ghost" disabled={busy || running}
              onClick={() => onRun('chunk:fill')}>
              补分块缺失（{num(health.chunks.missing)} 篇）
            </Button>
          )}
        </div>
        {job !== null && job.state !== 'idle' && <JobProgress job={job} onCancel={onCancel} />}
        <div className="bc-tab-hint">任务在管理器后台跑，关掉面板也会继续；进度每秒刷新。</div>
      </section>
    </div>
  )
}
