/** Branch-chip and tab menus of the panel. */

import type { ReactNode } from 'react'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { IconBranchOutlineRegular, IconWorkspaceTreeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { Lane } from '../model.ts'
import type { Translate } from '../translate.ts'
import { TAB_ICONS } from './tab-icons.tsx'

/**
 * Branch-chip menu: every local branch plus the two creation entries.
 * @param lanes - plotted lanes.
 * @param t - locale lookup.
 * @returns the menu entries.
 */
export function branchMenuItems(lanes: readonly Lane[], t: Translate): readonly MenuEntry[] {
  return [
    ...lanes
      .filter(lane => lane.branch !== null && !lane.branch.remote)
      .map((lane): MenuEntry => ({
        id: `branch:${lane.label}`,
        label: lane.label,
        disabled: lane.branch?.current === true,
        icon: <IconBranchOutlineRegular size={16} />,
      })),
    { type: 'separator', id: 'branch-menu-sep' },
    { id: 'newBranch', label: t('toolbar.newBranch'), icon: <IconBranchOutlineRegular size={16} /> },
    { id: 'workspaces', label: t('workspace.switch'), icon: <IconWorkspaceTreeOutlineRegular size={16} /> },
  ]
}

/** Tabs the panel offers, in menu order. */
const TAB_ORDER = ['pending', 'incoming', 'compare', 'tags', 'prs', 'shelves', 'changesets', 'blame', 'commit', 'github'] as const

/**
 * Detail-tab menu: one labelled row per tab.
 * @param t - locale lookup.
 * @returns the menu entries.
 */
export function tabMenuItems(t: Translate): readonly MenuEntry[] {
  return TAB_ORDER.map((key): MenuEntry & { icon: ReactNode } => ({
    id: key,
    label: t(`tab.${key}`),
    icon: TAB_ICONS[key],
  }))
}
