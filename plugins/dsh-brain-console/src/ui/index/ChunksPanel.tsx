import type { JSX } from 'react'
/** 分块页：分块索引覆盖。 */
import { num } from './constants.ts'
import type { IndexHealth } from '../types.ts'

export interface IndexChunksPanelProps {
  health: IndexHealth
}

/**
 * 渲染分块索引页。
 * @param props - 索引健康数据
 * @returns 分块面板
 */
export function IndexChunksPanel({ health }: IndexChunksPanelProps): JSX.Element {
  const stale = health.chunks.stale_days
  return (
    <div className="bc-tab-panel" role="tabpanel" aria-label="分块">
      <section className="bc-tab-section">
        <h4>分块索引 <span className="bc-index-note">chunk_index</span></h4>
        <div className="bc-index-row">
          <span>已分块笔记 / 总笔记</span>
          <strong>{num(health.chunks.notes)} / {num(health.notes)}</strong>
        </div>
        {(health.chunks.empty ?? 0) > 0 && (
          <div className="bc-index-row">
            <span>空笔记（0 字节，不需分块）</span>
            <strong>{num(health.chunks.empty)} 篇</strong>
          </div>
        )}
        <div className="bc-index-row">
          <span>缺少分块</span>
          <strong className={health.chunks.missing ? 'bc-index-warn' : ''}>
            {num(health.chunks.missing)} 篇
            {(health.chunks.missing_sample ?? []).length > 0 && (
              <span className="bc-index-sample" title={(health.chunks.missing_sample ?? []).join('\n')}>
                （如 {(health.chunks.missing_sample ?? [])[0]}）
              </span>
            )}
          </strong>
        </div>
        <div className="bc-index-row">
          <span>分块总数</span>
          <strong>{num(health.chunks.rows)}</strong>
        </div>
        <div className="bc-index-row">
          <span>最后索引</span>
          <strong>
            {health.chunks.last_indexed_at ?? '—'}
            {stale !== null && stale !== undefined && (
              <span className="bc-index-sample"> · 最后内容变化 {stale} 天前</span>
            )}
          </strong>
        </div>
      </section>
      <div className="bc-tab-hint">补分块缺失、增量/强制重建在「手动补嵌」页。</div>
    </div>
  )
}
