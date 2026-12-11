/** Small display formatters of the version-control panel. */

import type { ScmBranchPr, ScmChange, ScmConflict } from '@deepseek-ai/dsh-scm/types'
import type { ScmPanelKey } from './locales.ts'

/**
 * Initials shown in an author chip.
 * @param name - display name.
 * @returns up to two uppercase letters.
 */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(part => part.length > 0)
  if (parts.length === 0) return '?'
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : ''
  return (first + last).toUpperCase()
}

/**
 * Relative age of a timestamp.
 * @param time - milliseconds since the Unix epoch.
 * @returns a compact age such as `3m` or `2d`.
 */
export function relative(time: number): string {
  const seconds = Math.max(1, Math.round((Date.now() - time) / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

/**
 * Mark for one rolled-up check state.
 * @param checks - rolled-up check state.
 * @returns the single-character mark.
 */
export function checksMark(checks: ScmBranchPr['checks']): string {
  switch (checks) {
    case 'success': return '✓'
    case 'failure': return '✕'
    case 'pending': return '…'
    default: return '·'
  }
}

/**
 * Locale key of one pending change's status letter.
 * @param status - change kind.
 * @returns the locale key of the letter.
 */
export function statusLetterKey(status: ScmChange['status']): ScmPanelKey {
  switch (status) {
    case 'added': return 'status.letter.added'
    case 'deleted': return 'status.letter.deleted'
    case 'renamed': return 'status.letter.renamed'
    case 'untracked': return 'status.letter.untracked'
    case 'conflicted': return 'status.letter.conflicted'
    default: return 'status.letter.modified'
  }
}

/**
 * Color of one pending change's status letter.
 * @param status - change kind.
 * @returns a CSS color.
 */
export function statusColor(status: ScmChange['status']): string {
  switch (status) {
    case 'conflicted': return 'var(--dsw-alias-state-error-primary)'
    case 'deleted': return 'var(--dsw-alias-state-error-primary)'
    case 'added': return 'var(--dsw-alias-state-success-primary)'
    case 'untracked': return 'var(--dsw-alias-state-success-primary)'
    default: return 'var(--dsw-alias-state-warn-primary)'
  }
}

/**
 * Plastic item kind of one resolved conflict entry.
 * @param conflict - conflict entry.
 * @returns the group the row belongs to.
 */
export function conflictGroup(conflict: ScmConflict): 'change' | 'add' | 'delete' | 'move' {
  if (conflict.kind === 'both-added' || conflict.kind === 'added-by-us' || conflict.kind === 'added-by-them') return 'add'
  if (conflict.kind === 'both-deleted' || conflict.kind === 'deleted-by-us' || conflict.kind === 'deleted-by-them') return 'delete'
  if (conflict.move !== null) return 'move'
  return 'change'
}

/**
 * Color of one change request badge.
 * @param checks - rolled-up check state.
 * @returns a CSS color.
 */
export function prColor(checks: ScmBranchPr['checks']): string {
  if (checks === 'failure') return 'var(--dsw-alias-state-error-primary)'
  if (checks === 'success') return 'var(--dsw-alias-state-success-primary)'
  if (checks === 'pending') return 'var(--dsw-alias-state-warn-primary)'
  return 'var(--dsw-alias-brand-primary)'
}
