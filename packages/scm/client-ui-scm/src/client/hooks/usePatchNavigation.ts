/** Patch navigation: expand the patch disclosure and align the next or previous hunk. */

import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { ScmCommitDetail } from '@deepseek-ai/dsh-scm/types'
import { writePref } from '../prefs.ts'
import type { ScmTab } from './useSelection.ts'

/** Everything patch navigation reads. */
export interface PatchNavigationOptions {
  readonly detailRef: RefObject<HTMLDivElement | null>
  readonly toolbarRef: RefObject<HTMLDivElement | null>
  readonly tab: ScmTab
  readonly detail: ScmCommitDetail | null
  readonly patchOpen: boolean
  readonly setPatchOpen: (open: boolean) => void
}

/** Entries the detail toolbar's change buttons call. */
export interface PatchNavigationState {
  readonly scrollToChange: (direction: 1 | -1) => void
  readonly updatePatchOpen: (open: boolean) => void
}

/**
 * Own patch disclosure and hunk navigation.
 * @param options - the detail refs, current tab and commit, and the patch disclosure state.
 * @returns the navigation entries.
 */
export function usePatchNavigation(options: PatchNavigationOptions): PatchNavigationState {
  const { detailRef, toolbarRef, tab, detail, patchOpen, setPatchOpen } = options
  /** Direction queued while a collapsed patch expands before the jump. */
  const pendingDirection = useRef<1 | -1 | null>(null)

  /** Align one rendered hunk at the patch viewport's top, wrapping around at both ends. */
  const scrollDetailToChange = useCallback((direction: 1 | -1): void => {
    const root = detailRef.current
    const toolbar = toolbarRef.current
    if (root === null || toolbar === null) return
    const hunks = [...root.querySelectorAll('[data-hunk]')]
    const patch = hunks[0]?.parentElement
    if (patch == null) return
    const edge = patch.getBoundingClientRect().top
    const target = direction === 1
      ? hunks.find(element => element.getBoundingClientRect().top > edge + 4)
      : [...hunks].reverse().find(element => element.getBoundingClientRect().top < edge - 4)
    const fallback = direction === 1 ? hunks[0] : hunks[hunks.length - 1]
    const chosenHunk = target ?? fallback
    if (chosenHunk === undefined) return
    chosenHunk.scrollIntoView({ block: 'start', behavior: 'instant' })
    root.scrollTo({
      top: root.scrollTop + chosenHunk.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom - 8,
      behavior: 'instant',
    })
  }, [detailRef, toolbarRef])

  useEffect(() => {
    const direction = pendingDirection.current
    if (direction === null) return
    pendingDirection.current = null
    if (tab === 'commit' && detail !== null && patchOpen) scrollDetailToChange(direction)
  }, [detail, patchOpen, tab, scrollDetailToChange])

  /** Update the patch disclosure and its stored preference from one user gesture. */
  const updatePatchOpen = useCallback((open: boolean): void => {
    writePref('dsh.scm.section.patch', String(open))
    setPatchOpen(open)
  }, [setPatchOpen])

  /** Expand a collapsed commit patch before navigating to its hunks. */
  const scrollToChange = useCallback((direction: 1 | -1): void => {
    if (tab === 'commit' && detail !== null && !patchOpen) {
      pendingDirection.current = direction
      updatePatchOpen(true)
      return
    }
    scrollDetailToChange(direction)
  }, [tab, detail, patchOpen, updatePatchOpen, scrollDetailToChange])

  return { scrollToChange, updatePatchOpen }
}
