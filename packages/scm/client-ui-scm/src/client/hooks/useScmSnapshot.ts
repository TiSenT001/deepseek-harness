/** Snapshot loading and polling of the version-control panel. */

import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmSnapshotResult } from '@deepseek-ai/dsh-scm/types'

/** Everything the snapshot state depends on. */
export interface SnapshotOptions {
  readonly load: (signal: AbortSignal) => Promise<RemoteResult<ScmSnapshotResult>>
  readonly alive: MutableRefObject<boolean>
}

/** Snapshot state and the reload entry the panel's writes call. */
export interface SnapshotState {
  readonly snapshot: ScmSnapshotResult | null
  readonly setSnapshot: Dispatch<SetStateAction<ScmSnapshotResult | null>>
  readonly reload: (signal?: AbortSignal) => Promise<void>
}

/**
 * Load the checkout snapshot, refresh it every fifteen seconds while the page is visible,
 * and on focus or visibility changes.
 * @param options - the remote loader and the panel's liveness ref.
 * @returns the snapshot and its reload entry.
 */
export function useScmSnapshot(options: SnapshotOptions): SnapshotState {
  const { load, alive } = options
  const [snapshot, setSnapshot] = useState<ScmSnapshotResult | null>(null)

  const reload = useCallback(async (signal?: AbortSignal): Promise<void> => {
    const controller = new AbortController()
    const result = await load(signal ?? controller.signal)
    if (!alive.current) return
    if (result.ok) {
      setSnapshot(result.value)
      return
    }
    // A transient failure (lock contention during a poll) keeps the last good snapshot.
    setSnapshot(previous => previous !== null && previous.ok
      ? previous
      : { ok: false, code: 'git-failed', message: result.error.message })
  }, [load, alive])

  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal)
    const tick = (): void => {
      if (document.hidden) return
      void reload(controller.signal)
    }
    const timer = window.setInterval(tick, 15_000)
    const onWake = (): void => { tick() }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
    }
  }, [reload])

  return { snapshot, setSnapshot, reload }
}
