/**
 * One pane's note bundle: the parsed note, its backlinks, and its unlinked
 * mentions for a Markdown path. Non-Markdown and absent paths stay empty.
 * @module dsh-obsidian-vault/client/ui/useNoteBundle
 */
import { useEffect, useState } from 'react'
import type { BacklinkDto, NoteDto } from '../../protocol.ts'
import { fileTypeOf } from '../../filetypes.ts'
import { fetchBacklinks, fetchNote, fetchUnlinked } from '../api.ts'

/** The reading view's data for one path. */
export interface NoteBundle {
  readonly note: NoteDto | undefined
  readonly backlinks: readonly BacklinkDto[]
  readonly unlinked: readonly BacklinkDto[]
}

const EMPTY: NoteBundle = { note: undefined, backlinks: [], unlinked: [] }

/** Most recently read note bundles, keyed by vault root and path. */
const noteCache = new Map<string, NoteBundle>()
const NOTE_CACHE_LIMIT = 24

/**
 * Drop the shared note bundles. Tests call this between cases.
 */
export function clearNoteBundleCache(): void {
  noteCache.clear()
}

/** Cache key for one vault/path pair; the root keeps two vaults apart. */
function bundleKey(root: string | undefined, path: string): string {
  return `${root ?? ''}\u0000${path}`
}

/** Remember one successful bundle, evicting the oldest entry past the cap. */
function rememberBundle(key: string, bundle: NoteBundle): void {
  noteCache.set(key, bundle)
  if (noteCache.size <= NOTE_CACHE_LIMIT) return
  const oldest = noteCache.keys().next().value
  if (oldest !== undefined) noteCache.delete(oldest)
}

/**
 * Load one path's note bundle and keep it fresh across index versions.
 * @param path - vault-relative path, or undefined for no fetch.
 * @param version - index version; a bump refetches.
 * @param onError - fetch failure sink; omit to swallow errors (inactive panes).
 * @param root - vault root separating cached bundles across vaults.
 */
export function useNoteBundle(
  path: string | undefined,
  version: number | undefined,
  onError?: (message: string | undefined) => void,
  root?: string,
): NoteBundle {
  const cacheKey = path !== undefined && fileTypeOf(path).kind === 'markdown' ? bundleKey(root, path) : undefined
  const [bundle, setBundle] = useState<NoteBundle>(() => (cacheKey === undefined ? EMPTY : noteCache.get(cacheKey) ?? EMPTY))

  useEffect(() => {
    if (path === undefined || fileTypeOf(path).kind !== 'markdown') {
      setBundle(EMPTY)
      onError?.(undefined)
      return
    }
    const key = bundleKey(root, path)
    const cached = noteCache.get(key)
    if (cached !== undefined && cached.note?.path === path) setBundle(cached)
    let cancelled = false
    void Promise.all([fetchNote(path), fetchBacklinks(path), fetchUnlinked(path)])
      .then(([note, backlinks, unlinked]) => {
        if (cancelled) return
        const next = { note, backlinks, unlinked }
        rememberBundle(key, next)
        setBundle(next)
        onError?.(undefined)
      })
      .catch((cause: unknown) => {
        if (!cancelled) onError?.(cause instanceof Error ? cause.message : String(cause))
      })
    return () => {
      cancelled = true
    }
  }, [path, version, onError, root])

  return path !== undefined && fileTypeOf(path).kind === 'markdown' ? bundle : EMPTY
}
