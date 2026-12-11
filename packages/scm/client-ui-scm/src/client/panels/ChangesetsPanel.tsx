/** Changesets panel: local commit filtering and full-history search results. */

import { useState } from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmCommit } from '@deepseek-ai/dsh-scm/types'
import { MUTED, SELECT, SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the changesets panel reads and the actions it starts. */
export interface ChangesetsPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly commits: readonly ScmCommit[]
  readonly changesetFilter: string
  readonly setChangesetFilter: Dispatch<SetStateAction<string>>
  readonly deepResults: readonly ScmCommit[] | null
  readonly deepLabel: string | null
  readonly selected: string | null
  readonly onRunSearch: () => void
  readonly onClearSearch: () => void
  readonly onOpenCommit: (id: string) => void
}

/**
 * Render the changesets panel.
 * @param props - the loaded commits, the filter, and the panel's actions.
 * @returns the panel.
 */
export function ChangesetsPanel(props: ChangesetsPanelProps): ReactNode {
  const {
    t, busy, commits, changesetFilter, setChangesetFilter, deepResults, deepLabel, selected,
    onRunSearch, onClearSearch, onOpenCommit,
  } = props
  const needle = changesetFilter.trim().toLowerCase()
  const source = deepResults ?? commits
  const [author, setAuthor] = useState<string | null>(null)
  const [range, setRange] = useState<'all' | '7' | '30' | '90'>('all')
  const authors = [...new Set(source.map(commit => commit.author))].sort()
  const cutoff = range === 'all' ? null : Date.now() / 1000 - Number(range) * 86_400
  const scoped = (author === null ? source : source.filter(commit => commit.author === author))
    .filter(commit => cutoff === null || commit.time >= cutoff)
  const rows = needle.length === 0
    ? scoped
    : scoped.filter(commit => `${commit.short} ${commit.subject} ${commit.author} ${commit.refs.join(' ')}`.toLowerCase().includes(needle))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <button
          style={SMALL}
          disabled={busy || changesetFilter.trim().length === 0}
          onClick={onRunSearch}
        >
          {t('changesets.searchAll')}
        </button>
        {deepResults !== null && (
          <button style={SMALL} onClick={onClearSearch}>
            {t('changesets.clear')}
          </button>
        )}
        {deepLabel !== null && (
          <span style={{ ...MUTED, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t('changesets.resultsFor', { query: deepLabel })}
          </span>
        )}
      </div>
      {(authors.length > 1 || source.length > 0) && (
        <div style={{ display: 'flex', gap: 4 }}>
          {authors.length > 1 && (
            <select
              value={author ?? ''}
              onChange={event => { setAuthor(event.target.value === '' ? null : event.target.value) }}
              style={{ ...SELECT, flex: 1, minWidth: 0 }}
            >
              <option value="">{t('changesets.allAuthors')}</option>
              {authors.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          )}
          <select
            value={range}
            onChange={event => { setRange(event.target.value as 'all' | '7' | '30' | '90') }}
            style={SELECT}
          >
            <option value="all">{t('changesets.allTime')}</option>
            <option value="7">{t('changesets.lastDays', { days: 7 })}</option>
            <option value="30">{t('changesets.lastDays', { days: 30 })}</option>
            <option value="90">{t('changesets.lastDays', { days: 90 })}</option>
          </select>
        </div>
      )}
      <input
        value={changesetFilter}
        placeholder={t('changesets.filter')}
        onChange={event => setChangesetFilter(event.target.value)}
        style={{
          padding: '3px 8px',
          fontSize: 12,
          borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l1)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-primary)',
        }}
      />
      {rows.length === 0 && <div style={MUTED}>{t('changesets.empty')}</div>}
      {rows.map(commit => (
        <div
          key={commit.id}
          data-changeset={commit.id}
          aria-current={commit.id === selected}
          style={{
            display: 'flex',
            gap: 6,
            alignItems: 'baseline',
            padding: '1px 2px',
            borderRadius: 4,
            background: commit.id === selected ? 'var(--dsw-alias-bg-layer-2)' : undefined,
          }}
        >
          <span style={{ width: 50, fontSize: 10, color: 'var(--dsw-alias-brand-primary)' }}>{commit.short}</span>
          <button
            type="button"
            onClick={() => { onOpenCommit(commit.id) }}
            style={{
              flex: 1,
              minWidth: 0,
              border: 'none',
              background: 'transparent',
              color: 'var(--dsw-alias-label-primary)',
              textAlign: 'left',
              cursor: 'pointer',
              padding: 0,
              fontSize: 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {commit.subject}
          </button>
          <span style={{ ...MUTED, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {commit.author}
          </span>
        </div>
      ))}
    </div>
  )
}
