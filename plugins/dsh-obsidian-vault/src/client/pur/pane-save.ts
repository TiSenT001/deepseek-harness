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

/**
 * Create the debounced save callback used by the pane's sink.
 * @param input - document path, translator, dialog, controller, and settings.
 * @returns the callback that queues a save.
 */
export function usePurScheduledSave({
  path,
  t,
  askConfirm,
  showNotice,
  controllerRef,
  clientSettingsRef,
}: PurScheduledSaveInput): () => void {
  const saveTimerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
  }, [])
  return useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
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
    }, clientSettingsRef.current.saveDelayMs)
  }, [askConfirm, clientSettingsRef, controllerRef, path, showNotice, t])
}
