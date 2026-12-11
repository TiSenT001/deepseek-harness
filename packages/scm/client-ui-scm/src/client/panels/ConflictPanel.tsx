/** Conflict panel: unresolved merge paths with per-file resolution choices. */

import type { ReactNode } from 'react'
import type { ScmConflict } from '@deepseek-ai/dsh-scm/types'
import { conflictGroup } from '../format.ts'
import { CONFLICT_KIND, COUNT_BADGE, MUTED, SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the conflict panel reads and the resolutions it starts. */
export interface ConflictPanelProps {
  readonly t: Translate
  readonly conflicts: readonly ScmConflict[]
  readonly busy: boolean
  readonly onResolve: (path: string, strategy: 'ours' | 'theirs' | 'mark') => void
  readonly onOpenDiff: (path: string) => void
}

/**
 * Render the conflict panel.
 * @param props - unresolved paths and the resolution actions.
 * @returns the panel.
 */
export function ConflictPanel(props: ConflictPanelProps): ReactNode {
  const { t, conflicts, busy, onResolve, onOpenDiff } = props
  if (conflicts.length === 0) return null
  return (
    <div style={{ padding: '6px 12px', borderBottom: '1px solid var(--dsw-alias-border-l1)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' }}>{t('conflicts.title', { count: conflicts.length })}</span>
        <span style={{ flex: 1 }} />
        <span style={MUTED}>{t('conflicts.hint')}</span>
      </div>
      {(() => {
        // Conflicts list one row per file, ordered by directory, the way Plastic's merge window groups them.
        const ordered = [...conflicts].sort((left, right) => left.path.localeCompare(right.path))
        return ordered.map((conflict) => {
          const path = conflict.path
          const cut = path.lastIndexOf('/')
          const directory = cut === -1 ? '' : path.slice(0, cut)
          const name = cut === -1 ? path : path.slice(cut + 1)
          const group = conflictGroup(conflict)
          const oursDeleted = conflict.kind === 'deleted-by-us' || conflict.kind === 'both-deleted'
          const theirsDeleted = conflict.kind === 'deleted-by-them' || conflict.kind === 'both-deleted'
          const resolve = (strategy: 'ours' | 'theirs' | 'mark'): void => {
            onResolve(path, strategy)
          }
          return (
            <div key={path} data-scm-conflict={conflict.kind} data-path={path} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <span style={CONFLICT_KIND}>{t(`conflicts.kind.${group}`)}</span>
              <span
                style={{ ...COUNT_BADGE, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                title={directory.length === 0 ? '.' : directory}
              >
                {directory.length === 0 ? '.' : directory}
              </span>
              <button
                type="button"
                title={`${path}\n${t('conflicts.viewHint')}`}
                onClick={() => { onOpenDiff(path) }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: 0,
                  border: 'none',
                  background: 'none',
                  color: 'var(--dsw-alias-label-primary)',
                  font: 'inherit',
                  textAlign: 'left',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                }}
              >
                {name}
              </button>
              {conflict.move !== null && (
                <span
                  style={{ ...MUTED, fontSize: 11, flexShrink: 0, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={conflict.move.path}
                >
                  {t('conflicts.moveFrom', {
                    side: t(conflict.move.by === 'ours' ? 'conflicts.sideOurs' : 'conflicts.sideTheirs'),
                    path: conflict.move.path,
                  })}
                </span>
              )}
              {group === 'delete' ? (
                <>
                  {!oursDeleted && (
                    <button type="button" style={SMALL} disabled={busy} title={t('conflicts.keepMineHint')} onClick={() => { resolve('ours') }}>
                      {t('conflicts.keepMine')}
                    </button>
                  )}
                  {!theirsDeleted && (
                    <button type="button" style={SMALL} disabled={busy} title={t('conflicts.keepTheirsHint')} onClick={() => { resolve('theirs') }}>
                      {t('conflicts.keepTheirs')}
                    </button>
                  )}
                  <button type="button" style={SMALL} disabled={busy} title={t('conflicts.acceptDeleteHint')} onClick={() => { resolve(oursDeleted ? 'ours' : 'theirs') }}>
                    {t('conflicts.acceptDelete')}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" style={SMALL} disabled={busy} title={t('conflicts.oursHint')} onClick={() => { resolve('ours') }}>
                    {t('conflicts.ours')}
                  </button>
                  <button type="button" style={SMALL} disabled={busy} title={t('conflicts.theirsHint')} onClick={() => { resolve('theirs') }}>
                    {t('conflicts.theirs')}
                  </button>
                  <button type="button" style={SMALL} disabled={busy} title={t('conflicts.markHint')} onClick={() => { resolve('mark') }}>
                    {t('conflicts.mark')}
                  </button>
                </>
              )}
            </div>
          )
        })
      })()}
    </div>
  )
}
