/** Context-menu and branch-menu dispatch. */

import type { Dispatch, SetStateAction } from 'react'
import type { ScmBranch, ScmCommit } from '@deepseek-ai/dsh-scm/types'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { BranchDraft, MergeDraft, TagDraft } from '../components/DraftBars.tsx'
import type { ScmMenuTarget, ScmTab } from './useSelection.ts'
import type { ScmActionsState } from './useScmActions.ts'
import type { Lane } from '../model.ts'
import type { Translate } from '../translate.ts'

/** Everything the menu dispatch reads. */
export interface MenuActionsOptions {
  readonly t: Translate
  readonly dirty: boolean
  readonly run: ScmActionsState['run']
  readonly menu: ScmMenuTarget | null
  readonly setMenu: Dispatch<SetStateAction<ScmMenuTarget | null>>
  readonly lanes: readonly Lane[]
  readonly commits: readonly ScmCommit[]
  readonly branches: readonly ScmBranch[]
  readonly chooseLaneAction: (lane: Lane, id: string) => void
  readonly setSelected: Dispatch<SetStateAction<string | null>>
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly setDetailOpen: Dispatch<SetStateAction<boolean>>
  readonly openCompare: (base: string, head: string) => Promise<void>
  readonly beginMerge: (source: string) => Promise<void>
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly setMergeDraft: Dispatch<SetStateAction<MergeDraft | null>>
  readonly setDraft: Dispatch<SetStateAction<BranchDraft | null>>
  readonly setTagDraft: Dispatch<SetStateAction<TagDraft | null>>
  readonly notify: (ok: boolean, text: string) => void
  readonly setBranchMenuOpen: Dispatch<SetStateAction<boolean>>
  readonly openWorkspaces: () => Promise<void>
  readonly requestBranchCheckout: (name: string) => void
}

/** Entries the menus call. */
export interface MenuActionsState {
  readonly chooseMenu: (id: string) => void
  readonly chooseBranchMenu: (id: string) => void
}

/**
 * Dispatch the branch menu and the context menu.
 * @param options - menu target, repository state, and the write entries.
 * @returns the two dispatch entries.
 */
export function useMenuActions(options: MenuActionsOptions): MenuActionsState {
  const {
    t, dirty, run, menu, setMenu, lanes, commits, branches, chooseLaneAction, setSelected, setTab, setDetailOpen,
    openCompare, beginMerge, setConfirm, setMergeDraft, setDraft, setTagDraft, notify, setBranchMenuOpen,
    openWorkspaces, requestBranchCheckout,
  } = options

  const chooseMenu = (id: string): void => {
    const target = menu
    setMenu(null)
    if (target === null) return
    if (id.startsWith('branch-action:')) {
      const lane = lanes.find(item => id.startsWith(`branch-action:${item.key}:`))
      if (lane !== undefined) chooseLaneAction(lane, id.slice(`branch-action:${lane.key}:`.length))
      return
    }
    if (target.kind === 'branch') return
    const commit = commits.find(item => item.id === target.key)
    if (commit === undefined) return
    switch (id) {
      case 'detail':
        setSelected(commit.id)
        setTab('commit')
        setDetailOpen(true)
        break
      case 'diffPrevious': {
        const parent = commit.parents[0]
        if (parent === undefined) {
          notify(false, t('preview.noParent'))
          break
        }
        void openCompare(parent, commit.id)
        break
      }
      case 'compareHere':
        void openCompare(commit.id, 'HEAD')
        break
      case 'checkoutHere':
        setConfirm({
          text: t('confirm.checkoutCommit', { commit: commit.short }),
          warn: dirty,
          run: () => { void run('checkoutCommit', { kind: 'checkoutCommit', commit: commit.id }) },
        })
        break
      case 'mergeHere':
        void beginMerge(commit.id)
        break
      case 'mergeCommitInto': {
        const target = branches.find(branch => !branch.remote && !branch.current)
        if (target !== undefined) setMergeDraft({ source: commit.id, label: commit.short, target: target.name })
        break
      }
      case 'branchAt':
        setDraft({ name: '', from: commit.id, label: commit.short })
        break
      case 'dropCommit':
        setConfirm({
          text: t('confirm.dropCommit', { commit: commit.short, subject: commit.subject }),
          warn: true,
          run: () => { void run('dropCommit', { kind: 'dropCommit', commit: commit.id }) },
        })
        break
      case 'tagAt':
        setTagDraft({ target: commit.id, label: commit.short, name: '' })
        break
      case 'cherryPick':
        setConfirm({
          text: t('confirm.cherryPick', { commit: commit.short }),
          run: () => { void run('cherryPick', { kind: 'cherryPick', commit: commit.id }) },
        })
        break
      case 'copySha':
        void navigator.clipboard.writeText(commit.id)
        break
      case 'copyShortSha':
        void navigator.clipboard.writeText(commit.short)
        break
    }
  }

  const chooseBranchMenu = (id: string): void => {
    setBranchMenuOpen(false)
    if (id === 'newBranch') {
      setDraft({ name: '', from: null, label: t('prompt.head') })
      return
    }
    if (id === 'workspaces') {
      void openWorkspaces()
      return
    }
    if (id.startsWith('branch:')) requestBranchCheckout(id.slice('branch:'.length))
  }

  return { chooseMenu, chooseBranchMenu }
}
