/** Blame panel: one file attributed line by line, grouped by commit. */

import type { ReactNode } from 'react'
import type { ScmBlame } from '@deepseek-ai/dsh-scm/types'
import { blameGroups, authorColor } from '../layout.ts'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the blame panel reads and the actions it starts. */
export interface BlamePanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly blameData: ScmBlame | null
  readonly blameError: string | null
  readonly workspaceHead: string | null
  readonly onHistory: (path: string) => void
  readonly onAtHead: (path: string, revision: string) => void
  readonly onOpenParent: (path: string, commit: string) => void
  readonly onOpenCommit: (commit: string) => void
}

/**
 * Render the blame panel.
 * @param props - the attribution result and the panel's actions.
 * @returns the panel.
 */
export function BlamePanel(props: BlamePanelProps): ReactNode {
  const { t, busy, blameData, blameError, workspaceHead, onHistory, onAtHead, onOpenParent, onOpenCommit } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={TITLE}>{blameData?.path ?? t('tab.blame')}</span>
        <span style={{ flex: 1 }} />
        {blameData !== null && (
          <button style={SMALL} disabled={busy} onClick={() => { onHistory(blameData.path) }}>
            {t('blame.history')}
          </button>
        )}
        {blameData !== null && workspaceHead !== null && blameData.revision !== workspaceHead && (
          <button
            style={SMALL}
            title={t('blame.atHeadHint')}
            disabled={busy}
            onClick={() => { onAtHead(blameData.path, workspaceHead) }}
          >
            {t('blame.atHead')}
          </button>
        )}
        {blameData !== null && <span data-blame-revision={blameData.revision} style={MUTED}>{blameData.revision.slice(0, 7)}</span>}
      </div>
      {blameData === null && blameError === null && <div style={MUTED}>{t('loading')}</div>}
      {blameData === null && blameError !== null && <div style={MUTED}>{blameError}</div>}
      {blameData !== null && blameData.lines.length === 0 && <div style={MUTED}>{t('blame.empty')}</div>}
      {blameData !== null && blameGroups(blameData).map(group => (
        <div
          key={`${group.commit}:${group.lines[0]?.line ?? 0}`}
          data-blame-group={group.commit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            borderLeft: `3px solid ${authorColor(group.author)}`,
            paddingLeft: 6,
            marginBottom: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}>
            <button
              type="button"
              title={t('blame.openCommitHint')}
              onClick={() => { onOpenCommit(group.commit) }}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                fontSize: 10,
                color: 'var(--dsw-alias-brand-primary)',
              }}
            >
              {group.short}
            </button>
            <span style={{ fontSize: 10, color: 'var(--dsw-alias-label-primary)' }}>{group.author}</span>
            <span style={{ fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>
              {new Date(group.time).toLocaleDateString()}
            </span>
            <span style={{ flex: 1 }} />
            <button
              style={SMALL}
              title={t('blame.parentHint')}
              disabled={busy}
              onClick={() => { onOpenParent(blameData.path, group.commit) }}
            >
              {t('blame.parent')}
            </button>
          </div>
          {group.lines.map(line => (
            <button
              key={line.line}
              type="button"
              title={`${line.author} · ${new Date(line.time).toLocaleString()}`}
              onClick={() => { onOpenCommit(line.commit) }}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'baseline',
                border: 'none',
                background: 'transparent',
                color: 'var(--dsw-alias-label-primary)',
                cursor: 'pointer',
                textAlign: 'left',
                padding: '0 2px',
              }}
            >
              <span style={{ width: 32, textAlign: 'right', fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>{line.line}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'pre', fontFamily: 'monospace', fontSize: 11 }}>
                {line.text}
              </span>
            </button>
          ))}
        </div>
      ))}
      {blameData !== null && blameData.truncated && <div style={MUTED}>{t('detail.truncated')}</div>}
    </div>
  )
}
