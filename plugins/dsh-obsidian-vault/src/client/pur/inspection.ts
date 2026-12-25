/**
 * Canvas-side entry for the workspace rail inspection bridge. The store and
 * pure derivation live in the UI kit so the main bundle's rail and the lazy
 * canvas chunk resolve one globalThis-backed instance; this module re-exports
 * that surface and adds the React publisher hook the canvas pane mounts once
 * its controller is ready.
 * @module dsh-obsidian-vault/client/pur/inspection
 */
import { useEffect, useRef } from 'react'
import type { PurController, PurControllerEffect } from '../../pur-kernel/index.ts'
import { clearPurInspection, publishPurInspection, setPurInspectionHost } from '../ui/kit/pur-inspection.ts'

export * from '../ui/kit/pur-inspection.ts'

/** How often the bridge republishes while the pane is ready. */
export const PUR_INSPECTION_POLL_MS = 120

/** Shape of the pane's controller ref: null before the document loads. */
export interface PurControllerRef {
  readonly current: PurController | null
}

/** Options for {@link usePurInspectionBridge}. */
export interface PurInspectionBridgeOptions {
  /** Vault path of the open canvas document. */
  readonly path: string
  /** The pane's controller ref, read fresh on every publish and focus. */
  readonly controller: PurControllerRef
  /** True once the document loaded and the controller exists. */
  readonly ready: boolean
  /** Drains controller effects; focus commands run through it to repaint and save. */
  readonly run: (effects: readonly PurControllerEffect[]) => void
}

/**
 * Publish this pane's canvas state to the workspace rail and register its
 * focus command. Call once after `run` exists in the pane component. The
 * cleanup stops the poll, unregisters the host and drops this path's snapshot;
 * publishing is fingerprint-diffed, so the poll does not re-render the rail
 * while nothing the rail shows changed.
 * @param options - path, controller ref, readiness and the effect runner.
 */
export function usePurInspectionBridge({ path, controller, ready, run }: PurInspectionBridgeOptions): void {
  const runRef = useRef(run)
  runRef.current = run
  useEffect(() => {
    if (!ready) return undefined
    const live = (): PurController | null => controller.current
    const publish = (): void => {
      const current = live()
      if (current === null) return
      publishPurInspection(path, {
        elements: current.state.elements,
        view: current.state.view,
        selectedIds: current.state.selectedIds,
      })
    }
    publish()
    const unregister = setPurInspectionHost(path, {
      focusElement: (elementId) => {
        const current = live()
        if (current === null) return
        runRef.current(current.focusElement(elementId))
        publish()
      },
      renameElement: (elementId, title) => {
        const current = live()
        if (current === null) return
        runRef.current(current.updateElement(elementId, { title }))
        publish()
      },
    })
    // Fallback while the controller exposes no change event: republishing is a
    // single fingerprint walk and returns the cached snapshot when nothing
    // changed, so the rail never re-renders for idle or pan-only frames.
    const timer = window.setInterval(publish, PUR_INSPECTION_POLL_MS)
    return () => {
      window.clearInterval(timer)
      // Only the pane that still owns the registered host drops the snapshot:
      // a sibling pane showing the same document may have replaced it and keep
      // publishing.
      if (unregister()) clearPurInspection(path)
    }
  }, [path, controller, ready])
}
