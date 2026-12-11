/** Branch checkout decisions: switch directly, or shelve first on a dirty tree. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmOperation, ScmShelf } from '@deepseek-ai/dsh-scm/types'
import type { RenameDraft } from '../components/DraftBars.tsx'
import { operationNotice } from '../code-keys.ts'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { ScmActionsState } from './useScmActions.ts'
import type { Translate } from '../translate.ts'

/** Everything the checkout decisions read. */
export interface BranchCheckoutOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly current: string
  readonly dirty: boolean
  readonly run: ScmActionsState['run']
  readonly shelve: (name: string, keep: boolean, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  readonly setBusy: (value: string | null) => void
  readonly setShelvesData: Dispatch<SetStateAction<readonly ScmShelf[] | null>>
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly renameDraft: RenameDraft | null
  readonly setRenameDraft: Dispatch<SetStateAction<RenameDraft | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the branch menu calls. */
export interface BranchCheckoutState {
  readonly requestBranchCheckout: (name: string) => void
  readonly rename: () => Promise<void>
}

/**
 * Own the Plastic-style branch switch decision.
 * @param options - the writer and the confirm sink.
 * @returns the checkout entry.
 */
export function useBranchCheckoutActions(options: BranchCheckoutOptions): BranchCheckoutState {
  const {
    t, alive, current, dirty, run, shelve, setBusy, setShelvesData, setConfirm, renameDraft, setRenameDraft, notify,
  } = options


  /** Shelve everything, then switch when shelving kept no remainder. */
  const shelveAndSwitch = async (branch: string): Promise<void> => {
    const auto = `wip-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}-${Math.floor(Date.now() / 1000)}`
    setBusy('shelve')
    try {
      const result = await shelve(auto, false, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok || !result.value.ok) {
        notify(false, result.ok ? operationNotice(t, result.value) : result.error.message)
        return
      }
      notify(true, operationNotice(t, result.value))
      setShelvesData(null)
    } finally {
      if (alive.current) setBusy(null)
    }
    void run('checkout', { kind: 'checkout', branch })
  }

  /**
   * Switch to a branch the Plastic way: a clean tree switches directly; a dirty
   * tree first chooses between shelving and switching anyway.
   */
  const requestBranchCheckout = (name: string): void => {
    if (name === current) return
    if (!dirty) {
      void run('checkout', { kind: 'checkout', branch: name })
      return
    }
    setConfirm({
      text: t('confirm.dirtySwitch', { branch: name }),
      warn: true,
      actionLabel: t('action.shelveSwitch'),
      run: () => { void shelveAndSwitch(name) },
      secondary: {
        label: t('action.switchAnyway'),
        run: () => { void run('checkout', { kind: 'checkout', branch: name }) },
      },
    })
  }

  const rename = async (): Promise<void> => {
    if (renameDraft === null) return
    const to = renameDraft.name.trim()
    if (to.length === 0) {
      notify(false, t('code.invalid-branch'))
      return
    }
    const from = renameDraft.from
    setRenameDraft(null)
    await run('rename', { kind: 'renameBranch', from, to })
  }

  return { requestBranchCheckout, rename }
}
