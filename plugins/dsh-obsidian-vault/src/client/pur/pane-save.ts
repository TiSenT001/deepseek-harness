/**
 * Pur Studio autosave: debounce controller snapshots, resolve write conflicts
 * through the pane's confirm dialog, and report failures as notices.
 * @module dsh-obsidian-vault/client/pur/pane-save
 */
import { useCallback, useEffect, useRef } from 'react'
import type { PurController } from '../../pur-kernel/index.ts'
import type { Translate } from '../i18n.ts'
import { VaultWriteConflict } from '../api.ts'
import { saveStudioDocument } from './loader.ts'
import type { DEFAULT_CLIENT_SETTINGS } from './pane-settings.ts'

/** Input for {@link usePurScheduledSave}. */
export interface PurScheduledSaveInput {
  readonly path: string
  readonly t: Translate
  readonly askConfirm: (text: string) => Promise<boolean>
  readonly showNotice: (text: string) => void
  readonly controllerRef: { current: PurController | null }
  readonly clientSettingsRef: { current: typeof DEFAULT_CLIENT_SETTINGS }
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
 * @param input - document path, translator, dialog, controller, and settings.
 * @returns the save controls.
 */
export function usePurScheduledSave({
  path,
  t,
  askConfirm,
  showNotice,
  controllerRef,
  clientSettingsRef,
}: PurScheduledSaveInput): PurSaveControls {
  const saveTimerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
  }, [])
  const persist = useCallback(() => {
    const controller = controllerRef.current
    if (controller === null) return
    const document = { elements: controller.state.elements, viewState: controller.state.view }
    void saveStudioDocument(path, document).catch(async (error: unknown) => {
      if (error instanceof VaultWriteConflict) {
        const overwrite = await askConfirm(`${t('pur.saveConflictTitle')}\n\n${t('pur.saveConflictBody')}`)
        if (overwrite) await saveStudioDocument(path, document, true).catch(() => showNotice(t('pur.saveFailed')))
        else showNotice(t('pur.saveConflictKept'))
        return
      }
      showNotice(t('pur.saveFailed'))
    })
  }, [askConfirm, controllerRef, path, showNotice, t])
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
