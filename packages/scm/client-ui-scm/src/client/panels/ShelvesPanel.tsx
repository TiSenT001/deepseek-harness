/** Shelves panel: create, apply, remove, push, and pull shelves. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmShelf } from '@deepseek-ai/dsh-scm/types'
import { MUTED, SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the shelves panel reads and the actions it starts. */
export interface ShelvesPanelProps {
  readonly t: Translate
  readonly busy: boolean
  readonly dirty: boolean
  readonly shelfName: string
  readonly setShelfName: Dispatch<SetStateAction<string>>
  readonly shelvesData: readonly ScmShelf[] | null
  readonly onShelve: (keep: boolean) => void
  readonly onRefresh: () => void
  readonly onPush: () => void
  readonly onPull: () => void
  readonly onApply: (name: string) => void
  readonly onRemove: (name: string) => void
}

/**
 * Render the shelves panel.
 * @param props - loaded shelves and the panel's actions.
 * @returns the panel.
 */
export function ShelvesPanel(props: ShelvesPanelProps): ReactNode {
  const {
    t, busy, dirty, shelfName, setShelfName, shelvesData, onShelve, onRefresh, onPush, onPull, onApply, onRemove,
  } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <input
          value={shelfName}
          placeholder={t('shelves.name')}
          onChange={event => setShelfName(event.target.value)}
          style={{
            flex: 1,
            minWidth: 80,
            padding: '3px 8px',
            fontSize: 12,
            borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
          }}
        />
        <button
          style={SMALL}
          disabled={busy || !dirty}
          title={t('shelves.createUndoHint')}
          onClick={() => { onShelve(false) }}
        >
          {t('shelves.createUndo')}
        </button>
        <button
          style={SMALL}
          disabled={busy || !dirty}
          title={t('shelves.createKeepHint')}
          onClick={() => { onShelve(true) }}
        >
          {t('shelves.createKeep')}
        </button>
        <button style={SMALL} disabled={busy} onClick={onRefresh}>{t('toolbar.refresh')}</button>
        <button style={SMALL} disabled={busy} onClick={onPush}>{t('shelves.push')}</button>
        <button style={SMALL} disabled={busy} onClick={onPull}>{t('shelves.pull')}</button>
      </div>
      {shelvesData === null && <div style={MUTED}>{t('loading')}</div>}
      {shelvesData !== null && shelvesData.length === 0 && <div style={MUTED}>{t('shelves.empty')}</div>}
      {shelvesData?.map(shelf => (
        <div key={shelf.name} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)' }}>{shelf.name}</span>
          <span style={{ ...MUTED, width: 48 }}>{shelf.commit.slice(0, 7)}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
            {shelf.subject}
          </span>
          <button style={SMALL} disabled={busy} onClick={() => { onApply(shelf.name) }}>{t('shelves.apply')}</button>
          <button style={SMALL} disabled={busy} onClick={() => { onRemove(shelf.name) }}>×</button>
        </div>
      ))}
    </div>
  )
}
