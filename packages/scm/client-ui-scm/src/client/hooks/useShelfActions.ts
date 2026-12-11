/** Shelf actions: create, apply, and remove shelves. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmOperation, ScmShelf } from '@deepseek-ai/dsh-scm/types'
import { operationNotice } from '../code-keys.ts'
import type { Translate } from '../translate.ts'

/** Everything the shelf actions read. */
export interface ShelfActionsOptions {
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly shelve: (name: string, keep: boolean, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  readonly unshelve: (name: string, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  readonly removeShelf: (name: string, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  readonly shelfName: string
  readonly setShelfName: Dispatch<SetStateAction<string>>
  readonly setShelvesData: Dispatch<SetStateAction<readonly ScmShelf[] | null>>
  readonly setBusy: (value: string | null) => void
  readonly reload: () => Promise<void>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the shelves panel calls. */
export interface ShelfActionsState {
  readonly shelveNow: (keep: boolean) => Promise<void>
  readonly applyShelfNow: (name: string) => Promise<void>
  readonly removeShelfNow: (name: string) => Promise<void>
}

/**
 * Own shelf creation, application, and removal.
 * @param options - the shelf writer and the panel's state sinks.
 * @returns the shelf entries.
 */
export function useShelfActions(options: ShelfActionsOptions): ShelfActionsState {
  const {
    t, alive, shelve, unshelve, removeShelf, shelfName, setShelfName, setShelvesData, setBusy, reload, notify,
  } = options


  const shelveNow = async (keep: boolean): Promise<void> => {
    const name = shelfName.trim()
    if (name.length === 0) {
      notify(false, t('code.invalid-shelf'))
      return
    }
    setBusy('shelve')
    try {
      const result = await shelve(name, keep, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const operation = result.value
      notify(operation.ok, operationNotice(t, operation))
      if (operation.ok) {
        setShelfName('')
        setShelvesData(null)
        await reload()
      }
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const applyShelfNow = async (name: string): Promise<void> => {
    setBusy('unshelve')
    try {
      const result = await unshelve(name, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        notify(false, result.error.message)
        return
      }
      const operation = result.value
      notify(operation.ok, operationNotice(t, operation))
      setShelvesData(null)
      await reload()
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const removeShelfNow = async (name: string): Promise<void> => {
    const result = await removeShelf(name, new AbortController().signal)
    if (!alive.current) return
    if (!result.ok) {
      notify(false, result.error.message)
      return
    }
    const operation = result.value
    notify(operation.ok, operationNotice(t, operation))
    setShelvesData(null)
  }

  return { shelveNow, applyShelfNow, removeShelfNow }
}
