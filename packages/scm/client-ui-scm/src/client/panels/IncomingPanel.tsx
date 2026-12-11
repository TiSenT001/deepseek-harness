/** Incoming-changes panel: upstream commits, changed files, and their diff. */

import type { ReactNode } from 'react'
import type { ScmFileDiff, ScmIncoming } from '@deepseek-ai/dsh-scm/types'
import { DiffView } from '../DiffView.tsx'
import { statusColor } from '../format.ts'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the incoming panel reads and the actions it starts. */
export interface IncomingPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly upstream: string | null
  readonly incomingData: ScmIncoming | null
  readonly onRefresh: () => void
  readonly onPull: () => void
  readonly onOpenDiff: (path: string) => void
  readonly incomingPath: string | null
  readonly incomingFileDiff: ScmFileDiff | null
}

/**
 * Render the incoming-changes panel.
 * @param props - incoming commits and files, and the panel's actions.
 * @returns the panel.
 */
export function IncomingPanel(props: IncomingPanelProps): ReactNode {
  const { t, busy, upstream, incomingData, incomingPath, incomingFileDiff, onRefresh, onPull, onOpenDiff } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span style={TITLE}>{t('incoming.heading')}</span>
        {incomingData?.upstream !== null && incomingData?.upstream !== undefined && (
          <span style={MUTED}>{incomingData.upstream}</span>
        )}
        <span style={{ flex: 1 }} />
        <button
          style={SMALL}
          disabled={busy || upstream === null}
          title={t('incoming.refreshHint')}
          onClick={onRefresh}
        >
          {t('toolbar.refresh')}
        </button>
        <button
          style={SMALL}
          disabled={busy || upstream === null}
          onClick={onPull}
        >
          {t('toolbar.pull')}
        </button>
      </div>
      {incomingData === null && <div style={MUTED}>{t('loading')}</div>}
      {incomingData !== null && incomingData.commits.length === 0 && <div style={MUTED}>{t('incoming.empty')}</div>}
      {incomingData?.commits.map(commit => (
        <div key={commit.id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <span style={{ width: 52, fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>{commit.short}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {commit.subject}
          </span>
          <span style={MUTED}>{commit.author}</span>
        </div>
      ))}
      {incomingData !== null && incomingData.files.length > 0 && <div style={TITLE}>{t('incoming.files')}</div>}
      {incomingData?.files.map(file => (
        <button
          key={file.path}
          type="button"
          onClick={() => { onOpenDiff(file.path) }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '1px 4px',
            border: 'none',
            borderRadius: 6,
            background: incomingPath === file.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
            color: 'var(--dsw-alias-label-primary)',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span style={{ width: 12, fontSize: 10, color: statusColor(file.status) }}>{file.status[0]?.toUpperCase() ?? 'M'}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
            {file.path}
          </span>
          <span style={{ color: 'var(--dsw-alias-state-success-primary)', fontSize: 11 }}>+{file.additions}</span>
          <span style={{ color: 'var(--dsw-alias-state-error-primary)', fontSize: 11 }}>-{file.deletions}</span>
        </button>
      ))}
      {incomingFileDiff !== null && <DiffView text={incomingFileDiff.text} />}
    </div>
  )
}
