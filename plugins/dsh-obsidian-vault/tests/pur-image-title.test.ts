/**
 * Image display names: the inspector rename command stores an optional title on
 * the image element, keeps it through a `.PurStudio` round trip, and clears it
 * when the title is emptied.
 * @module dsh-obsidian-vault/tests/pur-image-title
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PurController, parseStudioDocument, serializeStudioDocument } from '../src/pur-kernel/index.ts'
import type { PurElement } from '../src/pur-kernel/index.ts'
import { LABELS, envOf } from './helpers/expected-harness.ts'

const IMAGE: PurElement = {
  id: 'i1',
  type: 'image',
  x: 10,
  y: 20,
  w: 300,
  h: 200,
  original: 'pur-asset:a4aa27fa78da342e.png',
  rotation: 0,
  opacity: 1,
}

test('an image title is trimmed, persisted, and cleared by an empty title', () => {
  const controller = new PurController(envOf(), LABELS, [IMAGE], { offsetX: 0, offsetY: 0, scale: 1 })
  controller.updateElement('i1', { title: '  悬崖参考  ' })
  const image = controller.state.elements.find(element => element.id === 'i1')
  assert.equal(image?.type, 'image')
  assert.equal(image?.type === 'image' ? image.title : undefined, '悬崖参考')

  const document = { elements: controller.state.elements, viewState: controller.state.view }
  const parsed = parseStudioDocument(serializeStudioDocument(document))
  const restored = parsed.elements.find(element => element.id === 'i1')
  assert.equal(restored?.type === 'image' ? restored.title : undefined, '悬崖参考')

  controller.updateElement('i1', { title: '   ' })
  const cleared = controller.state.elements.find(element => element.id === 'i1')
  assert.equal(cleared?.type === 'image' ? cleared.title : undefined, undefined)
  assert.equal(cleared !== undefined && 'title' in cleared, false)
})
