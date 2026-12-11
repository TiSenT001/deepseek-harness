/** Change-requests panel: the current branch's request detail plus open pull requests. */

import type { ReactNode } from 'react'
import type { ScmBranchPr, ScmChangeRequestDetail } from '@deepseek-ai/dsh-scm/types'
import { checksMark, prColor } from '../format.ts'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the change-requests panel reads and the actions it starts. */
export interface PrPanelProps {
  readonly t: Translate
  readonly prs: readonly ScmBranchPr[]
  /** Detail of the request that heads the checked-out branch, when one applies. */
  readonly detail: ScmChangeRequestDetail | null
  readonly onRefresh: () => void
}

/**
 * Render the change-requests panel.
 * @param props - loaded change requests, the current branch's detail, and the refresh action.
 * @returns the panel.
 */
export function PrPanel(props: PrPanelProps): ReactNode {
  const { t, prs, detail, onRefresh } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span style={TITLE}>{t('tab.prs')}</span>
        <span style={{ flex: 1 }} />
        <button style={SMALL} onClick={onRefresh}>{t('toolbar.refresh')}</button>
      </div>
      {detail !== null && (
        <div style={{
          border: '1px solid var(--dsw-alias-border-l1)',
          borderRadius: 8,
          padding: '6px 8px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          background: 'var(--dsw-alias-bg-layer-1)',
        }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
            <span style={{ fontWeight: 600 }}>#{detail.number}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {detail.title}
            </span>
            <a
              href={detail.url}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--dsw-alias-brand-primary)', fontSize: 11, textDecoration: 'none' }}
            >
              {t('prs.open')}
            </a>
          </div>
          <div style={{ ...MUTED, fontSize: 11 }}>
            {detail.author ?? '—'} · {detail.headBranch} → {detail.baseBranch} · +{detail.additions} -{detail.deletions}
          </div>
          <div style={{ ...MUTED, fontSize: 11 }}>
            {detail.state}{detail.draft ? ' · draft' : ''} · {detail.mergeability}{detail.mergeReady ? ' · ready' : ''} · {detail.reviewDecision} · checks {detail.checksRollup}
            {detail.unresolvedThreads > 0 ? ` · ${detail.unresolvedThreads} unresolved` : ''}
          </div>
          {detail.checks.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {detail.checks.map(check => (
                <a
                  key={check.name}
                  href={check.url ?? detail.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)', textDecoration: 'none' }}
                >
                  {check.state === 'success' ? '✓' : check.state === 'failure' ? '✕' : '·'} {check.name}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
      {prs.length === 0 && <div style={MUTED}>{t('prs.empty')}</div>}
      {prs.map(pr => (
        <div
          key={`${pr.branch}#${pr.number}`}
          style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, padding: '2px 4px' }}
        >
          <span style={{ width: 42, flex: 'none', color: 'var(--dsw-alias-brand-primary)' }}>#{pr.number}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {pr.branch}
          </span>
          <span style={{ color: prColor(pr.checks) }}>{checksMark(pr.checks)}</span>
          <span style={MUTED}>{pr.draft ? t('prs.draft') : pr.state}</span>
          <span style={MUTED}>{pr.review}</span>
          <a
            href={pr.url}
            target="_blank"
            rel="noreferrer"
            style={{ color: 'var(--dsw-alias-brand-primary)', textDecoration: 'none', fontSize: 11 }}
          >
            {t('prs.open')}
          </a>
        </div>
      ))}
    </div>
  )
}
