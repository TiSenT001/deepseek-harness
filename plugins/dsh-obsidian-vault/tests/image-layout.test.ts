/**
 * Imported image cards keep their source aspect ratio, and a multi-image
 * import packs them into rows without resizing any card.
 * @module dsh-obsidian-vault/tests/image-layout
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gridBounds, imageCardSize, layoutImages } from '../src/client/pur/image-layout.ts'

test('a wide picture is capped by width and keeps its aspect', () => {
  const card = imageCardSize({ w: 800, h: 400 })
  assert.deepEqual(card, { w: 360, h: 180 })
  assert.equal(card.w / card.h, 2)
})

test('a tall picture is capped by height without stretching', () => {
  const card = imageCardSize({ w: 200, h: 800 })
  assert.deepEqual(card, { w: 120, h: 480 })
  assert.equal(card.w / card.h, 0.25)
})

test('an unknown picture falls back to a 4:3 card', () => {
  assert.deepEqual(imageCardSize({ w: 0, h: 0 }), { w: 300, h: 200 })
})

test('multiple cards wrap into rows and keep every source size', () => {
  const sizes = [
    { w: 360, h: 180 },
    { w: 240, h: 360 },
    { w: 300, h: 200 },
  ]
  const cells = layoutImages(sizes, { gap: 20, maxRowWidth: 640 })
  assert.deepEqual(cells[0], { x: 0, y: 0, w: 360, h: 180 })
  assert.deepEqual(cells[1], { x: 380, y: 0, w: 240, h: 360 })
  // The third card would reach 720, so it starts a new row below the tallest.
  assert.deepEqual(cells[2], { x: 0, y: 380, w: 300, h: 200 })
  assert.deepEqual(gridBounds(cells), { w: 620, h: 580 })
})

test('an empty import has empty bounds', () => {
  assert.deepEqual(gridBounds([]), { w: 0, h: 0 })
})
