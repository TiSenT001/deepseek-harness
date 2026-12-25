/**
 * Pur Studio autosave: debounce controller snapshots, resolve write conflicts
 * through the pane's confirm dialog, and report failures as notices. A
 * successful write hands the persisted snapshot and its version stamp back to
 * the pane, which broadcasts them to sibling windows.
 * @module dsh-obsidian-vault/client/pur/pane-save
 */
import { useCallback, useEffect, useRef } from 'react'
import type { PurController, PurStudioDocument } from '../../pur-kernel/index.ts'
import type { Translate } from '../i18n.ts'
import { VaultWriteConflict } from '../api.ts'
import { saveStudioDocument } from './loader.ts'
import type { PurStudioSaveStamp } from './loader.ts'
import type { DEFAULT_CLIENT_SETTINGS } from './pane-settings.ts'

/** Input for {@link usePurScheduledSave}. */
export interface PurScheduledSaveInput {
  readonly path: string
  readonly t: Translate
  readonly askConfirm: (text: string) => Promise<boolean>
  readonly showNotice: (text: string) => void
  readonly controllerRef: { current: PurController | null }
  readonly clientSettingsRef: { current: typeof DEFAULT_CLIENT_SETTINGS }
  /**
   * Called after a write succeeds, with a snapshot of the state that was
   * persisted, the version the write produced, and the document path.
   */
  readonly onSaved?: (document: PurStudioDocument, stamp: PurStudioSaveStamp, path: string) => void
}

/** Callbacks the pane uses for automatic and manual writes. */
export interface PurSaveControls {
  /** Queue one write, honouring the autosave switch and interval. */
  schedule(): void
  /** Flush now, bypassing the autosave switch and interval. */
  saveNow(): void
}

/**
 * Create the periodic writer used by the pane's sink, plus an explicit save
 * for Ctrl+S. The switch only gates automatic writes; an explicit save always
 * works.
 * @param input - document path, translator, dialog, controller, settings, and the saved callback.
 * @returns the save controls.
 */
export function usePurScheduledSave({
  path,
  t,
  askConfirm,
  showNotice,
  controllerRef,
  clientSettingsRef,
  onSaved,
}: PurScheduledSaveInput): PurSaveControls {
  const saveTimerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
  }, [])
  const persist = useCallback(() => {
    const controller = controllerRef.current
    if (controller === null) return
    // The write resolves asynchronously. The loader cache keeps the live tree as
    // before, while the saved callback receives a snapshot captured now, so the
    // peer broadcast and version baseline describe exactly what was serialized
    // even when the user keeps editing while the write is in flight.
    const capture = (source: PurController): { live: PurStudioDocument; snapshot: PurStudioDocument } => ({
      live: { elements: source.state.elements, viewState: source.state.view },
      snapshot: {
        elements: structuredClone(source.state.elements),
        viewState: { ...source.state.view },
      },
    })
    const first = capture(controller)
    const write = (draft: { live: PurStudioDocument; snapshot: PurStudioDocument }, force: boolean): Promise<void> => {
      return saveStudioDocument(path, draft.live, force).then((stamp) => {
        onSaved?.(draft.snapshot, stamp, path)
      })
    }
    void write(first, false).catch(async (error: unknown) => {
      if (error instanceof VaultWriteConflict) {
        const overwrite = await askConfirm(`${t('pur.saveConflictTitle')}\n\n${t('pur.saveConflictBody')}`)
        if (overwrite) {
          // The confirmation may have waited a while; persist the state the user
          // is looking at when they accept the overwrite.
          await write(capture(controller), true)
            .catch(() => showNotice(t('pur.saveFailed')))
        } else showNotice(t('pur.saveConflictKept'))
        return
      }
      showNotice(t('pur.saveFailed'))
    })
  }, [askConfirm, controllerRef, onSaved, path, showNotice, t])
  const schedule = useCallback(() => {
    const settings = clientSettingsRef.current
    // The switch owns periodic writes; a disabled switch leaves the document
    // dirty until Ctrl+S or Save As.
    if (!settings.autoSaveEnabled) return
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      persist()
    }, Math.max(1, settings.autoSaveMinutes) * 60_000)
  }, [clientSettingsRef, persist])
  const saveNow = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    persist()
  }, [persist])
  return { schedule, saveNow }
}
