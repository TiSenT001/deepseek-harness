/** Labels panel: the repository's tags and their targets. */

import type { ReactNode } from 'react'
import type { ScmTag } from '@deepseek-ai/dsh-scm/types'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the labels panel reads and the actions it starts. */
export interface TagsPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly tagsData: readonly ScmTag[] | null
  readonly onRefresh: () => void
  readonly onOpenCommit: (commit: string) => void
  readonly onDeleteTag: (name: string) => void
}

/**
 * Render the labels panel.
 * @param props - loaded tags and the panel's actions.
 * @returns the panel.
 */
export function TagsPanel(props: TagsPanelProps): ReactNode {
  const { t, busy, tagsData, onRefresh, onOpenCommit, onDeleteTag } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span style={TITLE}>{t('tab.tags')}</span>
        <span style={{ flex: 1 }} />
        <button style={SMALL} disabled={busy} onClick={onRefresh}>{t('toolbar.refresh')}</button>
      </div>
      {tagsData === null && <div style={MUTED}>{t('loading')}</div>}
      {tagsData !== null && tagsData.length === 0 && <div style={MUTED}>{t('tags.empty')}</div>}
      {tagsData?.map(tag => (
        <div key={tag.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => { onOpenCommit(tag.commit) }}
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
            <span style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)' }}>{tag.name}</span>
            <span style={{ ...MUTED, width: 52 }}>{tag.commit.slice(0, 7)}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
              {tag.subject}
            </span>
          </button>
          <button style={SMALL} disabled={busy} onClick={() => { onDeleteTag(tag.name) }}>
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
