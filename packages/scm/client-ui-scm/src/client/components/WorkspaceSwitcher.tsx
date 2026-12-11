/** Workspace switcher: listed repositories and worktrees, plus a custom path entry. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmWorkspaceList } from '@deepseek-ai/dsh-scm/types'
import { MUTED, SMALL, TITLE } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the switcher reads and the switch it starts. */
export interface WorkspaceSwitcherProps {
  readonly t: Translate
  readonly switcher: ScmWorkspaceList
  readonly busy: boolean
  readonly customPath: string
  readonly setCustomPath: Dispatch<SetStateAction<string>>
  /** Confirmed switch; `clearInput` empties the custom path after switching. */
  readonly onPick: (path: string, clearInput: boolean) => void
}

/**
 * Render the workspace switcher.
 * @param props - listed workspaces, the custom path, and the switch action.
 * @returns the switcher.
 */
export function WorkspaceSwitcher(props: WorkspaceSwitcherProps): ReactNode {
  const { t, switcher, busy, customPath, setCustomPath, onPick } = props
  return (
    <div style={{
      padding: '6px 12px',
      borderBottom: '1px solid var(--dsw-alias-border-l1)',
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
      background: 'var(--dsw-alias-bg-layer-2)',
      maxHeight: 220,
      overflow: 'auto',
    }}>
      <div style={TITLE}>{t('workspace.switchTitle')}</div>
      {switcher.entries.map(entry => (
        <button
          key={entry.path}
          type="button"
          disabled={busy || entry.current}
          onClick={() => { onPick(entry.path, false) }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '3px 6px',
            borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: entry.current ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
            color: 'var(--dsw-alias-label-primary)',
            cursor: entry.current ? 'default' : 'pointer',
            textAlign: 'left',
          }}
        >
          <span style={{ fontSize: 12 }}>{entry.label}</span>
          <span style={MUTED}>{t(`workspace.kind.${entry.kind}`)}</span>
          {(entry.path.includes('/.dsh/worktrees/') || entry.path.includes('\\.dsh\\worktrees\\')) && (
            <span style={{ ...MUTED, fontSize: 9, padding: '0 3px', borderRadius: 3, border: '1px solid var(--dsw-alias-border-l1)' }}>
              {t('workspace.worktree')}
            </span>
          )}
          {entry.branch !== null && <span style={MUTED}>{entry.branch}</span>}
          <span style={{ flex: 1 }} />
          <span style={{ ...MUTED, fontSize: 11, maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {entry.path}
          </span>
          {entry.current && (
            <span style={{ fontSize: 9, padding: '0 3px', borderRadius: 3, background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-bg-base)' }}>
              {t('branches.current')}
            </span>
          )}
        </button>
      ))}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          value={customPath}
          placeholder={t('workspace.customPath')}
          onChange={event => setCustomPath(event.target.value)}
          style={{
            flex: 1,
            minWidth: 120,
            padding: '3px 8px',
            fontSize: 12,
            borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
          }}
        />
        <button
          type="button"
          style={SMALL}
          disabled={busy || customPath.trim() === ''}
          onClick={() => { onPick(customPath.trim(), true) }}
        >
          {t('workspace.open')}
        </button>
      </div>
    </div>
  )
}
