/** Blame and file-history actions. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmBlame, ScmCommit, ScmCommitDetail } from '@deepseek-ai/dsh-scm/types'
import type { Translate } from '../translate.ts'
import type { ScmTab } from './useSelection.ts'

/** Everything the blame actions read. */
export interface BlameActionsOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly blame: (path: string, revision: string, signal: AbortSignal) => Promise<RemoteResult<ScmBlame>>
  readonly loadCommit: (id: string, signal: AbortSignal) => Promise<RemoteResult<ScmCommitDetail>>
  readonly fileHistory: (path: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmCommit[]>>
  readonly setBusy: (value: string | null) => void
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly setBlameData: Dispatch<SetStateAction<ScmBlame | null>>
  readonly setBlameError: Dispatch<SetStateAction<string | null>>
  readonly setDeepResults: Dispatch<SetStateAction<readonly ScmCommit[] | null>>
  readonly setDeepLabel: Dispatch<SetStateAction<string | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the blame and history panels call. */
export interface BlameActionsState {
  readonly openBlame: (path: string, revision: string) => Promise<void>
  readonly openBlameParent: (path: string, commit: string) => Promise<void>
  readonly showFileHistory: (path: string) => Promise<void>
}

/**
 * Own blame attribution and file-history loading.
 * @param options - the readers, tab sink, and notice sink.
 * @returns the blame and history entries.
 */
export function useBlameActions(options: BlameActionsOptions): BlameActionsState {
  const {
    t, alive, blame, loadCommit, fileHistory, setBusy, setTab, setBlameData, setBlameError, setDeepResults,
    setDeepLabel, notify,
  } = options

  const openBlame = async (path: string, revision: string): Promise<void> => {
    setTab('blame')
    setBlameData(null)
    setBlameError(null)
    const result = await blame(path, revision, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setBlameData(result.value)
    else {
      notify(false, result.error.message)
      setBlameError(result.error.message)
    }
  }

  /** Step the blame one commit back: re-attribute the file at the commit's first parent. */
  const openBlameParent = async (path: string, commit: string): Promise<void> => {
    setBusy('blame')
    try {
      const result = await loadCommit(commit, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const parent = result.value.parents[0]
      if (parent === undefined) {
        notify(false, t('blame.noParent'))
        return
      }
      await openBlame(path, parent)
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const showFileHistory = async (path: string): Promise<void> => {
    const result = await fileHistory(path, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setDeepResults(result.value)
      setDeepLabel(path)
      setTab('changesets')
    } else {
      notify(false, result.error.message)
    }
  }

  return { openBlame, openBlameParent, showFileHistory }
}
