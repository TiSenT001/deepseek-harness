/** Branch context-menu dispatch. */

import type { Dispatch, SetStateAction } from 'react'
import type { ScmBranchPr } from '@deepseek-ai/dsh-scm/types'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { BranchDraft, RenameDraft, TagDraft } from '../components/DraftBars.tsx'
import type { Lane } from '../model.ts'
import type { ScmActionsState } from './useScmActions.ts'
import type { Translate } from '../translate.ts'

/** Everything branch-menu dispatch reads. */
export interface LaneActionsOptions {
  readonly t: Translate
  readonly current: string
  readonly prs: readonly ScmBranchPr[]
  readonly run: ScmActionsState['run']
  readonly requestBranchCheckout: (name: string) => void
  readonly beginMerge: (source: string) => Promise<void>
  readonly beginMergeInto: (target: string, source?: string) => Promise<void>
  readonly openSyncDraft: (kind: 'pull' | 'push', preferred?: string) => void
  readonly openCompare: (base: string, head: string) => Promise<void>
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly setRenameDraft: Dispatch<SetStateAction<RenameDraft | null>>
  readonly setDraft: Dispatch<SetStateAction<BranchDraft | null>>
  readonly setTagDraft: Dispatch<SetStateAction<TagDraft | null>>
  readonly setLaneScope: Dispatch<SetStateAction<'all' | 'local' | 'remote'>>
  readonly setFilter: Dispatch<SetStateAction<string>>
  readonly applyToWorkspace: (name: string) => Promise<void>
}

/** Entries the branch menu calls. */
export interface LaneActionsState {
  readonly chooseLaneAction: (lane: Lane, id: string) => void
}

/**
 * Dispatch one operation from any visual representation of a branch.
 * @param options - the write entries and the draft sinks.
 * @returns the dispatch entry.
 */
export function useLaneActions(options: LaneActionsOptions): LaneActionsState {
  const {
    t, current, prs, run, requestBranchCheckout, beginMerge, beginMergeInto, openSyncDraft, openCompare,
    setConfirm, setRenameDraft, setDraft, setTagDraft, setLaneScope, setFilter, applyToWorkspace,
  } = options

  const chooseLaneAction = (lane: Lane, id: string): void => {
    const name = lane.label
    switch (id) {
      case 'checkout':
        requestBranchCheckout(name)
        break
      case 'merge':
        void beginMerge(name)
        break
      case 'mergeInto':
        void beginMergeInto(name)
        break
      case 'rebase':
        setConfirm({ text: t('confirm.rebase', { branch: current, onto: name }), run: () => { void run('rebase', { kind: 'rebase', onto: name }) } })
        break
      case 'pushBranch':
        setConfirm({ text: t('confirm.pushBranch', { branch: name }), run: () => { void run('push', { kind: 'pushBranch', branch: name }) } })
        break
      case 'pullFrom':
        openSyncDraft('pull', name)
        break
      case 'pushTo':
        openSyncDraft('push', name)
        break
      case 'rename':
        setRenameDraft({ from: name, name })
        break
      case 'branchFrom':
        setDraft({ name: '', from: lane.head, label: name })
        break
      case 'tagAtTip':
        setTagDraft({ target: lane.head, label: name, name: '' })
        break
      case 'compare':
        void openCompare(name, 'HEAD')
        break
      case 'openPr': {
        const pr = prs.find(item => item.branch === name)
        if (pr !== undefined) window.open(pr.url, '_blank', 'noopener,noreferrer')
        break
      }
      case 'copyBranch':
        void navigator.clipboard.writeText(name)
        break
      case 'focusBranch':
        setLaneScope('all')
        setFilter(name)
        break
      case 'applyWorkspace':
        void applyToWorkspace(name)
        break
      case 'delete':
        setConfirm({ text: t('confirm.delete', { branch: name }), run: () => { void run('delete', { kind: 'deleteBranch', name }) } })
        break
      case 'track':
        setConfirm({ text: t('confirm.track', { remote: name }), run: () => { void run('track', { kind: 'trackRemote', remote: name }) } })
        break
      case 'deleteRemote':
        setConfirm({ text: t('confirm.deleteRemote', { remote: name }), run: () => { void run('deleteRemote', { kind: 'deleteRemoteBranch', remote: name }) } })
        break
    }
  }

  return { chooseLaneAction }
}
