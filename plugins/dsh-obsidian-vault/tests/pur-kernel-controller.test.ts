/**
 * Controller-layer tests: the kernel controller must match the upstream Pur
 * Studio view method-for-method over the recorded golden scenarios, the
 * context-menu model must match the upstream menu trees, and the history
 * stack must deduplicate and stop at its edges.
 * @module dsh-obsidian-vault/tests/pur-kernel-controller
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PurController, createHistory, pushHistory, redoHistory, undoHistory } from '../src/pur-kernel/index.ts'
import type { PurElement } from '../src/pur-kernel/index.ts'
import { CONTROLLER_SCENARIOS, MENU_SCENARIOS } from './helpers/pur-controller-expected.ts'
import { LABELS, envOf, replayMenu, runOp, snapshotOf } from './helpers/expected-harness.ts'

CONTROLLER_SCENARIOS.forEach((scenario) => {
  test(`controller scenario ${scenario.name} matches upstream`, () => {
    const controller = new PurController(
      envOf(),
      LABELS,
      JSON.parse(JSON.stringify(scenario.setup.elements)) as PurElement[],
      scenario.setup.view ?? { offsetX: 0, offsetY: 0, scale: 1 },
    )
    for (const id of scenario.setup.selected ?? []) controller.state.selectedIds.add(id)
    scenario.steps.forEach((step, stepIndex) => {
      const where = `${scenario.name} step ${stepIndex} (${step.op.op})`
      const { calls, handled } = runOp(controller, step.op)
      if (step.op.skipCompare === true) return
      const expected = step.snapshot
      const actual = snapshotOf(controller, calls)
      assert.deepEqual(actual.calls, expected.calls, `${where} calls`)
      assert.deepEqual(actual.elements, expected.elements, `${where} elements`)
      assert.deepEqual(actual.selected, [...expected.selected].sort(), `${where} selected`)
      assert.deepEqual(actual.view, expected.view, `${where} view`)
      assert.equal(actual.historyIndex, expected.historyIndex, `${where} historyIndex`)
      assert.equal(actual.historyLength, expected.historyLength, `${where} historyLength`)
      assert.deepEqual(actual.clipboard, expected.clipboard, `${where} clipboard`)
      assert.equal(actual.zoomUntil, expected.zoomUntil, `${where} zoomUntil`)
      if (expected.handled !== undefined) assert.equal(handled, expected.handled, `${where} handled`)
    })
  })
})

MENU_SCENARIOS.forEach((scenario) => {
  test(`menu scenario ${scenario.name} matches upstream`, () => {
    const expected = { menu: scenario.menu, calls: scenario.calls, selected: scenario.selected }
    assert.deepEqual(replayMenu(scenario), {
      menu: expected.menu,
      calls: expected.calls,
      selected: [...expected.selected].sort(),
    })
  })
})

/** A minimal text element for the history tests. */
function textAt(x: number): PurElement {
  return { id: 't', type: 'text', x, y: 0, w: 10, h: 10, content: '', bgColor: '', color: '', fontSize: 14, rotation: 0, opacity: 1 }
}

test('pushHistory skips a snapshot identical to the top', () => {
  const history = createHistory()
  assert.equal(pushHistory(history, [textAt(0)]), true)
  assert.equal(pushHistory(history, [textAt(0)]), false)
  assert.equal(history.stack.length, 1)
  assert.equal(pushHistory(history, [textAt(1)]), true)
  assert.equal(history.stack.length, 2)
})

test('undo and redo stop at the stack edges', () => {
  const history = createHistory()
  assert.equal(undoHistory(history), null)
  assert.equal(redoHistory(history), null)
  pushHistory(history, [textAt(0)])
  pushHistory(history, [textAt(1)])
  assert.equal(undoHistory(history)?.[0]?.x, 0)
  assert.equal(undoHistory(history), null)
  assert.equal(redoHistory(history)?.[0]?.x, 1)
  assert.equal(redoHistory(history), null)
})

test('controller undo/redo facade swaps the tree and clears the selection', () => {
  const controller = new PurController(envOf(), LABELS, [textAt(0)])
  assert.deepEqual(controller.undo(), [])
  assert.deepEqual(controller.redo(), [])
  pushHistory(controller.history, controller.state.elements)
  controller.state.elements = [textAt(1)]
  controller.state.selectedIds.add('t')
  pushHistory(controller.history, controller.state.elements)
  assert.deepEqual(controller.undo(), [{ type: 'save' }, { type: 'render' }])
  assert.deepEqual(controller.state.elements, [textAt(0)])
  assert.equal(controller.state.selectedIds.size, 0)
  assert.deepEqual(controller.redo(), [{ type: 'save' }, { type: 'render' }])
  assert.deepEqual(controller.state.elements, [textAt(1)])
  assert.equal(controller.state.selectedIds.size, 0)
})

test('insertImage uses the supplied source aspect instead of 300x200', () => {
  const controller = new PurController(envOf(), LABELS, [])
  controller.insertImage(10, 20, 'wide.png', undefined, undefined, { w: 360, h: 180 })
  controller.insertImage(20, 30, 'tall.png', undefined, undefined, { w: 120, h: 480 })
  assert.deepEqual(controller.state.elements.map((element) => [element.w, element.h]), [[360, 180], [120, 480]])
})
test('double-clicking an image frames it on the canvas instead of opening it', () => {
  const image: PurElement = { id: 'img', type: 'image', x: 100, y: 100, w: 200, h: 100, original: 'pur-asset:x.png', rotation: 0, opacity: 1 }
  const controller = new PurController(envOf(), LABELS, [image])
  const effects = controller.doubleClick({ clientX: 150, clientY: 150, rectLeft: 0, rectTop: 0, button: 0, ctrlKey: false, metaKey: false, shiftKey: false })
  assert.deepEqual(effects.map((effect) => effect.type), ['render', 'save'])
  assert.deepEqual([...controller.state.selectedIds], ['img'])
  assert.equal(controller.state.view.scale, 3.52)
  assert.equal(controller.state.view.offsetX, 400 - 200 * 3.52)
  assert.equal(controller.state.view.offsetY, 300 - 150 * 3.52)
})