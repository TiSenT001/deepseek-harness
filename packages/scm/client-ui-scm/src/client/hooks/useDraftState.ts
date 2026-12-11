/** Draft and input state of the version-control panel. */

import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { BranchDraft, MergeDraft, RenameDraft, SyncDraft, TagDraft } from '../components/DraftBars.tsx'

/** Draft and input state the panel's bars read. */
export interface DraftsState {
  readonly draft: BranchDraft | null
  readonly setDraft: Dispatch<SetStateAction<BranchDraft | null>>
  readonly mergeDraft: MergeDraft | null
  readonly setMergeDraft: Dispatch<SetStateAction<MergeDraft | null>>
  readonly syncDraft: SyncDraft | null
  readonly setSyncDraft: Dispatch<SetStateAction<SyncDraft | null>>
  readonly tagDraft: TagDraft | null
  readonly setTagDraft: Dispatch<SetStateAction<TagDraft | null>>
  readonly renameDraft: RenameDraft | null
  readonly setRenameDraft: Dispatch<SetStateAction<RenameDraft | null>>
  readonly customPath: string
  readonly setCustomPath: Dispatch<SetStateAction<string>>
}

/**
 * Own the panel's draft rows: branch creation, merge target, sync target, label, rename, and the custom workspace path.
 * @returns the drafts and their setters.
 */
export function useDraftState(): DraftsState {
  const [draft, setDraft] = useState<BranchDraft | null>(null)
  const [mergeDraft, setMergeDraft] = useState<MergeDraft | null>(null)
  const [syncDraft, setSyncDraft] = useState<SyncDraft | null>(null)
  const [tagDraft, setTagDraft] = useState<TagDraft | null>(null)
  const [renameDraft, setRenameDraft] = useState<RenameDraft | null>(null)
  const [customPath, setCustomPath] = useState('')
  return {
    draft,
    setDraft,
    mergeDraft,
    setMergeDraft,
    syncDraft,
    setSyncDraft,
    tagDraft,
    setTagDraft,
    renameDraft,
    setRenameDraft,
    customPath,
    setCustomPath,
  }
}
