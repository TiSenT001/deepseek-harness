/** Label actions: create from the open draft and delete by name. */

import type { Dispatch, SetStateAction } from 'react'
import type { ScmTag } from '@deepseek-ai/dsh-scm/types'
import type { TagDraft } from '../components/DraftBars.tsx'
import type { ScmActionsState } from './useScmActions.ts'
import type { Translate } from '../translate.ts'

/** Everything the label actions read. */
export interface LabelActionsOptions {
  readonly t: Translate
  readonly run: ScmActionsState['run']
  readonly tagDraft: TagDraft | null
  readonly setTagDraft: Dispatch<SetStateAction<TagDraft | null>>
  readonly setTagsData: Dispatch<SetStateAction<readonly ScmTag[] | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the labels panel calls. */
export interface LabelActionsState {
  readonly createLabel: () => Promise<void>
  readonly deleteLabel: (name: string) => Promise<void>
}

/**
 * Own label creation and deletion.
 * @param options - the writer and the labels cache sink.
 * @returns the label entries.
 */
export function useLabelActions(options: LabelActionsOptions): LabelActionsState {
  const { t, run, tagDraft, setTagDraft, setTagsData, notify } = options

  const createLabel = async (): Promise<void> => {
    if (tagDraft === null) return
    const name = tagDraft.name.trim()
    if (name.length === 0) {
      notify(false, t('code.invalid-tag'))
      return
    }
    const draft = tagDraft
    setTagDraft(null)
    const operation = await run('tag', { kind: 'createTag', name, target: draft.target })
    if (operation?.ok === true) setTagsData(null)
  }

  const deleteLabel = async (name: string): Promise<void> => {
    const operation = await run('deleteTag', { kind: 'deleteTag', name })
    if (operation?.ok === true) setTagsData(null)
  }

  return { createLabel, deleteLabel }
}
