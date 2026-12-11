import type { JSX } from 'react'
/** 定时任务页：心跳、过期/失效告警与过滤。 */
import { useState } from 'react'
import { Button } from '../primitives.ts'
import type { IndexHealth } from '../types.ts'

export interface IndexCronPanelProps {
  health: IndexHealth
  busy: boolean
  onPrune: () => Promise<void>
}

/**
 * 渲染定时任务页。
 * @param props - 健康数据、忙碌状态与清理回调
 * @returns 定时任务面板
 */
export function IndexCronPanel({ health, busy, onPrune }: IndexCronPanelProps): JSX.Element {
  const [armedPrune, setArmedPrune] = useState(false)
  const [cronQuery, setCronQuery] = useState('')
  const [cronBucket, setCronBucket] = useState<'all' | 'ok' | 'stale' | 'zombie'>('all')

  const allCrons = health.crons_all ?? []
  const zombieNames = new Set((health.zombie_crons ?? []).map((cron) => cron.name))
  const staleNames = new Set((health.stale_crons ?? []).map((cron) => cron.name))
  const cronFilterActive = cronQuery.trim() !== '' || cronBucket !== 'all'
  const filteredCrons = allCrons
    .filter((cron) => cronQuery.trim() === '' || cron.name.includes(cronQuery.trim()))
    .filter((cron) => {
      if (cronBucket === 'all') return true
      if (cronBucket === 'zombie') return zombieNames.has(cron.name)
      if (cronBucket === 'stale') return staleNames.has(cron.name)
      return cron.status === 'ok'
    })
    .sort((left, right) => (right.age_hours ?? Number.POSITIVE_INFINITY) - (left.age_hours ?? Number.POSITIVE_INFINITY))

  const prune = async (): Promise<void> => {
    await onPrune()
    setArmedPrune(false)
  }

  return (
    <div className="bc-tab-panel" role="tabpanel" aria-label="定时任务">
      <section className="bc-tab-section">
        <h4>管道心跳 <span className="bc-index-note">cron 是否按时跑</span></h4>
        {(health.crons ?? []).length === 0 && (
          <div className="bc-index-row"><span>暂无心跳数据</span><strong>—</strong></div>
        )}
        {((health.stale_crons ?? []).length > 0 || (health.zombie_crons ?? []).length > 0) && (
          <div className="bc-cron-alert">
            {(health.stale_crons ?? []).length > 0 && (
              <span className="bc-cron-alert-text bc-index-warn">
                {health.stale_crons?.length} 个定时任务超过
                {' '}{health.cron_thresholds?.stale_factor ?? 1.5} 倍周期或
                {' '}{health.cron_thresholds?.stale_hours ?? 72} 小时未运行
              </span>
            )}
            {(health.zombie_crons ?? []).length > 0 && (
              <span className="bc-cron-alert-text">
                {health.zombie_crons?.length} 条失效心跳（代码里已无此任务）
              </span>
            )}
            {(health.zombie_crons ?? []).length > 0 && (
              armedPrune ? (
                <span className="bc-cron-alert-actions">
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void prune()}>
                    确认清理 {health.zombie_crons?.length} 条
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setArmedPrune(false)}>
                    取消
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setArmedPrune(true)}>
                  清理失效心跳…
                </Button>
              )
            )}
          </div>
        )}
        {(health.crons ?? []).map((cron) => (
          <div className="bc-cron-row" key={cron.name} data-status={cron.status}>
            <span className="bc-cron-dot" aria-hidden="true" />
            <span className="bc-cron-name">{cron.name}</span>
            <span className="bc-cron-age">
              {cron.age_hours === null ? '从未运行' : `${cron.age_hours} 小时前`}
            </span>
            <span className="bc-cron-interval">每 {cron.interval_h} 小时</span>
          </div>
        ))}
        {allCrons.length > 0 && (
          <details className="bc-cron-all" open={cronFilterActive || undefined}>
            <summary>
              全部定时任务（{allCrons.length}）
              {cronFilterActive && <span className="bc-cron-filter-count"> · 筛选 {filteredCrons.length}</span>}
            </summary>
            <div className="bc-cron-filter">
              <input
                className="bc-cron-filter-input"
                value={cronQuery}
                placeholder="筛选任务名"
                onChange={(event) => setCronQuery(event.target.value)}
              />
              {([
                ['all', '全部'],
                ['ok', '正常'],
                ['stale', '过期'],
                ['zombie', '失效'],
              ] as const).map(([bucket, label]) => (
                <Button
                  key={bucket}
                  size="sm"
                  variant={cronBucket === bucket ? 'outline' : 'ghost'}
                  onClick={() => setCronBucket(bucket)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="bc-cron-all-list">
              {filteredCrons.map((cron) => {
                const zombie = zombieNames.has(cron.name)
                return (
                  <div
                    className="bc-cron-row"
                    key={`all-${cron.name}`}
                    data-status={cron.status}
                    data-zombie={zombie ? 'true' : undefined}
                  >
                    <span className="bc-cron-dot" aria-hidden="true" />
                    <span className="bc-cron-name">
                      {cron.name}
                      {zombie && <span className="bc-cron-flag">已失效</span>}
                    </span>
                    <span className="bc-cron-age">
                      {cron.age_hours === null ? '从未运行' : `${cron.age_hours} 小时前`}
                    </span>
                    <span className="bc-cron-interval">{cron.last_run_at ?? '—'}</span>
                  </div>
                )
              })}
              {filteredCrons.length === 0 && (
                <div className="bc-index-row"><span>没有匹配的任务</span><strong>0</strong></div>
              )}
            </div>
          </details>
        )}
      </section>
    </div>
  )
}
