import type { JSX } from 'react'
/** 概览页：向量覆盖、领域覆盖、重试队列。 */
import { Coverage } from './Coverage.tsx'
import { num } from './constants.ts'
import type { IndexHealth } from '../types.ts'

export interface IndexOverviewPanelProps {
  health: IndexHealth
}

/**
 * 渲染索引概览页。
 * @param props - 索引健康数据
 * @returns 概览面板
 */
export function IndexOverviewPanel({ health }: IndexOverviewPanelProps): JSX.Element {
  const percent = health.notes !== null && health.notes > 0 && health.vec.total !== null
    ? Math.min(100, (health.vec.total / health.notes) * 100)
    : null

  return (
    <div className="bc-tab-panel" role="tabpanel" aria-label="概览">
      <section className="bc-tab-section">
        <h4>笔记向量 <span className="bc-index-note">vec_cache</span></h4>
        <div className="bc-index-row">
          <span>已向量 / 总笔记</span>
          <strong>{num(health.vec.total)} / {num(health.notes)}</strong>
        </div>
        <Coverage percent={percent} />
        <div className="bc-index-row">
          <span>缺少向量</span>
          <strong className={health.vec.missing ? 'bc-index-warn' : ''}>
            {num(health.vec.missing)} 篇
            {(health.vec.missing_sample ?? []).length > 0 && (
              <span className="bc-index-sample" title={(health.vec.missing_sample ?? []).join('\n')}>
                （如 {health.vec.missing_sample[0]}）
              </span>
            )}
          </strong>
        </div>
        {(health.vec.empty ?? 0) > 0 && (
          <div className="bc-index-row">
            <span>空笔记（0 字节，不需向量）</span>
            <strong>{num(health.vec.empty)} 篇</strong>
          </div>
        )}
        <div className="bc-index-row">
          <span>最近 24h 更新</span>
          <strong>{num(health.vec.fresh_24h)} 篇</strong>
        </div>
        <div className="bc-index-row">
          <span>最后写入</span>
          <strong>{health.vec.last_indexed_at ?? '—'}</strong>
        </div>
        <div className="bc-index-row">
          <span>孤儿向量（笔记已删）</span>
          <strong>{num(health.vec.orphans)}</strong>
        </div>
      </section>

      <section className="bc-tab-section">
        <h4>按领域覆盖 <span className="bc-index-note">向量 / 笔记</span></h4>
        {(health.by_domain ?? []).length === 0 && (
          <div className="bc-index-row"><span>暂无领域数据</span><strong>—</strong></div>
        )}
        {(health.by_domain ?? []).map((bucket) => {
          const bucketPercent = bucket.total > 0 ? (bucket.covered / bucket.total) * 100 : 0
          return (
            <div className="bc-index-domain-row" key={bucket.name}>
              <span className="bc-index-domain-name" title={bucket.name}>{bucket.name}</span>
              <div className="bc-index-domain-bar"><div style={{ width: `${bucketPercent}%` }} /></div>
              <span className={bucket.missing > 0 ? 'bc-index-warn' : ''}>
                {bucket.covered} / {bucket.total}
              </span>
            </div>
          )
        })}
      </section>

      <section className="bc-tab-section">
        <h4>重试队列</h4>
        <div className="bc-index-row">
          <span>embed_pending</span>
          <strong>{num(health.pending)} 篇</strong>
        </div>
        <div className="bc-index-row">
          <span>库大小</span>
          <strong>{num(health.db_size_mb, ' MB')}</strong>
        </div>
      </section>
    </div>
  )
}
