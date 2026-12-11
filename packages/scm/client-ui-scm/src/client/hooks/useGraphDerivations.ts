/** Derived maps of the graph and the branch menu. */

import { useMemo } from 'react'
import type { Lane } from '../model.ts'
import { collectAuthors } from '../model.ts'
import type { ScmSnapshot } from '@deepseek-ai/dsh-scm/types'

/** Everything the derivations read. */
export interface GraphDerivationsOptions {
  readonly lanes: readonly Lane[]
  readonly data: ScmSnapshot | null
  readonly selected: string | null
}

/** Derived values the graph and the branch chip read. */
export interface GraphDerivationsState {
  /** Branch labels per head commit: tips carry the hover chip and a fuller tooltip. */
  readonly headsByCommit: ReadonlyMap<string, readonly string[]>
  /** Heads of the checked-out branch, drawn with the brand ring. */
  readonly currentHeads: ReadonlySet<string>
  /** Authors of the loaded commits, most recently active first. */
  readonly authors: readonly { name: string; email: string; time: number; count: number }[]
  /** Revisions the compare selects offer. */
  readonly refOptions: readonly string[]
}

/**
 * Derive the head-label map, current heads, authors, and comparison revisions.
 * @param options - lanes, the loaded snapshot, and the selected commit.
 * @returns the derived values.
 */
export function useGraphDerivations(options: GraphDerivationsOptions): GraphDerivationsState {
  const { lanes, data, selected } = options

  const headsByCommit = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const lane of lanes) {
      const labels = map.get(lane.head)
      if (labels === undefined) map.set(lane.head, [lane.label])
      else labels.push(lane.label)
    }
    return map
  }, [lanes])

  const currentHeads = useMemo(
    () => new Set(lanes.filter(lane => lane.current).map(lane => lane.head)),
    [lanes],
  )

  const authors = useMemo(() => (data === null ? [] : collectAuthors(data)), [data])

  const refOptions = useMemo(() => {
    const options = new Set<string>(['HEAD'])
    for (const branch of data?.branches ?? []) options.add(branch.name)
    if (selected !== null) options.add(selected)
    return [...options]
  }, [data, selected])

  return { headsByCommit, currentHeads, authors, refOptions }
}
