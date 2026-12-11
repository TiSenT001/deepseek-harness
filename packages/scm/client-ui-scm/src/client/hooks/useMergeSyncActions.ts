/** Merge and sync confirmations: preview before merging, confirm before pulling or pushing. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmMergePreview, ScmRepo } from '@deepseek-ai/dsh-scm/types'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { ScmActionsState } from './useScmActions.ts'
import type { SyncDraft } from '../components/DraftBars.tsx'
import type { Translate } from '../translate.ts'

/** Everything the merge and sync confirmations read. */
export interface MergeSyncOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly repo: ScmRepo
  readonly current: string
  readonly preview: (source: string, signal: AbortSignal) => Promise<RemoteResult<ScmMergePreview>>
  readonly previewInto: (source: string, target: string, signal: AbortSignal) => Promise<RemoteResult<ScmMergePreview>>
  readonly run: ScmActionsState['run']
  readonly setBusy: (value: string | null) => void
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly setSyncDraft: Dispatch<SetStateAction<SyncDraft | null>>
  readonly setSyncMenuOpen: Dispatch<SetStateAction<'pull' | 'push' | null>>
  readonly openSyncDraft: (kind: 'pull' | 'push', preferred?: string) => void
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the toolbar and graph call. */
export interface MergeSyncState {
  readonly beginMerge: (source: string) => Promise<void>
  readonly beginMergeInto: (target: string, source?: string) => Promise<void>
  readonly confirmPull: (source?: string) => void
  readonly confirmPush: (target?: string) => void
}

/**
 * Own merge previews and pull/push confirmations.
 * @param options - preview readers, the writer, and the panel's confirm sinks.
 * @returns the merge and sync entries.
 */
export function useMergeSyncActions(options: MergeSyncOptions): MergeSyncState {
  const {
    t, alive, repo, current, preview, previewInto, run, setBusy, setConfirm, setSyncDraft, setSyncMenuOpen,
    openSyncDraft, notify,
  } = options

  const beginMerge = async (source: string): Promise<void> => {
    setBusy('preview')
    try {
      const result = await preview(source, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const value = result.value
      if (!value.supported) {
        setConfirm({
          text: t('preview.unsupported', { source, target: current }),
          warn: true,
          run: () => { void run('merge', { kind: 'merge', source }) },
        })
        return
      }
      const conflicted = value.conflicts
      setConfirm({
        text: conflicted.length > 0
          ? t('preview.conflicts', { source, target: current, count: conflicted.length })
          : t('preview.clean', { source, target: current, count: value.commits }),
        warn: conflicted.length > 0,
        files: conflicted,
        run: () => { void run('merge', { kind: 'merge', source }) },
      })
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  /**
   * Merge a branch or changeset into another local branch without switching.
   * @param target - local branch that receives the merge.
   * @param source - revision to merge; defaults to the checked-out branch.
   */
  const beginMergeInto = async (target: string, source = current): Promise<void> => {
    if (source.length === 0 || current === target) return
    setBusy('preview')
    try {
      const result = await previewInto(source, target, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const value = result.value
      if (!value.supported) {
        setConfirm({
          text: t('preview.unsupported', { source, target }),
          warn: true,
          keepsWorktree: true,
          run: () => { void run('mergeInto', { kind: 'mergeInto', source, target }) },
        })
        return
      }
      const conflicted = value.conflicts
      setConfirm({
        text: conflicted.length > 0
          ? t('preview.conflicts', { source, target, count: conflicted.length })
          : t('preview.clean', { source, target, count: value.commits }),
        warn: conflicted.length > 0,
        files: conflicted,
        keepsWorktree: true,
        run: () => { void run('mergeInto', { kind: 'mergeInto', source, target }) },
      })
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  /** Ask before pulling from the configured upstream or one explicit remote-tracking branch. */
  const confirmPull = (source?: string): void => {
    const upstream = source ?? repo.upstream
    setSyncDraft(null)
    setSyncMenuOpen(null)
    if (upstream === null) {
      openSyncDraft('pull')
      return
    }
    setConfirm({
      text: source !== undefined
        ? t('confirm.pullSelected', { upstream, branch: current })
        : repo.behind > 0
          ? t('confirm.pull', { upstream, count: repo.behind })
          : t('confirm.pullCurrent', { upstream }),
      run: () => { void run('pull', source === undefined ? { kind: 'pull' } : { kind: 'pull', source: upstream }) },
    })
  }

  /** Ask before pushing committed history to the configured upstream or one explicit destination. */
  const confirmPush = (target?: string): void => {
    const upstream = target ?? repo.upstream ?? `origin/${current}`
    setSyncDraft(null)
    setSyncMenuOpen(null)
    setConfirm({
      text: target !== undefined
        ? t('confirm.pushTarget', { upstream, branch: current })
        : repo.upstream === null
          ? t('confirm.pushNew', { branch: current, upstream })
          : repo.ahead > 0
            ? t('confirm.push', { upstream, count: repo.ahead })
            : t('confirm.pushCurrent', { upstream }),
      detail: t('confirm.pushCommittedOnly'),
      keepsWorktree: true,
      run: () => { void run('push', target === undefined ? { kind: 'push' } : { kind: 'push', target: upstream }) },
    })
  }

  return { beginMerge, beginMergeInto, confirmPull, confirmPush }
}
