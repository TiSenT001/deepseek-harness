/** Full-history search from the changesets panel. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmCommit } from '@deepseek-ai/dsh-scm/types'

/** Everything the search action reads. */
export interface SearchActionsOptions {
  readonly alive: MutableRefObject<boolean>
  readonly changesetFilter: string
  readonly searchCommits: (query: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmCommit[]>>
  readonly setDeepResults: Dispatch<SetStateAction<readonly ScmCommit[] | null>>
  readonly setDeepLabel: Dispatch<SetStateAction<string | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the changesets panel calls. */
export interface SearchActionsState {
  readonly runSearch: () => Promise<void>
}

/**
 * Search every commit message.
 * @param options - the reader, the filter, and the results cache sinks.
 * @returns the search entry.
 */
export function useSearchActions(options: SearchActionsOptions): SearchActionsState {
  const { alive, changesetFilter, searchCommits, setDeepResults, setDeepLabel, notify } = options

  const runSearch = async (): Promise<void> => {
    const query = changesetFilter.trim()
    if (query.length === 0) return
    const result = await searchCommits(query, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setDeepResults(result.value)
      setDeepLabel(query)
    } else {
      notify(false, result.error.message)
    }
  }

  return { runSearch }
}
