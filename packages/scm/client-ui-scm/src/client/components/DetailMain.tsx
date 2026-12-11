/** Primary detail panels: pending changes, incoming changes, and comparison. */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { ScmChange, ScmComparison, ScmFileDiff, ScmIncoming } from '@deepseek-ai/dsh-scm/types'
import { PendingPanel } from '../panels/PendingPanel.tsx'
import { IncomingPanel } from '../panels/IncomingPanel.tsx'
import { ComparePanel } from '../panels/ComparePanel.tsx'
import type { CompareMode } from '../panels/ComparePanel.tsx'
import type { ScmActionsState } from '../hooks/useScmActions.ts'
import type { Translate } from '../translate.ts'
import type { ScmTab } from '../hooks/useSelection.ts'

/** Everything the three primary panels read and the actions they start. */
export interface DetailMainProps {
  readonly t: Translate
  readonly tab: ScmTab
  readonly busy: boolean
  // Pending changes
  readonly changes: readonly ScmChange[]
  readonly diff: ScmFileDiff | null
  readonly diffPath: string | null
  readonly onToggleStage: (change: ScmChange) => void
  readonly onOpenDiff: (change: ScmChange) => void
  readonly run: ScmActionsState['run']
  readonly onCheckin: () => void
  readonly pendingMessage: string
  readonly setPendingMessage: Dispatch<SetStateAction<string>>
  // Incoming changes
  readonly upstream: string | null
  readonly incomingData: ScmIncoming | null
  readonly onRefreshIncoming: () => void
  readonly onPull: () => void
  readonly onOpenIncomingDiff: (path: string) => void
  readonly incomingPath: string | null
  readonly incomingFileDiff: ScmFileDiff | null
  // Comparison
  readonly compareBase: string
  readonly compareHead: string
  readonly compareMode: CompareMode
  readonly ignoreWhitespace: boolean
  readonly onToggleWhitespace: () => void
  readonly refOptions: readonly string[]
  readonly comparison: ScmComparison | null
  readonly comparePath: string | null
  readonly compareFileDiff: ScmFileDiff | null
  readonly onBase: (ref: string) => void
  readonly onHead: (ref: string) => void
  readonly onSwap: () => void
  readonly onMode: (mode: CompareMode) => void
  readonly onOpenCompareFile: (path: string) => void
}

/**
 * Render the pending, incoming, and comparison panels when their tab is showing.
 * @param props - panel data and the actions they start.
 * @returns the panels.
 */
export function DetailMain(props: DetailMainProps): ReactNode {
  const {
    t, tab, busy, changes, diff, diffPath, onToggleStage, onOpenDiff, run, onCheckin, pendingMessage, setPendingMessage,
    upstream, incomingData, onRefreshIncoming, onPull, onOpenIncomingDiff, incomingPath, incomingFileDiff,
    compareBase, compareHead, compareMode, ignoreWhitespace, onToggleWhitespace, refOptions, comparison, comparePath, compareFileDiff,
    onBase, onHead, onSwap, onMode, onOpenCompareFile,
  } = props
  return (
    <>
      {tab === 'pending' && (
        <PendingPanel
          t={t}
          busy={busy}
          changes={changes}
          diff={diff}
          diffPath={diffPath}
          onToggleStage={onToggleStage}
          onOpenDiff={onOpenDiff}
          onRun={run}
          onCheckin={onCheckin}
          pendingMessage={pendingMessage}
          setPendingMessage={setPendingMessage}
        />
      )}

      {tab === 'incoming' && (
        <IncomingPanel
          t={t}
          busy={busy}
          upstream={upstream}
          incomingData={incomingData}
          onRefresh={onRefreshIncoming}
          onPull={onPull}
          onOpenDiff={onOpenIncomingDiff}
          incomingPath={incomingPath}
          incomingFileDiff={incomingFileDiff}
        />
      )}

      {tab === 'compare' && (
        <ComparePanel
          t={t}
          compareBase={compareBase}
          compareHead={compareHead}
          compareMode={compareMode}
          ignoreWhitespace={ignoreWhitespace}
          onToggleWhitespace={onToggleWhitespace}
          refOptions={refOptions}
          comparison={comparison}
          comparePath={comparePath}
          compareFileDiff={compareFileDiff}
          onBase={onBase}
          onHead={onHead}
          onSwap={onSwap}
          onMode={onMode}
          onOpenFile={onOpenCompareFile}
        />
      )}
    </>
  )
}
