/**
 * Pointer dispatch: press, motion and release. The three entry points turn
 * raw events into state mutations and effects; the subroutines they share live
 * in `controller-gestures`.
 * @module dsh-obsidian-vault/pur-kernel/controller-pointer
 */
import { findElement, screenToWorld, worldRect } from './geometry.ts'
import { handlePositions, RESIZE_HANDLES, resizeRect, type PurResizeHandle } from './resize-handles.ts'
import { elementAt, lineEndpointAt, pinAt } from './hit-test.ts'
import { pushHistory } from './history.ts'
import { finishPinDrag, local, momentumStep, reparentDragged } from './controller-gestures.ts'
import { applyDragToPointer } from './controller-drag.ts'
import { snapDrag, snapResize } from './controller-snap.ts'
import type { PurMultiResizeItem } from './controller-types.ts'
import type { PurElement } from './types.ts'

/**
 * Snap radius to use for this controller: zero when snapping is switched off.
 * @param tools - shared controller tools.
 * @returns the radius in screen pixels.
 */
function snapPixels(tools: PurControllerTools): number {
  return tools.options.snapEnabled ? tools.options.snapDistance : 0
}
import type { PurControllerEffect, PurControllerState, PurControllerTools, PurPointerEvent } from './controller-types.ts'

/**
 * Handle a pointer press: pin drags first, then resize handles, then element
 * selection or rubber-band selection, and panning on middle/right buttons.
 * @param tools - shared controller tools.
 * @param event - the pointer event.
 * @returns the effects, empty while a dialog is open.
 */
export function pointerDown(tools: PurControllerTools, event: PurPointerEvent): PurControllerEffect[] {
  const { state } = tools
  if (tools.env.hasOpenDialog()) return []
  const { sx, sy } = local(event)
  const world = screenToWorld(state.view, sx, sy)
  state.lastMouse = { x: event.clientX, y: event.clientY }
  state.lastLocal = { x: sx, y: sy }

  const clickedPin = pinAt(state.elements, world.x, world.y, state.view.scale)
  const clickedEndpoint = lineEndpointAt(state.elements, world.x, world.y, state.view.scale)

  if (clickedPin !== null && event.button === 0 && clickedPin.isOutput) {
    state.pinDrag = { fromNodeId: clickedPin.nodeId, fromPinId: clickedPin.pinId, mouseScreenX: sx, mouseScreenY: sy, lineId: null }
    return [{ type: 'cursor', cursor: 'crosshair' }, { type: 'render' }]
  }

  if (clickedEndpoint !== null && event.button === 0) {
    const line = state.elements.find((el) => el.id === clickedEndpoint.lineId)
    if (line !== undefined && line.type === 'line') {
      if (clickedEndpoint.isFrom) {
        state.pinDrag = { fromNodeId: null, fromPinId: null, toNodeId: line.to, toPinId: line.toPin, mouseScreenX: sx, mouseScreenY: sy, lineId: line.id, dragMode: 'relink-from' }
      } else {
        state.pinDrag = { fromNodeId: line.from, fromPinId: line.fromPin ?? null, mouseScreenX: sx, mouseScreenY: sy, lineId: line.id, dragMode: 'relink-to' }
      }
      return [{ type: 'cursor', cursor: 'crosshair' }, { type: 'render' }]
    }
  }

  const grabbed = resizeHandleAt(state, world.x, world.y)
  if (grabbed !== null) {
    const site = findElement(state.elements, grabbed.elementId)
    if (site !== null && site.element.type !== 'line') {
      state.resizing = true
      state.resize = {
        elementId: site.element.id,
        handle: grabbed.handle,
        startX: event.clientX,
        startY: event.clientY,
        w: site.element.w ?? 0,
        h: site.element.h ?? 0,
        x: site.element.x ?? 0,
        y: site.element.y ?? 0,
        parentX: site.parentX,
        parentY: site.parentY,
      }
      if (state.selectedIds.size > 1) {
        const multi: PurMultiResizeItem[] = []
        for (const id of state.selectedIds) {
          const selected = findElement(state.elements, id)
          if (selected === null || selected.element.locked || selected.element.type === 'line') continue
          multi.push({
            element: selected.element,
            x: (selected.element.x ?? 0) + selected.parentX,
            y: (selected.element.y ?? 0) + selected.parentY,
            w: selected.element.w ?? 0,
            h: selected.element.h ?? 0,
            parentX: selected.parentX,
            parentY: selected.parentY,
          })
        }
        if (multi.length > 1) state.resize.multi = multi
      }
      return [{ type: 'cursor', cursor: cursorForHandle(grabbed.handle) }]
    }
  }

  const element = elementAt(state.elements, world.x, world.y, state.view.scale, tools.options.lineHitTolerance)
  if (event.button === 0) {
    if (element !== null) {
      if (event.ctrlKey || event.metaKey) {
        if (state.selectedIds.has(element.id)) state.selectedIds.delete(element.id)
        else state.selectedIds.add(element.id)
      } else {
        if (!state.selectedIds.has(element.id)) {
          state.selectedIds.clear()
          state.selectedIds.add(element.id)
        }
        // A bound connection selects on a single click so Delete and the context menu
        // can reach it; a detached line also drags like a card.
        if (element.type === 'line' && (element.from !== '' || element.to !== '')) return [{ type: 'render' }]
        state.dragging = true
        state.dragStart = {
          clientX: event.clientX,
          clientY: event.clientY,
          pointerWorldX: world.x,
          pointerWorldY: world.y,
          elements: [...state.selectedIds].map((id) => {
            const site = findElement(state.elements, id)
            if (site === null) return null
            return { id: site.element.id, x: (site.element.x ?? NaN) + site.parentX, y: (site.element.y ?? NaN) + site.parentY, parentX: site.parentX, parentY: site.parentY }
          }),
        }
      }
    } else {
      state.selectionBefore = new Set(state.selectedIds)
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) state.selectedIds.clear()
      state.selecting = true
      state.selectionRect = { x: sx, y: sy, w: 0, h: 0 }
    }
  } else if (event.button === 1 || event.button === 2) {
    state.rightClickStart = { x: event.clientX, y: event.clientY }
    state.panStart = { x: state.view.offsetX, y: state.view.offsetY }
    state.panning = true
  }
  return [{ type: 'render' }]
}


/**
 * Which resize handle of the current selection sits under a world point.
 * @param state - controller state.
 * @param x - world x.
 * @param y - world y.
 * @returns the element and handle, or null when the point misses every handle.
 */
function resizeHandleAt(state: PurControllerState, x: number, y: number): { elementId: string; handle: PurResizeHandle } | null {
  for (const id of state.selectedIds) {
    const site = findElement(state.elements, id)
    const element = site?.element
    if (site === null || element === undefined || element.locked || element.type === 'line') continue
    const points = handlePositions({ x: element.x + site.parentX, y: element.y + site.parentY, w: element.w ?? 0, h: element.h ?? 0 })
    const tolerance = 9 / state.view.scale
    for (const handle of RESIZE_HANDLES) {
      const point = points[handle]
      if (Math.abs(x - point.x) > tolerance || Math.abs(y - point.y) > tolerance) continue
      return { elementId: element.id, handle }
    }
  }
  return null
}

/**
 * Handle pointer motion: pin-drag previews, pin and line hover, panning,
 * resizing, element drags and rubber-band updates.
 * @param tools - shared controller tools.
 * @param event - the pointer event.
 * @returns the effects, in upstream call order.
 */
export function pointerMove(tools: PurControllerTools, event: PurPointerEvent): PurControllerEffect[] {
  const { state } = tools
  const effects: PurControllerEffect[] = []
  const dx = event.clientX - state.lastMouse.x
  const dy = event.clientY - state.lastMouse.y
  state.lastMouse = { x: event.clientX, y: event.clientY }
  const { sx, sy } = local(event)
  state.lastLocal = { x: sx, y: sy }
  const world = screenToWorld(state.view, sx, sy)

  if (state.pinDrag !== null) {
    state.pinDrag.mouseScreenX = sx
    state.pinDrag.mouseScreenY = sy
    const hovered = pinAt(state.elements, world.x, world.y, state.view.scale)
    if (state.pinDrag.dragMode === 'relink-from') state.hoverPin = hovered !== null && hovered.isOutput ? hovered : null
    else state.hoverPin = hovered !== null && !hovered.isOutput ? hovered : null
    return [{ type: 'render' }]
  }

  const hovered = pinAt(state.elements, world.x, world.y, state.view.scale)
  const current = state.hoverPin
  const changed = (hovered !== null && current === null) || (hovered === null && current !== null) ||
    (hovered !== null && current !== null && (hovered.nodeId !== current.nodeId || hovered.pinId !== current.pinId))
  if (changed) {
    state.hoverPin = hovered
    effects.push({ type: 'cursor', cursor: hovered !== null ? 'pointer' : 'default' }, { type: 'render' })
  }

  if (!state.panning && !state.dragging && !state.resizing && hovered === null) {
    let nearest: string | null = null
    let nearestDistance = 30 / (state.view.scale || 1)
    const lines: PurElement[] = []
    const collect = (elements: readonly PurElement[]): void => {
      for (const element of elements) {
        if (element.type === 'line') lines.push(element)
        if (element.type === 'group') collect(element.children)
      }
    }
    collect(state.elements)
    for (const line of lines) {
      if (line.type !== 'line') continue
      const from = worldRect(state.elements, line.from)
      const to = worldRect(state.elements, line.to)
      if (from === null || to === null) continue
      const cx1 = from.x + from.w / 2
      const cy1 = from.y + from.h / 2
      const cx2 = to.x + to.w / 2
      const cy2 = to.y + to.h / 2
      for (let t = 0; t <= 1; t += 0.05) {
        const bx = cx1 + (cx2 - cx1) * t
        const by = cy1 + (cy2 - cy1) * t
        const distance = Math.sqrt((world.x - bx) ** 2 + (world.y - by) ** 2)
        if (distance < nearestDistance) { nearest = line.id; nearestDistance = distance }
      }
    }
    if (state.hoveredLineId !== nearest) {
      state.hoveredLineId = nearest
      effects.push({ type: 'render' })
    }
  }

  if (!state.panning && !state.resizing && !state.dragging && !state.selecting && state.pinDrag === null) {
    // Hover feedback: the pointer must say whether it would grab a handle, move a
    // card or start a rubber band before the user commits to a drag.
    const grabbed = resizeHandleAt(state, world.x, world.y)
    if (grabbed !== null) {
      effects.push({ type: 'cursor', cursor: cursorForHandle(grabbed.handle) })
    } else {
      const hovered = elementAt(state.elements, world.x, world.y, state.view.scale, tools.options.lineHitTolerance)
      effects.push({ type: 'cursor', cursor: hovered === null ? 'default' : hovered.type === 'line' ? 'pointer' : 'move' })
    }
  }

  if (state.panning) {
    state.panVel = { x: dx, y: dy }
    state.view.offsetX += dx
    state.view.offsetY += dy
    effects.push({ type: 'render' })
  } else if (state.resizing && state.resize !== null) {
    const resize = state.resize
    if (resize.multi !== undefined) {
      const start = { x: resize.x, y: resize.y, w: resize.w, h: resize.h }
      const moveX = (event.clientX - resize.startX) / state.view.scale
      const moveY = (event.clientY - resize.startY) / state.view.scale
      const next = resizeRect(resize.handle, start, moveX, moveY)
      const scaleX = start.w <= 0 ? 1 : next.w / start.w
      const scaleY = start.h <= 0 ? 1 : next.h / start.h
      const scale = resize.handle === 'e' || resize.handle === 'w' || resize.handle === 'nw' || resize.handle === 'sw'
        ? scaleX
        : resize.handle === 'n' || resize.handle === 's' || resize.handle === 'ne' || resize.handle === 'se'
          ? scaleY
          : (Math.abs(moveX) >= Math.abs(moveY) ? scaleX : scaleY)
      const safeScale = scale > 0 ? scale : 1
      const anchorX = resize.handle.includes('w') ? start.x + start.w : start.x
      const anchorY = resize.handle.includes('n') ? start.y + start.h : start.y
      for (const item of resize.multi) {
        item.element.x = anchorX + (item.x - anchorX) * safeScale - item.parentX
        item.element.y = anchorY + (item.y - anchorY) * safeScale - item.parentY
        item.element.w = item.w * safeScale
        item.element.h = item.h * safeScale
        scaleGroupContents(item.element, safeScale)
      }
      state.snapGuides = { x: null, y: null }
      effects.push({ type: 'render' })
      return effects
    }
    const site = findElement(state.elements, state.resize.elementId)
    if (site !== null && site.element.type !== 'line') {
      const moveX = (event.clientX - state.resize.startX) / state.view.scale
      const moveY = (event.clientY - state.resize.startY) / state.view.scale
      // The session start, not the live element: the pointer delta is measured from
      // the press, so using the already-moved position counted it twice per move and
      // a west or north drag crept away from the pointer.
      const start = {
        x: state.resize.x,
        y: state.resize.y,
        w: state.resize.w,
        h: state.resize.h,
      }
      // Images keep their ratio on corner drags; cards resize freely.
      const aspect = site.element.type === 'image' && state.resize.h > 0
        ? state.resize.w / state.resize.h
        : undefined
      const next = resizeRect(state.resize.handle, start, moveX, moveY, aspect)
      site.element.x = next.x
      site.element.y = next.y
      site.element.w = next.w
      site.element.h = next.h
      // The edge under the pointer latches onto the neighbours' edges and centres,
      // and Alt keeps it exactly where the pointer put it.
      state.snapGuides = { x: null, y: null }
      if (event.altKey !== true && next.w > 0 && next.h > 0) {
        // Snapping an image edge after the aspect lock would change only one
        // side, so images resize freely and keep their ratio.
        const snapped = site.element.type === 'image'
          ? { x: null, y: null }
          : snapResize(state, site.element.id, next, state.resize.handle, snapPixels(tools))
        if (snapped.x !== null) {
          if (state.resize.handle === 'w' || state.resize.handle === 'nw' || state.resize.handle === 'sw') {
            site.element.x = (site.element.x ?? 0) + snapped.x.delta
            site.element.w = (site.element.w ?? 0) - snapped.x.delta
          } else {
            site.element.w = (site.element.w ?? 0) + snapped.x.delta
          }
          if (tools.options.showGuides) state.snapGuides.x = snapped.x.guide
        }
        if (snapped.y !== null) {
          if (state.resize.handle === 'n' || state.resize.handle === 'nw' || state.resize.handle === 'ne') {
            site.element.y = (site.element.y ?? 0) + snapped.y.delta
            site.element.h = (site.element.h ?? 0) - snapped.y.delta
          } else {
            site.element.h = (site.element.h ?? 0) + snapped.y.delta
          }
          if (tools.options.showGuides) state.snapGuides.y = snapped.y.guide
        }
      }
    }
    effects.push({ type: 'render' })
  } else if (state.dragging && state.dragStart !== null) {
    applyDragToPointer(tools)
    // Alt is the escape hatch: a drag with Alt held keeps the exact pointer offset.
    state.snapGuides = { x: null, y: null }
    const primary = state.dragStart.elements.find((entry) => entry !== null)
    if (primary !== undefined && event.altKey !== true) {
      const snap = snapDrag(state, primary.id, snapPixels(tools))
      if (snap.x !== null) {
        for (const entry of state.dragStart.elements) {
          if (entry === null) continue
          const site = findElement(state.elements, entry.id)
          if (site === null || site.element.type === 'line') continue
          site.element.x = (site.element.x ?? 0) + snap.x.delta
        }
        if (tools.options.showGuides) state.snapGuides.x = snap.x.guide
      }
      if (snap.y !== null) {
        for (const entry of state.dragStart.elements) {
          if (entry === null) continue
          const site = findElement(state.elements, entry.id)
          if (site === null || site.element.type === 'line') continue
          site.element.y = (site.element.y ?? 0) + snap.y.delta
        }
        if (tools.options.showGuides) state.snapGuides.y = snap.y.guide
      }
    }
    effects.push({ type: 'render' })
  } else if (state.selecting && state.selectionRect !== null) {
    state.selectionRect.w = event.clientX - event.rectLeft - state.selectionRect.x
    state.selectionRect.h = event.clientY - event.rectTop - state.selectionRect.y
    effects.push({ type: 'render' })
  }
  return effects
}

/**
 * Handle a pointer release: finish pin drags, resizes, selections, drags
 * (with group reparenting) and pans (with the right-click menu test and the
 * first momentum frame, which upstream applies synchronously).
 * @param tools - shared controller tools.
 * @param event - the pointer event.
 * @returns the effects, in upstream call order.
 */
export function pointerUp(tools: PurControllerTools, event: PurPointerEvent): PurControllerEffect[] {
  const { state } = tools
  // Guides only exist for the duration of a drag.
  state.snapGuides = { x: null, y: null }
  const pinEffects = finishPinDrag(tools, event)
  if (pinEffects !== null) return pinEffects
  const effects: PurControllerEffect[] = []

  if (state.resizing) {
    state.resizing = false
    state.resize = null
    pushHistory(tools.history, state.elements)
    return [{ type: 'save' }, { type: 'render' }]
  }

  if (state.selecting && state.selectionRect !== null) {
    let { x, y } = state.selectionRect
    let { w, h } = state.selectionRect
    if (w < 0) { x += w; w = Math.abs(w) }
    if (h < 0) { y += h; h = Math.abs(h) }
    const start = screenToWorld(state.view, x, y)
    const end = screenToWorld(state.view, x + w, y + h)
    const selected = state.elements.filter(
      (el) => el.type !== 'line' && el.x < end.x && el.x + el.w > start.x && el.y < end.y && el.y + el.h > start.y,
    )
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) state.selectedIds.clear()
    for (const element of selected) state.selectedIds.add(element.id)
    state.selectionRect = null
    state.selecting = false
  }

  if (state.dragging) {
    state.dragging = false
    const start = state.dragStart
    const hasMoved = start !== null && start.elements.some((entry) => {
      if (entry === null) return false
      const site = findElement(state.elements, entry.id)
      if (site === null) return false
      return Math.abs((site.element.x ?? NaN) + site.parentX - entry.x) > 1 || Math.abs((site.element.y ?? NaN) + site.parentY - entry.y) > 1
    })
    if (hasMoved && start !== null) {
      for (const entry of start.elements) if (entry !== null) reparentDragged(state, entry.id)
    }
    pushHistory(tools.history, state.elements)
    effects.push({ type: 'save' })
  }

  if (state.panning) {
    state.panning = false
    if (event.button === 2 && state.rightClickStart !== null) {
      const distance = Math.abs(event.clientX - state.rightClickStart.x) + Math.abs(event.clientY - state.rightClickStart.y)
      if (distance < 5) effects.push({ type: 'context-menu', clientX: event.clientX, clientY: event.clientY })
    }
    if (momentumStep(tools)) effects.push({ type: 'render' })
  }
  effects.push({ type: 'cursor', cursor: 'default' }, { type: 'render' })
  return effects
}

/**
 * Cursor the pointer should show over one resize handle.
 * @param handle - the handle under the pointer.
 * @returns a CSS cursor name.
 */
function cursorForHandle(handle: PurResizeHandle): string {
  if (handle === 'n' || handle === 's') return 'ns-resize'
  if (handle === 'e' || handle === 'w') return 'ew-resize'
  if (handle === 'nw' || handle === 'se') return 'nwse-resize'
  return 'nesw-resize'
}

/**
 * Scale a group's children with the group itself, preserving their relative
 * positions and sizes.
 * @param element - the element whose contents scale.
 * @param scale - positive scale factor.
 */
function scaleGroupContents(element: PurElement, scale: number): void {
  if (element.type !== 'group') return
  for (const child of element.children) {
    child.x = (child.x ?? 0) * scale
    child.y = (child.y ?? 0) * scale
    child.w = (child.w ?? 0) * scale
    child.h = (child.h ?? 0) * scale
    scaleGroupContents(child, scale)
  }
}