/** Detail panels for labels, change requests, and shelves. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmBranchPr, ScmChangeRequestDetail, ScmShelf, ScmTag } from '@deepseek-ai/dsh-scm/types'
import { TagsPanel } from '../panels/TagsPanel.tsx'
import { PrPanel } from '../panels/PrPanel.tsx'
import { ShelvesPanel } from '../panels/ShelvesPanel.tsx'
import type { Translate } from '../translate.ts'
import type { ScmTab } from '../hooks/useSelection.ts'

/** Everything the labels, PR, and shelves panels read and the actions they start. */
export interface DetailMoreProps {
  readonly t: Translate
  readonly tab: ScmTab
  readonly busy: boolean
  readonly dirty: boolean
  readonly prs: readonly ScmBranchPr[]
  readonly changeRequest: ScmChangeRequestDetail | null
  readonly tagsData: readonly ScmTag[] | null
  readonly shelvesData: readonly ScmShelf[] | null
  readonly shelfName: string
  readonly setShelfName: Dispatch<SetStateAction<string>>
  readonly onRefreshTags: () => void
  readonly onRefreshPrs: () => void
  readonly onOpenCommit: (commit: string) => void
  readonly onConfirmDeleteTag: (name: string) => void
  readonly onShelve: (keep: boolean) => void
  readonly onRefreshShelves: () => void
  readonly onPushShelves: () => void
  readonly onPullShelves: () => void
  readonly onApplyShelf: (name: string) => void
  readonly onConfirmDeleteShelf: (name: string) => void
}

/**
 * Render the labels, change-request, and shelves panels when their tab is showing.
 * @param props - panel data and the actions they start.
 * @returns the panels.
 */
export function DetailMore(props: DetailMoreProps): ReactNode {
  const {
    t, tab, busy, dirty, prs, changeRequest, tagsData, shelvesData, shelfName, setShelfName, onRefreshTags, onRefreshPrs, onOpenCommit,
    onConfirmDeleteTag, onShelve, onRefreshShelves, onPushShelves, onPullShelves, onApplyShelf, onConfirmDeleteShelf,
  } = props
  return (
    <>
      {tab === 'tags' && (
        <TagsPanel
          t={t}
          busy={busy}
          tagsData={tagsData}
          onRefresh={onRefreshTags}
          onOpenCommit={onOpenCommit}
          onDeleteTag={onConfirmDeleteTag}
        />
      )}

      {tab === 'prs' && (
        <PrPanel t={t} prs={prs} detail={changeRequest} onRefresh={onRefreshPrs} />
      )}

      {tab === 'shelves' && (
        <ShelvesPanel
          t={t}
          busy={busy}
          dirty={dirty}
          shelfName={shelfName}
          setShelfName={setShelfName}
          shelvesData={shelvesData}
          onShelve={onShelve}
          onRefresh={onRefreshShelves}
          onPush={onPushShelves}
          onPull={onPullShelves}
          onApply={onApplyShelf}
          onRemove={onConfirmDeleteShelf}
        />
      )}
    </>
  )
}
