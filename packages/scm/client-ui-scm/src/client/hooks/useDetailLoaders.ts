/** Lazy loaders for the detail views and the review comments of the selected commit. */

import { useEffect } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  ScmBranchPr, ScmIncoming, ScmReviewComment, ScmShelf, ScmSnapshotResult, ScmTag,
} from '@deepseek-ai/dsh-scm/types'
import type { ScmTab } from './useSelection.ts'

/** Everything the lazy loaders read. */
export interface DetailLoadersOptions {
  readonly alive: MutableRefObject<boolean>
  readonly tab: ScmTab
  readonly snapshot: ScmSnapshotResult | null
  readonly repoRoot: string | null
  readonly selected: string | null
  readonly incomingData: ScmIncoming | null
  readonly setIncomingData: Dispatch<SetStateAction<ScmIncoming | null>>
  readonly tagsData: readonly ScmTag[] | null
  readonly setTagsData: Dispatch<SetStateAction<readonly ScmTag[] | null>>
  readonly shelvesData: readonly ScmShelf[] | null
  readonly setShelvesData: Dispatch<SetStateAction<readonly ScmShelf[] | null>>
  readonly setPrs: Dispatch<SetStateAction<readonly ScmBranchPr[]>>
  readonly setComments: Dispatch<SetStateAction<readonly ScmReviewComment[]>>
  readonly incoming: (signal: AbortSignal) => Promise<RemoteResult<ScmIncoming>>
  readonly tags: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmTag[]>>
  readonly shelves: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmShelf[]>>
  readonly pullRequests: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmBranchPr[]>>
  readonly reviewComments: (commit: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmReviewComment[]>>
}

/**
 * Load the incoming view, labels, shelves, change requests, and review comments when first needed.
 * @param options - the readers and the caches they fill.
 */
export function useDetailLoaders(options: DetailLoadersOptions): void {
  const {
    alive, tab, snapshot, repoRoot, selected, incomingData, setIncomingData, tagsData, setTagsData, shelvesData,
    setShelvesData, setPrs, setComments, incoming, tags, shelves, pullRequests, reviewComments,
  } = options

  useEffect(() => {
    if (tab !== 'incoming' || incomingData !== null) return
    const controller = new AbortController()
    void incoming(controller.signal).then((result) => {
      if (alive.current && result.ok) setIncomingData(result.value)
    })
    return () => { controller.abort() }
  }, [tab, incomingData, incoming, alive, setIncomingData])

  // A fetch changes what a pull would bring in; drop the cached incoming view
  // whenever a reload publishes a new snapshot.
  useEffect(() => {
    setIncomingData(null)
  }, [snapshot, setIncomingData])

  useEffect(() => {
    if (tab !== 'tags' || tagsData !== null) return
    const controller = new AbortController()
    void tags(controller.signal).then((result) => {
      if (alive.current && result.ok) setTagsData(result.value)
    })
    return () => { controller.abort() }
  }, [tab, tagsData, tags, alive, setTagsData])

  useEffect(() => {
    if (tab !== 'shelves' || shelvesData !== null) return
    const controller = new AbortController()
    void shelves(controller.signal).then((result) => {
      if (alive.current && result.ok) setShelvesData(result.value)
    })
    return () => { controller.abort() }
  }, [tab, shelvesData, shelves, alive, setShelvesData])

  useEffect(() => {
    if (repoRoot === null) return
    const controller = new AbortController()
    void pullRequests(controller.signal).then((result) => {
      if (alive.current && result.ok) setPrs(result.value)
    })
    return () => { controller.abort() }
  }, [repoRoot, pullRequests, alive, setPrs])

  useEffect(() => {
    if (selected === null) {
      setComments([])
      return
    }
    const controller = new AbortController()
    void reviewComments(selected, controller.signal).then((result) => {
      if (alive.current && result.ok) setComments(result.value)
    })
    return () => { controller.abort() }
  }, [selected, reviewComments, alive, setComments])
}
