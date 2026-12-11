import type { JSX } from 'react'
/** 连接失败与动作错误提示。 */
import { Button } from './primitives.ts'

export interface ConsoleNoticesProps {
  connectionError: string | null
  apiBase: string
  busy: string | null
  actionError: string | null
  onStartManager: () => void
  onRetry: () => void
  onDismissActionError: () => void
}

/**
 * 渲染顶部提示条。
 * @param props - 连接错误、动作错误与回调
 * @returns 提示条（没有错误时返回空片段）
 */
export function ConsoleNotices(props: ConsoleNoticesProps): JSX.Element {
  const {
    connectionError, apiBase, busy, actionError, onStartManager, onRetry, onDismissActionError,
  } = props

  return (
    <>
      {connectionError !== null && (
        <div className="bc-notice" data-kind="connection" role="status">
          <div className="bc-notice-body">
            <span className="bc-notice-title">无法连接 brain_manager（{apiBase}）</span>
            <span className="bc-notice-text">
              {connectionError}。面板是管理器的前端，管理器没跑时无法启停单元，可由宿主代为拉起
            </span>
          </div>
          <div className="bc-notice-actions">
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={onStartManager}>
              {busy === 'manager' ? '启动中…' : '启动管理器'}
            </Button>
            <Button size="sm" variant="ghost" onClick={onRetry}>重试</Button>
          </div>
        </div>
      )}

      {actionError !== null && (
        <div className="bc-notice" data-kind="action" role="status">
          <div className="bc-notice-body">
            <span className="bc-notice-text">{actionError}</span>
          </div>
          <div className="bc-notice-actions">
            <Button size="sm" variant="ghost" onClick={onDismissActionError}>知道了</Button>
          </div>
        </div>
      )}
    </>
  )
}
