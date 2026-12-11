/** Compare panel: two revisions, merge-base or direct comparison, and their files. */

import type { ReactNode } from 'react'
import type { ScmComparison, ScmFileDiff } from '@deepseek-ai/dsh-scm/types'
import { DiffView } from '../DiffView.tsx'
import { statusColor } from '../format.ts'
import { MUTED, SELECT, SMALL, TAB_ACTIVE, TAB_BUTTON } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Comparison mode the panel offers. */
export type CompareMode = 'merge-base' | 'direct'

/** Everything the compare panel reads and the comparisons it starts. */
export interface ComparePanelProps {
  readonly t: Translate
  readonly compareBase: string
  readonly compareHead: string
  readonly compareMode: CompareMode
  /** Read patches with whitespace changes folded away. */
  readonly ignoreWhitespace: boolean
  readonly onToggleWhitespace: () => void
  readonly refOptions: readonly string[]
  readonly comparison: ScmComparison | null
  readonly comparePath: string | null
  readonly compareFileDiff: ScmFileDiff | null
  readonly onBase: (ref: string) => void
  readonly onHead: (ref: string) => void
  readonly onSwap: () => void
  readonly onMode: (mode: CompareMode) => void
  readonly onOpenFile: (path: string) => void
}

/**
 * Render the compare panel.
 * @param props - the two revisions, the comparison result, and its actions.
 * @returns the panel.
 */
export function ComparePanel(props: ComparePanelProps): ReactNode {
  const {
    t, compareBase, compareHead, compareMode, ignoreWhitespace, onToggleWhitespace, refOptions, comparison, comparePath, compareFileDiff,
    onBase, onHead, onSwap, onMode, onOpenFile,
  } = props
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <select
          style={SELECT}
          value={compareBase}
          aria-label={t('compare.base')}
          onChange={event => onBase(event.target.value)}
        >
          {refOptions.map(ref => <option key={`b:${ref}`} value={ref}>{ref.slice(0, 12)}</option>)}
        </select>
        <button style={SMALL} title={t('compare.swap')} onClick={onSwap}>⇄</button>
        <select
          style={SELECT}
          value={compareHead}
          aria-label={t('compare.head')}
          onChange={event => onHead(event.target.value)}
        >
          {refOptions.map(ref => <option key={`h:${ref}`} value={ref}>{ref.slice(0, 12)}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <button
          style={compareMode === 'merge-base' ? TAB_ACTIVE : TAB_BUTTON}
          onClick={() => onMode('merge-base')}
        >
          {t('compare.mergeBase')}
        </button>
        <button
          style={compareMode === 'direct' ? TAB_ACTIVE : TAB_BUTTON}
          onClick={() => onMode('direct')}
        >
          {t('compare.direct')}
        </button>
        <label style={{ ...MUTED, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
          <input type="checkbox" checked={ignoreWhitespace} onChange={onToggleWhitespace} />
          {t('compare.ignoreWhitespace')}
        </label>
        <span style={{ flex: 1 }} />
        {comparison !== null && (
          <span style={MUTED}>{t('compare.summary', { commits: comparison.commits, files: comparison.files.length })}</span>
        )}
      </div>
      {comparison === null && <div style={MUTED}>{t('loading')}</div>}
      {comparison?.files.map(file => (
        <button
          key={file.path}
          type="button"
          onClick={() => { onOpenFile(file.path) }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '1px 4px',
            border: 'none',
            borderRadius: 6,
            background: comparePath === file.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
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
      {compareFileDiff !== null && <DiffView text={compareFileDiff.text} />}
    </div>
  )
}
