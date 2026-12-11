/** Comparison actions: load a revision pair, open a compare tab, and open one file's diff. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmComparison, ScmFileDiff } from '@deepseek-ai/dsh-scm/types'
import type { CompareMode } from '../panels/ComparePanel.tsx'
import type { ScmTab } from './useSelection.ts'

/** Everything the comparison actions read. */
export interface CompareActionsOptions {
  readonly alive: MutableRefObject<boolean>
  readonly compare: (base: string, head: string, mode: CompareMode, signal: AbortSignal) => Promise<RemoteResult<ScmComparison>>
  readonly compareFile: (
    base: string,
    head: string,
    mode: CompareMode,
    path: string,
    ignoreWhitespace: boolean,
    signal: AbortSignal,
  ) => Promise<RemoteResult<ScmFileDiff>>
  readonly incomingDiff: (path: string, signal: AbortSignal) => Promise<RemoteResult<ScmFileDiff>>
  readonly compareBase: string
  readonly compareHead: string
  readonly compareMode: CompareMode
  /** Read patches with whitespace changes folded away. */
  readonly ignoreWhitespace: boolean
  readonly setComparison: Dispatch<SetStateAction<ScmComparison | null>>
  readonly setComparePath: Dispatch<SetStateAction<string | null>>
  readonly setCompareFileDiff: Dispatch<SetStateAction<ScmFileDiff | null>>
  readonly setCompareBase: Dispatch<SetStateAction<string>>
  readonly setCompareHead: Dispatch<SetStateAction<string>>
  readonly setIncomingPath: Dispatch<SetStateAction<string | null>>
  readonly setIncomingFileDiff: Dispatch<SetStateAction<ScmFileDiff | null>>
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the compare and incoming panels call. */
export interface CompareActionsState {
  readonly openIncomingDiff: (path: string) => Promise<void>
  readonly loadComparison: (base: string, head: string, mode: CompareMode) => Promise<void>
  readonly openCompare: (base: string, head: string) => Promise<void>
  readonly openCompareFile: (path: string) => Promise<void>
}

/**
 * Own comparison loading and file-diff opening.
 * @param options - the readers and the compare/incoming state sinks.
 * @returns the comparison entries.
 */
export function useCompareActions(options: CompareActionsOptions): CompareActionsState {
  const {
    alive, compare, compareFile, incomingDiff, compareBase, compareHead, compareMode, ignoreWhitespace, setComparison, setComparePath,
    setCompareFileDiff, setCompareBase, setCompareHead, setIncomingPath, setIncomingFileDiff, setTab, notify,
  } = options

  const openIncomingDiff = async (path: string): Promise<void> => {
    setIncomingPath(path)
    const result = await incomingDiff(path, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setIncomingFileDiff(result.value)
    else notify(false, result.error.message)
  }

  const loadComparison = async (base: string, head: string, mode: CompareMode): Promise<void> => {
    // Stale results of the previous pair must not show while the new pair loads.
    setComparison(null)
    setComparePath(null)
    setCompareFileDiff(null)
    const result = await compare(base, head, mode, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setComparison(result.value)
    else notify(false, result.error.message)
  }

  const openCompare = async (base: string, head: string): Promise<void> => {
    setTab('compare')
    setCompareBase(base)
    setCompareHead(head)
    await loadComparison(base, head, compareMode)
  }

  const openCompareFile = async (path: string): Promise<void> => {
    setComparePath(path)
    const result = await compareFile(compareBase, compareHead, compareMode, path, ignoreWhitespace, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setCompareFileDiff(result.value)
    else notify(false, result.error.message)
  }

  return { openIncomingDiff, loadComparison, openCompare, openCompareFile }
}
