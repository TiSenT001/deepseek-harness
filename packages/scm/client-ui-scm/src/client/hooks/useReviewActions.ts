/** Review-comment actions: add, delete, and publish the selected commit's line comments. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmCommentAnchor, ScmPublishResult, ScmReviewComment } from '@deepseek-ai/dsh-scm/types'
import type { Translate } from '../translate.ts'

/** Everything the review actions read. */
export interface ReviewActionsOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly selected: string | null
  readonly addReviewComment: (
    commit: string,
    body: string,
    anchor: ScmCommentAnchor | null,
    signal: AbortSignal,
  ) => Promise<RemoteResult<readonly ScmReviewComment[]>>
  readonly deleteReviewComment: (commit: string, id: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmReviewComment[]>>
  readonly publishReview: (commit: string, signal: AbortSignal) => Promise<RemoteResult<ScmPublishResult>>
  readonly setComments: Dispatch<SetStateAction<readonly ScmReviewComment[]>>
  readonly setBusy: (value: string | null) => void
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the commit detail pane calls. */
export interface ReviewActionsState {
  readonly addComment: (body: string, anchor: ScmCommentAnchor | null) => Promise<void>
  readonly removeComment: (id: string) => Promise<void>
  readonly publish: (commit: string) => Promise<void>
}

/**
 * Own review comments and their publication.
 * @param options - the review readers and writers, plus the panel's notice sinks.
 * @returns the review entries.
 */
export function useReviewActions(options: ReviewActionsOptions): ReviewActionsState {
  const {
    t, alive, selected, addReviewComment, deleteReviewComment, publishReview, setComments, setBusy, notify,
  } = options

  const addComment = async (body: string, anchor: ScmCommentAnchor | null): Promise<void> => {
    if (selected === null) return
    const result = await addReviewComment(selected, body, anchor, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setComments(result.value)
      notify(true, t('code.comment-added'))
    } else {
      notify(false, result.error.message)
    }
  }

  const removeComment = async (id: string): Promise<void> => {
    if (selected === null) return
    const result = await deleteReviewComment(selected, id, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setComments(result.value)
    else notify(false, result.error.message)
  }

  const publish = async (commit: string): Promise<void> => {
    setBusy('publish')
    try {
      const result = await publishReview(commit, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const value = result.value
      notify(value.ok, value.message)
      if (value.ok && value.url !== null) window.open(value.url, '_blank', 'noopener,noreferrer')
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  return { addComment, removeComment, publish }
}
