/** Panel status bars: the operation notice and the pending confirm prompt. */

import type { ReactNode } from 'react'
import { CONFLICT_CHIP, MUTED, SMALL } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** One operation notice. */
export interface NoticeState {
  readonly ok: boolean
  readonly text: string
}

/** One pending confirmation. */
export interface ConfirmState {
  readonly text: string
  readonly warn?: boolean
  readonly detail?: string
  /** Files the pending action would touch, shown as chips instead of one comma-joined line. */
  readonly files?: readonly string[]
  /** True when the action only moves refs, so uncommitted work cannot block it. */
  readonly keepsWorktree?: boolean
  readonly run: () => void
  /** Second choice of a three-way prompt (Plastic-style shelve-or-switch); null renders one action. */
  readonly secondary?: { readonly label: string; readonly run: () => void } | null
  /** Label of the primary action; defaults to the generic confirm label. */
  readonly actionLabel?: string | null
}

/**
 * Render the operation notice.
 * @param props - the notice, or null.
 * @returns the notice bar.
 */
export function NoticeBar({ notice }: { readonly notice: NoticeState | null }): ReactNode {
  if (notice === null) return null
  return (
    <div style={{
      padding: '6px 12px',
      fontSize: 12,
      borderBottom: '1px solid var(--dsw-alias-border-l1)',
      color: notice.ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)',
    }}>
      {notice.text}
    </div>
  )
}

/**
 * Render the pending confirmation prompt.
 * @param props - the prompt, workspace dirtiness, busy state, and the three choices.
 * @returns the confirm bar.
 */
export function ConfirmBar({ t, confirm, dirty, busy, onCancel, onRun, onSecondary }: {
  readonly t: Translate
  readonly confirm: ConfirmState | null
  readonly dirty: boolean
  readonly busy: boolean
  readonly onCancel: () => void
  readonly onRun: () => void
  readonly onSecondary: () => void
}): ReactNode {
  if (confirm === null) return null
  return (
    <div data-scm-confirm style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)' }}>
      <span style={{ fontSize: 12, color: confirm.warn === true ? 'var(--dsw-alias-state-warn-primary)' : undefined }}>
        {confirm.text}
      </span>
      {confirm.detail !== undefined && confirm.detail.length > 0 && <span style={MUTED}>{confirm.detail}</span>}
      {confirm.files !== undefined && confirm.files.length > 0 && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden' }}>
          {confirm.files.slice(0, 4).map(file => (
            <span key={file} style={CONFLICT_CHIP} title={file}>{file.slice(file.lastIndexOf('/') + 1)}</span>
          ))}
          {confirm.files.length > 4 && <span style={MUTED}>+{confirm.files.length - 4}</span>}
        </span>
      )}
      {dirty && confirm.actionLabel == null && confirm.keepsWorktree !== true && <span style={MUTED}>{t('confirm.dirty')}</span>}
      <span style={{ flex: 1 }} />
      <button style={SMALL} disabled={busy} onClick={onCancel}>{t('toolbar.cancel')}</button>
      {confirm.secondary != null && (
        <button style={SMALL} disabled={busy} onClick={onSecondary}>
          {confirm.secondary.label}
        </button>
      )}
      <button style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }} disabled={busy} onClick={onRun}>
        {confirm.actionLabel ?? t('toolbar.confirm')}
      </button>
    </div>
  )
}
