/**
 * Pur Studio client settings: load the Host's canvas preferences, expose the
 * live ref used by save/run callbacks, and apply interaction options to an
 * already-open controller.
 * @module dsh-obsidian-vault/client/pur/pane-settings
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchPurClientSettings } from '../api-vault.ts'
import type { PurController, PurRenderPreferences } from '../../pur-kernel/index.ts'

/** Defaults used until the Host answers with the configured settings. */
export const DEFAULT_CLIENT_SETTINGS = {
  runTimeoutMs: 1500,
  saveDelayMs: 400,
  largeCanvasHintMb: 4,
  showGrid: true,
  allowCodeExecution: true,
  exportScale: 1,
  exportTransparent: true,
  exportJpgQuality: 0.9,
  gridOpacity: 1,
  snapEnabled: true,
  showGuides: true,
  showInSidebar: false,
  autoSaveEnabled: false,
  autoSaveMinutes: 1,
  snapDistance: 8,
  autoPanMaxSpeed: 12,
  lineHitTolerance: 25,
}

/** Shape returned by {@link usePurClientSettings}. */
export interface PurClientSettingsState {
  readonly clientSettings: typeof DEFAULT_CLIENT_SETTINGS
  readonly clientSettingsRef: { current: typeof DEFAULT_CLIENT_SETTINGS }
  readonly preferences: PurRenderPreferences
}

/**
 * Render preferences derived from the configured grid visibility.
 * @param showGrid - whether the grid is drawn.
 * @param gridOpacity - grid line opacity.
 * @returns the render preferences.
 */
export function preferencesOf(showGrid: boolean, gridOpacity: number): PurRenderPreferences {
  return { backgroundColor: 'transparent', gridColor: '#333333', showGrid, gridOpacity }
}

/**
 * Load client settings and keep the controller's shared options in sync.
 * @param controllerRef - the live controller, when mounted.
 * @param dirtyRef - frame invalidation flag.
 * @returns settings, their live ref, and render preferences.
 */
export function usePurClientSettings(
  controllerRef: { current: PurController | null },
  dirtyRef: { current: boolean },
): PurClientSettingsState {
  const [clientSettings, setClientSettings] = useState(DEFAULT_CLIENT_SETTINGS)
  const clientSettingsRef = useRef(DEFAULT_CLIENT_SETTINGS)
  useEffect(() => {
    clientSettingsRef.current = clientSettings
    // Canvas behaviour is read from the controller's shared options object, so a
    // saved change reaches an already-open canvas without recreating it.
    const controller = controllerRef.current
    if (controller !== null) {
      controller.canvasOptions.snapEnabled = clientSettings.snapEnabled
      controller.canvasOptions.snapDistance = clientSettings.snapDistance
      controller.canvasOptions.showGuides = clientSettings.showGuides
      controller.canvasOptions.autoPanMaxSpeed = clientSettings.autoPanMaxSpeed
      controller.canvasOptions.lineHitTolerance = clientSettings.lineHitTolerance
      dirtyRef.current = true
    }
  }, [clientSettings, controllerRef, dirtyRef])
  useEffect(() => {
    void fetchPurClientSettings().then((next) => setClientSettings(next)).catch(() => undefined)
  }, [])
  const preferences = useMemo(
    () => preferencesOf(clientSettings.showGrid, clientSettings.gridOpacity),
    [clientSettings.showGrid, clientSettings.gridOpacity],
  )
  return { clientSettings, clientSettingsRef, preferences }
}
