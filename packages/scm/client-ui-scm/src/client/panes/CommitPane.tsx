/** Commit tab: the selected commit's detail, or the empty hint. */

import type { ReactNode } from 'react'
import type { ScmCommentAnchor, ScmCommitDetail, ScmReviewComment } from '@deepseek-ai/dsh-scm/types'
import { CommitDetail } from './CommitDetail.tsx'
import { MUTED } from '../styles.ts'
import type { Translate } from '../translate.ts'

/** Everything the commit tab reads and the actions the detail pane starts. */
export interface CommitPaneProps {
  readonly t: Translate
  readonly detail: ScmCommitDetail | null
  readonly patchOpen: boolean
  readonly onPatchOpenChange: (open: boolean) => void
  readonly comments: readonly ScmReviewComment[]
  readonly onBranch: () => void
  readonly onCompare: () => void
  readonly onTag: () => void
  readonly onBlame: (path: string) => void
  readonly onAddComment: (body: string, anchor: ScmCommentAnchor | null) => void
  readonly onDeleteComment: (id: string) => void
  readonly onPushNotes: () => void
  readonly onPullNotes: () => void
  readonly onPublish: () => void
  readonly onCherryPick: () => void
}

/**
 * Render the commit tab.
 * @param props - the selected commit and the actions its detail pane starts.
 * @returns the tab content.
 */
export function CommitPane(props: CommitPaneProps): ReactNode {
  const {
    t, detail, patchOpen, onPatchOpenChange, comments, onBranch, onCompare, onTag, onBlame,
    onAddComment, onDeleteComment, onPushNotes, onPullNotes, onPublish, onCherryPick,
  } = props
  if (detail === null) return <div style={{ padding: 12, ...MUTED }}>{t('detail.empty')}</div>
  return (
    <CommitDetail
      detail={detail}
      t={t}
      patchOpen={patchOpen}
      onPatchOpenChange={onPatchOpenChange}
      onBranch={onBranch}
      onCompare={onCompare}
      onTag={onTag}
      onBlame={onBlame}
      comments={comments}
      onAddComment={onAddComment}
      onDeleteComment={onDeleteComment}
      onPushNotes={onPushNotes}
      onPullNotes={onPullNotes}
      onPublish={onPublish}
      onCherryPick={onCherryPick}
    />
  )
}
