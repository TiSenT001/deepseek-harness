/** Branch and commit context menus of the graph. */

import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  IconBranchOutlineRegular, IconClockOutlineRegular, IconCompareSplitOutlineRegular, IconCopyOutlineRegular,
  IconEditOutlineRegular, IconTrashOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  IconScmCherry, IconScmHome, IconScmMerge, IconScmPr, IconScmPull, IconScmPush, IconScmRebase, IconScmTag,
} from '../icons.tsx'
import type { ScmBranch, ScmBranchPr, ScmCommit } from '@deepseek-ai/dsh-scm/types'
import type { Lane } from '../model.ts'
import type { ScmMenuTarget } from '../hooks/useSelection.ts'
import type { Translate } from '../translate.ts'

/** Locale and repository state both menus derive from. */
interface BranchMenuBase {
  readonly t: Translate
  readonly current: string
  readonly prs: readonly ScmBranchPr[]
}

/**
 * Branch operations shared by explorer rows, fixed labels, and branch-head nodes.
 * @param args - locale, repository state, the lane, and entries another menu already shows.
 * @returns the branch menu entries.
 */
export function buildLaneActionItems(args: BranchMenuBase & {
  readonly lane: Lane
  readonly omitted: ReadonlySet<string> | undefined
}): readonly MenuEntry[] {
  const { t, current, prs, lane, omitted } = args
  const branch = lane.branch
  if (branch === null) return []
  const items: MenuEntry[] = []
  if (branch.remote) {
    items.push({ id: 'track', label: t('branches.track'), icon: <IconScmHome size={16} /> })
    items.push({ id: 'pullFrom', label: t('branches.pullFrom'), disabled: current.length === 0, icon: <IconScmPull size={16} /> })
    items.push({ id: 'pushTo', label: t('branches.pushTo'), disabled: current.length === 0, icon: <IconScmPush size={16} /> })
    items.push({ type: 'separator', id: 'remote-sync' })
    items.push({ id: 'merge', label: t('toolbar.merge'), disabled: current.length === 0, icon: <IconScmMerge size={16} /> })
    items.push({ id: 'rebase', label: t('branches.rebase'), disabled: current.length === 0, icon: <IconScmRebase size={16} /> })
    items.push({ id: 'branchFrom', label: t('branches.branchFrom'), icon: <IconBranchOutlineRegular size={16} /> })
    items.push({ id: 'tagAtTip', label: t('menu.tagAtTip'), icon: <IconScmTag size={16} /> })
    items.push({ id: 'compare', label: t('branches.compare'), icon: <IconCompareSplitOutlineRegular size={16} /> })
    items.push({ type: 'separator', id: 'remote-sep' })
    items.push({ id: 'deleteRemote', label: t('branches.deleteRemote'), danger: true, icon: <IconTrashOutlineRegular size={16} /> })
  } else {
    if (!branch.current) {
      items.push({ id: 'checkout', label: t('toolbar.checkout'), icon: <IconScmHome size={16} /> })
      items.push({ id: 'merge', label: t('toolbar.merge'), icon: <IconScmMerge size={16} /> })
      items.push({ id: 'mergeInto', label: t('branches.mergeInto'), icon: <IconScmMerge size={16} /> })
      items.push({ id: 'rebase', label: t('branches.rebase'), icon: <IconScmRebase size={16} /> })
    }
    items.push({ id: 'pushBranch', label: t('menu.pushBranch'), icon: <IconScmPush size={16} /> })
    items.push({ type: 'separator', id: 'branch-write' })
    items.push({ id: 'branchFrom', label: t('branches.branchFrom'), icon: <IconBranchOutlineRegular size={16} /> })
    items.push({ id: 'tagAtTip', label: t('menu.tagAtTip'), icon: <IconScmTag size={16} /> })
    if (!branch.current) items.push({ id: 'rename', label: t('branches.rename'), icon: <IconEditOutlineRegular size={16} /> })
    items.push({ id: 'compare', label: t('branches.compare'), icon: <IconCompareSplitOutlineRegular size={16} /> })
    items.push({ id: 'copyBranch', label: t('menu.copyBranch'), icon: <IconCopyOutlineRegular size={16} /> })
    items.push({ id: 'focusBranch', label: t('menu.focusBranch'), icon: <IconBranchOutlineRegular size={16} /> })
    items.push({ id: 'applyWorkspace', label: t('menu.applyWorkspace'), icon: <IconScmHome size={16} /> })
    if (prs.some(item => item.branch === lane.label)) {
      items.push({ id: 'openPr', label: t('branches.openPr'), icon: <IconScmPr size={16} /> })
    }
    if (!branch.current) {
      items.push({ type: 'separator', id: 'branch-sep' })
      items.push({ id: 'delete', label: t('toolbar.delete'), danger: true, icon: <IconTrashOutlineRegular size={16} /> })
    }
  }
  return items
    .filter(item => !('label' in item) || omitted?.has(item.id) !== true)
    .map(item => ({ ...item, id: `branch-action:${lane.key}:${item.id}` }))
}

/**
 * Entries of the open context menu: a branch's operations or a commit's operations.
 * @param args - locale, repository state, lanes, and the open menu target.
 * @returns the menu entries.
 */
export function buildMenuItems(args: BranchMenuBase & {
  readonly lanes: readonly Lane[]
  readonly branches: readonly ScmBranch[]
  readonly commits: readonly ScmCommit[]
  readonly menu: ScmMenuTarget | null
}): readonly MenuEntry[] {
  const { t, current, prs, lanes, branches, commits, menu } = args
  if (menu === null) return []
  if (menu.kind === 'branch') {
    const lane = lanes.find(item => item.key === menu.key)
    return lane === undefined ? [] : buildLaneActionItems({ t, current, prs, lane, omitted: undefined })
  }
  const commit = commits.find(item => item.id === menu.key)
  if (commit === undefined) return []
  const headLanes = lanes.filter(lane => lane.head === commit.id)
  const items: MenuEntry[] = [
    { id: 'detail', label: t('menu.detail'), icon: <IconClockOutlineRegular size={16} /> },
    { id: 'checkoutHere', label: t('menu.checkoutHere'), icon: <IconScmHome size={16} /> },
    { type: 'separator', id: 'commit-diff' },
    { id: 'diffPrevious', label: t('menu.diffPrevious'), icon: <IconCompareSplitOutlineRegular size={16} /> },
    { id: 'compareHere', label: t('detail.compareHere'), icon: <IconCompareSplitOutlineRegular size={16} /> },
    { type: 'separator', id: 'commit-write' },
    { id: 'mergeHere', label: t('detail.mergeHere'), icon: <IconScmMerge size={16} /> },
    {
      id: 'mergeCommitInto',
      label: t('detail.mergeInto'),
      disabled: branches.every(branch => branch.remote || branch.current),
      icon: <IconScmMerge size={16} />,
    },
    { id: 'branchAt', label: t('detail.branchHere'), icon: <IconBranchOutlineRegular size={16} /> },
    { id: 'tagAt', label: t('tags.create'), icon: <IconScmTag size={16} /> },
    { id: 'cherryPick', label: t('detail.cherryPick'), icon: <IconScmCherry size={16} /> },
    {
      id: 'dropCommit',
      label: t('menu.dropCommit'),
      danger: true,
      icon: <IconTrashOutlineRegular size={16} />,
    },
    { type: 'separator', id: 'commit-sep' },
    { id: 'copySha', label: t('menu.copySha'), icon: <IconCopyOutlineRegular size={16} /> },
    { id: 'copyShortSha', label: t('menu.copyShortSha'), icon: <IconCopyOutlineRegular size={16} /> },
  ]
  const branchDuplicates = new Set(['compareHere', 'mergeHere', 'branchAt', 'tagAt'])
  const commitItems = items.filter(item => headLanes.length === 0 || !('label' in item) || !branchDuplicates.has(item.id))
  const sharedHeadActions = ['merge', 'branchFrom', 'tagAtTip', 'compare']
  const emittedHeadActions = new Set<string>()
  for (const lane of headLanes) {
    const actions = buildLaneActionItems({ t, current, prs, lane, omitted: emittedHeadActions })
    for (const action of sharedHeadActions) {
      if (actions.some(item => item.id === `branch-action:${lane.key}:${action}`)) emittedHeadActions.add(action)
    }
    if (actions.length === 0) continue
    commitItems.push(
      { type: 'separator', id: `branch-head:${lane.key}` },
      { type: 'label', id: `branch-head-label:${lane.key}`, text: lane.label },
      ...actions,
    )
  }
  return commitItems
}
