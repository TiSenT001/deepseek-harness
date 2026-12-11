/** Icons of the panel's tabs, keyed by tab. */

import type { ReactNode } from 'react'
import {
  IconArchiveOutlineRegular, IconChecklistOutlineRegular, IconClockOutlineRegular, IconCompareSplitOutlineRegular,
  IconUserOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { IconScmGithub, IconScmPr, IconScmPull, IconScmTag } from '../icons.tsx'
import type { ScmTab } from '../hooks/useSelection.ts'

export const TAB_ICONS: Readonly<Record<ScmTab, ReactNode>> = {
  pending: <IconChecklistOutlineRegular size={16} />,
  incoming: <IconScmPull size={16} />,
  compare: <IconCompareSplitOutlineRegular size={16} />,
  tags: <IconScmTag size={16} />,
  prs: <IconScmPr size={16} />,
  shelves: <IconArchiveOutlineRegular size={16} />,
  changesets: <IconClockOutlineRegular size={16} />,
  blame: <IconUserOutlineRegular size={16} />,
  commit: <IconClockOutlineRegular size={16} />,
  github: <IconScmGithub size={16} />,
}
