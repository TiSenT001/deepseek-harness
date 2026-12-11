/** Workspace actions: switch the Session to another checkout and list candidates. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  ScmBlame, ScmCommit, ScmComparison, ScmFileDiff, ScmIncoming, ScmReviewComment, ScmShelf, ScmTag, ScmWorkspaceList,
} from '@deepseek-ai/dsh-scm/types'
import type { ConfirmState } from '../components/StatusBars.tsx'
import type { SyncDraft } from '../components/DraftBars.tsx'
import type { Translate } from '../translate.ts'
import type { ScmTab } from './useSelection.ts'

/** Every cached view a workspace switch invalidates. */
export interface WorkspaceCacheSinks {
  readonly setIncomingData: Dispatch<SetStateAction<ScmIncoming | null>>
  readonly setTagsData: Dispatch<SetStateAction<readonly ScmTag[] | null>>
  readonly setShelvesData: Dispatch<SetStateAction<readonly ScmShelf[] | null>>
  readonly setComparison: Dispatch<SetStateAction<ScmComparison | null>>
  readonly setComparePath: Dispatch<SetStateAction<string | null>>
  readonly setCompareFileDiff: Dispatch<SetStateAction<ScmFileDiff | null>>
  readonly setBlameData: Dispatch<SetStateAction<ScmBlame | null>>
  readonly setBlameError: Dispatch<SetStateAction<string | null>>
  readonly setSelected: Dispatch<SetStateAction<string | null>>
  readonly setDetail: (value: null) => void
  readonly setDiff: Dispatch<SetStateAction<ScmFileDiff | null>>
  readonly setDiffPath: Dispatch<SetStateAction<string | null>>
  readonly setDeepResults: Dispatch<SetStateAction<readonly ScmCommit[] | null>>
  readonly setDeepLabel: Dispatch<SetStateAction<string | null>>
  readonly setLaneKey: Dispatch<SetStateAction<string | null>>
  readonly setViewportLaneKey: Dispatch<SetStateAction<string | null>>
  readonly setComments: Dispatch<SetStateAction<readonly ScmReviewComment[]>>
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
}

/** Everything the workspace actions read. */
export interface WorkspaceActionsOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly switchWorkspace: (path: string, signal: AbortSignal) => Promise<RemoteResult<string>>
  readonly workspaces: (signal: AbortSignal) => Promise<RemoteResult<ScmWorkspaceList>>
  readonly switcher: ScmWorkspaceList | null
  readonly setSwitcher: Dispatch<SetStateAction<ScmWorkspaceList | null>>
  readonly setConfirm: Dispatch<SetStateAction<ConfirmState | null>>
  readonly setSyncDraft: Dispatch<SetStateAction<SyncDraft | null>>
  readonly setSyncMenuOpen: Dispatch<SetStateAction<'pull' | 'push' | null>>
  readonly setBusy: (value: string | null) => void
  readonly reload: () => Promise<void>
  readonly notify: (ok: boolean, text: string) => void
  readonly caches: WorkspaceCacheSinks
}

/** Entries the workspace switcher and menu call. */
export interface WorkspaceActionsState {
  readonly switchTo: (path: string) => Promise<void>
  readonly openWorkspaces: () => Promise<void>
}

/**
 * Own workspace listing and switching.
 * @param options - the remote calls and every cache a switch invalidates.
 * @returns the workspace entries.
 */
export function useWorkspaceActions(options: WorkspaceActionsOptions): WorkspaceActionsState {
  const {
    t, alive, switchWorkspace, workspaces, switcher, setSwitcher, setConfirm, setSyncDraft, setSyncMenuOpen, setBusy,
    reload, notify, caches,
  } = options

  const switchTo = async (path: string): Promise<void> => {
    setConfirm(null)
    setSyncDraft(null)
    setSyncMenuOpen(null)
    setBusy('switch')
    try {
      const result = await switchWorkspace(path, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      setSwitcher(null)
      // Every cached view names objects of the previous checkout; drop them all.
      caches.setIncomingData(null)
      caches.setTagsData(null)
      caches.setShelvesData(null)
      caches.setComparison(null)
      caches.setComparePath(null)
      caches.setCompareFileDiff(null)
      caches.setBlameData(null)
      caches.setBlameError(null)
      caches.setSelected(null)
      caches.setDetail(null)
      caches.setDiff(null)
      caches.setDiffPath(null)
      caches.setDeepResults(null)
      caches.setDeepLabel(null)
      caches.setLaneKey(null)
      caches.setViewportLaneKey(null)
      caches.setComments([])
      caches.setTab('pending')
      notify(true, t('workspace.switched'))
      await reload()
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const openWorkspaces = async (): Promise<void> => {
    if (switcher !== null) {
      setSwitcher(null)
      return
    }
    const result = await workspaces(new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setSwitcher(result.value)
    else notify(false, result.error.message)
  }

  return { switchTo, openWorkspaces }
}
