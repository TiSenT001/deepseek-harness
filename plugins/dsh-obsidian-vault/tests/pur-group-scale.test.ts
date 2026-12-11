/**
 * Multi-selection scaling: dragging one selected card's handle scales every
 * selected card by the same factor, so their aspect ratios stay intact.
 * @module dsh-obsidian-vault/tests/pur-group-scale
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PurController } from '../src/pur-kernel/index.ts'
import type { PurElement } from '../src/pur-kernel/index.ts'
import { LABELS, envOf } from './helpers/pur-adapter-fixtures.ts'

/** One image card. */
function card(id: string, x: number, y: number, w: number, h: number): PurElement {
  return { id, type: 'image', x, y, w, h, original: `pur-asset:${id}.png`, rotation: 0, opacity: 1 }
}

test('dragging a selected handle scales every selected card by one factor', () => {
  const controller = new PurController(envOf(), LABELS, [
    card('a', 0, 0, 100, 100),
    card('b', 200, 0, 200, 100),
  ])
  controller.state.selectedIds.add('a')
  controller.state.selectedIds.add('b')
  controller.pointerDown({ clientX: 100, clientY: 100, rectLeft: 0, rectTop: 0, button: 0, ctrlKey: false, metaKey: false, shiftKey: false })
  controller.pointerMove({ clientX: 200, clientY: 200, rectLeft: 0, rectTop: 0, button: 0, ctrlKey: false, metaKey: false, shiftKey: false })
  const a = controller.state.elements.find((element) => element.id === 'a')
  const b = controller.state.elements.find((element) => element.id === 'b')
  assert.ok(a !== undefined && b !== undefined)
  assert.deepEqual({ x: a.x, y: a.y, w: a.w, h: a.h }, { x: 0, y: 0, w: 200, h: 200 })
  assert.deepEqual({ x: b.x, y: b.y, w: b.w, h: b.h }, { x: 400, y: 0, w: 400, h: 200 })
  // Both pictures remain square / 2:1 respectively.
  assert.equal((a.w ?? 0) / (a.h ?? 1), 1)
  assert.equal((b.w ?? 0) / (b.h ?? 1), 2)
})

test('guides can be hidden while snapping still applies', () => {
  const controller = new PurController(envOf(), LABELS, [card('fixed', 100, 100, 200, 100), card('moving', 304, 400, 200, 100)])
  controller.canvasOptions.showGuides = false
  controller.state.selectedIds.add('moving')
  controller.pointerDown({ clientX: 314, clientY: 410, rectLeft: 0, rectTop: 0, button: 0, ctrlKey: false, metaKey: false, shiftKey: false })
  controller.pointerMove({ clientX: 314, clientY: 410, rectLeft: 0, rectTop: 0, button: 0, ctrlKey: false, metaKey: false, shiftKey: false })
  const moving = controller.state.elements.find((element) => element.id === 'moving')
  assert.ok(moving !== undefined)
  assert.equal(moving.x, 300)
  assert.deepEqual(controller.state.snapGuides, { x: null, y: null })
})
