/** Pending-changes panel: staging, grouped changes, diff preview, and check-in. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmAction, ScmChange, ScmFileDiff } from '@deepseek-ai/dsh-scm/types'
import { DiffView } from '../DiffView.tsx'
import { statusColor, statusLetterKey } from '../format.ts'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the pending panel reads and the writes it starts. */
export interface PendingPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly changes: readonly ScmChange[]
  readonly diff: ScmFileDiff | null
  readonly diffPath: string | null
  readonly onToggleStage: (change: ScmChange) => void
  readonly onOpenDiff: (change: ScmChange) => void
  readonly onRun: (label: string, action: ScmAction) => void
  readonly onCheckin: () => void
  readonly pendingMessage: string
  readonly setPendingMessage: Dispatch<SetStateAction<string>>
}

/**
 * Render the pending-changes panel.
 * @param props - changes, the preview diff, and the panel's writes.
 * @returns the panel.
 */
export function PendingPanel(props: PendingPanelProps): ReactNode {
  const {
    t, busy, changes, diff, diffPath, onToggleStage, onOpenDiff, onRun, onCheckin, pendingMessage, setPendingMessage,
  } = props
  const toggleStage = onToggleStage
  const openDiff = onOpenDiff
  const run = onRun
  const checkin = onCheckin
  return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  aria-label={t('pending.selectAll')}
                  disabled={busy}
                  checked={changes.length > 0 && changes.every(change => change.staged)}
                  ref={(element) => {
                    if (element !== null) {
                      element.indeterminate = changes.some(change => change.staged) && !changes.every(change => change.staged)
                    }
                  }}
                  onChange={() => {
                    const allStaged = changes.length > 0 && changes.every(change => change.staged)
                    const paths = allStaged
                      ? changes.filter(change => change.staged).map(change => change.path)
                      : changes.filter(change => !change.staged).map(change => change.path)
                    if (paths.length === 0) return
                    void run(allStaged ? 'unstage' : 'stage', allStaged ? { kind: 'unstage', paths } : { kind: 'stage', paths })
                  }}
                />
                <span style={TITLE}>{t('pending.title')}</span>
                <span style={{ flex: 1 }} />
                <button
                  style={SMALL}
                  disabled={busy || !changes.some(change => !change.staged)}
                  onClick={() => {
                    const paths = changes.filter(change => !change.staged).map(change => change.path)
                    if (paths.length > 0) void run('stage', { kind: 'stage', paths })
                  }}
                >
                  {t('pending.stageAll')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy || !changes.some(change => change.staged)}
                  onClick={() => {
                    const paths = changes.filter(change => change.staged).map(change => change.path)
                    if (paths.length > 0) void run('unstage', { kind: 'unstage', paths })
                  }}
                >
                  {t('pending.unstageAll')}
                </button>
              </div>

              {changes.length === 0 && <div style={MUTED}>{t('pending.empty')}</div>}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto', maxHeight: 260 }}>
                {[
                  { status: 'conflicted' as const, label: t('pending.group.conflicted') },
                  { status: 'added' as const, label: t('pending.group.added') },
                  { status: 'modified' as const, label: t('pending.group.modified') },
                  { status: 'deleted' as const, label: t('pending.group.deleted') },
                  { status: 'renamed' as const, label: t('pending.group.renamed') },
                  { status: 'untracked' as const, label: t('pending.group.untracked') },
                ].map((group) => {
                  const items = changes.filter(change => change.status === group.status)
                  if (items.length === 0) return null
                  return (
                    <div key={group.status} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px' }}>
                        <span style={{ ...TITLE, fontSize: 10 }}>{group.label} ({items.length})</span>
                        <span style={{ flex: 1 }} />
                      </div>
                      {items.map(change => (
                        <div
                          key={change.path}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '2px 4px',
                            borderRadius: 6,
                            background: diffPath === change.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={change.staged}
                            disabled={busy}
                            onChange={() =>{  toggleStage(change) }}
                            aria-label={change.path}
                          />
                          <button
                            type="button"
                            onClick={() => { void openDiff(change) }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              display: 'flex',
                              gap: 6,
                              alignItems: 'center',
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--dsw-alias-label-primary)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              padding: 0,
                            }}
                          >
                            <span style={{ width: 12, fontSize: 10, color: statusColor(change.status) }}>
                              {t(statusLetterKey(change.status))}
                            </span>
                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                              {change.path}
                            </span>
                            {change.from !== null && <span style={MUTED}>{change.from}</span>}
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>

              {diff !== null && (
                diff.untracked
                  ? <div style={MUTED}>{t('pending.untracked')}</div>
                  : <DiffView text={diff.text} />
              )}

              {changes.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 8 }}>
                  <input
                    value={pendingMessage}
                    placeholder={t('pending.message')}
                    onChange={(event) =>{  setPendingMessage(event.target.value) }}
                    style={{
                      padding: '3px 8px',
                      fontSize: 12,
                      borderRadius: 6,
                      border: '1px solid var(--dsw-alias-border-l1)',
                      background: 'var(--dsw-alias-bg-layer-1)',
                      color: 'var(--dsw-alias-label-primary)',
                    }}
                  />
                  <button
                    style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }}
                    disabled={busy || pendingMessage.trim().length === 0 || !changes.some(change => change.staged)}
                    onClick={() => { void checkin() }}
                  >
                    {t('pending.checkin')}
                  </button>
                </div>
              )}
            </div>
  )
}