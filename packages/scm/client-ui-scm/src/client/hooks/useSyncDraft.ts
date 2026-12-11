/** Explicit pull/push target picker. */

import type { Dispatch, SetStateAction } from 'react'
import type { ScmRepo } from '@deepseek-ai/dsh-scm/types'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { SyncDraft } from '../components/DraftBars.tsx'
import { syncTargets as syncTargetCandidates } from '../model.ts'
import type { Translate } from '../translate.ts'

/** Everything the target picker reads. */
export interface SyncDraftOptions {
  readonly t: Translate
  readonly repo: ScmRepo
  readonly current: string
  readonly remoteBranches: readonly { readonly name: string }[]
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly setSyncMenuOpen: Dispatch<SetStateAction<'pull' | 'push' | null>>
  readonly setSyncDraft: Dispatch<SetStateAction<SyncDraft | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the toolbar and branch menu call. */
export interface SyncDraftState {
  readonly syncTargets: (kind: 'pull' | 'push') => readonly string[]
  readonly openSyncDraft: (kind: 'pull' | 'push', preferred?: string) => void
}

/**
 * Own the explicit sync-target picker.
 * @param options - repository state and the draft sinks.
 * @returns the target list and the opener.
 */
export function useSyncDraft(options: SyncDraftOptions): SyncDraftState {
  const { t, repo, current, remoteBranches, setConfirm, setSyncMenuOpen, setSyncDraft, notify } = options

  const syncTargets = (kind: 'pull' | 'push'): readonly string[] => syncTargetCandidates(repo, current, remoteBranches, kind)

  /** Open the explicit source/destination picker without changing upstream configuration. */
  const openSyncDraft = (kind: 'pull' | 'push', preferred?: string): void => {
    const targets = syncTargets(kind)
    const target = preferred ?? targets[0]
    if (target === undefined) {
      notify(false, t('sync.noRemoteBranches'))
      return
    }
    setConfirm(null)
    setSyncMenuOpen(null)
    setSyncDraft({ kind, target })
  }

  return { syncTargets, openSyncDraft }
}
