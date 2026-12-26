/**
 * Legacy PureRef documents (QDataStream 1.10) carry their own item records and a
 * picture directory; the importer restores their real placement and notes instead
 * of falling back to a grid.
 * @module dsh-obsidian-vault/tests/pur-import-legacy
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importNativePur } from '../src/vault/pur-import.ts'
import { buildLegacyPur } from './helpers/pur-legacy-fixture.ts'

test('a legacy document restores picture centers, note boxes, text and z order', async () => {
  const file = buildLegacyPur({
    images: [
      { itemId: 1, x: 1000, y: 500, scale: 2, width: 400, height: 200, z: 5 },
      { itemId: 2, x: 3000, y: 500, width: 600, height: 300, z: 1 },
      { itemId: 3, x: 0, y: 0, width: 100, height: 100, z: 3, missing: true },
    ],
    notes: [
      { itemId: 4, name: '标注', text: '标注', x: 100, y: 100, scale: 3, z: 2 },
    ],
  })
  const stored: string[] = []
  const result = await importNativePur(file, async (name) => {
    stored.push(name)
    return `pur-asset:${name}`
  })

  assert.equal(result.placed, true)
  assert.equal(result.skipped, 1)
  assert.deepEqual(stored.sort(), ['legacy-1.png', 'legacy-2.png'])
  assert.equal(result.elements.length, 3)

  const [first, second, third] = result.elements
  assert.equal(first?.type, 'image')
  assert.deepEqual(
    first === undefined || first.type !== 'image' ? undefined : [first.x, first.y, first.w, first.h, first.ref],
    [2700, 350, 600, 300, 'pur-asset:legacy-2.png'],
  )
  assert.equal(second?.type, 'text')
  assert.deepEqual(
    second === undefined || second.type !== 'text' ? undefined : [second.x, second.y, second.text, second.fontSize],
    [100, 100, '标注', 66],
  )
  assert.equal(second?.type === 'text' ? second.w : undefined, 152)
  assert.equal(second?.type === 'text' ? second.h : undefined, 106)
  assert.equal(third?.type, 'image')
  assert.deepEqual(
    third === undefined || third.type !== 'image' ? undefined : [third.x, third.y, third.w, third.h],
    [600, 300, 800, 400],
  )
})

test('a rotated legacy picture keeps its rotation and centred placement', async () => {
  const file = buildLegacyPur({
    images: [{ itemId: 1, x: 2000, y: 2000, scale: 2, rotation: 90, width: 100, height: 50 }],
  })
  const result = await importNativePur(file, async name => `pur-asset:${name}`)
  const image = result.elements[0]
  assert.equal(image?.type, 'image')
  assert.ok(image?.type === 'image' && Math.abs((image.rotation ?? 0) - 90) < 0.01)
  assert.deepEqual(
    image?.type === 'image' ? [image.x, image.y, image.w, image.h] : undefined,
    [1900, 1950, 200, 100],
  )
})

test('the picture directory pairs pictures by item id when file order differs', async () => {
  const file = buildLegacyPur({
    images: [
      { itemId: 2, x: 1000, y: 0, width: 600, height: 300 },
      { itemId: 1, x: -1000, y: 0, width: 400, height: 200 },
    ],
  })
  const result = await importNativePur(file, async name => `pur-asset:${name}`)
  assert.equal(result.placed, true)
  assert.equal(result.skipped, 0)
  assert.deepEqual(result.elements.map(element => element.type === 'image' ? element.ref : ''), [
    'pur-asset:legacy-1.png',
    'pur-asset:legacy-2.png',
  ])
})

test('a note parent composes its transform into the notes that follow it', async () => {
  const file = buildLegacyPur({
    images: [],
    notes: [
      {
        itemId: 1,
        name: '母',
        text: '母',
        x: 1000,
        y: 1000,
        scale: 2,
        rotation: 90,
        z: 1,
        children: [
          {
            itemId: 2,
            name: '子',
            text: '子',
            x: 100,
            y: 0,
            z: 2,
            children: [{ itemId: 3, name: '孙', text: '孙', x: 50, y: 0, z: 3 }],
          },
        ],
      },
    ],
  })
  const result = await importNativePur(file, async name => `pur-asset:${name}`)
  assert.equal(result.placed, true)
  assert.equal(result.elements.length, 3)
  const [parent, child, ...rest] = result.elements
  assert.ok(parent?.type === 'text' && child?.type === 'text')
  // The parent sits at its own transform; both children are in its local frame,
  // scaled and rotated by it.
  assert.deepEqual([parent.x, parent.y, parent.fontSize, Math.round(parent.rotation ?? 0)], [1000, 1000, 44, 90])
  // The child is at local (100, 0), and its own child at local (50, 0) inherits
  // the same composed frame.
  assert.deepEqual([child.x, child.y, child.fontSize, Math.round(child.rotation ?? 0)], [1000, 1200, 44, 90])
  const second = rest[0]
  assert.ok(second?.type === 'text')
  assert.deepEqual([second.x, second.y, second.fontSize], [1000, 1300, 44])
})

test('a note parented to a picture follows the picture transform', async () => {
  const file = buildLegacyPur({
    images: [
      {
        itemId: 1,
        x: 1000,
        y: 500,
        scale: 2,
        width: 100,
        height: 100,
        z: 1,
        children: [{ itemId: 2, name: '注', text: '注', x: 50, y: 0, z: 2 }],
      },
    ],
  })
  const result = await importNativePur(file, async name => `pur-asset:${name}`)
  const image = result.elements.find(element => element.type === 'image')
  assert.ok(image?.type === 'image')
  assert.deepEqual([image.x, image.y, image.w, image.h], [900, 400, 200, 200])
  const note = result.elements.find(element => element.type === 'text')
  assert.ok(note?.type === 'text')
  assert.deepEqual([note.x, note.y, note.fontSize], [1100, 500, 44])
})

test('a large legacy board is scaled down by one factor, including note fonts', async () => {
  const file = buildLegacyPur({
    images: [
      { itemId: 1, x: 50000, y: 10000, scale: 10, width: 1000, height: 500, z: 1 },
      { itemId: 2, x: 60000, y: 10000, scale: 10, width: 1000, height: 500, z: 2 },
    ],
    notes: [
      { itemId: 3, name: '标', text: '标', x: 45000, y: 7500, scale: 10, z: 3 },
    ],
  })
  const result = await importNativePur(file, async name => `pur-asset:${name}`)
  assert.equal(result.placed, true)
  assert.equal(result.elements.length, 3)
  const images = result.elements.filter(element => element.type === 'image')
  const note = result.elements.find(element => element.type === 'text')
  assert.ok(images.length === 2)
  assert.ok(note?.type === 'text')
  assert.deepEqual(images.map(image => [Math.round(image.x), Math.round(image.y), Math.round(image.w), Math.round(image.h)]), [
    [0, 0, 4000, 2000],
    [4000, 0, 4000, 2000],
  ])
  assert.equal(note?.type === 'text' ? note.fontSize : undefined, 88)
  assert.ok((note?.x ?? -1) >= 0 && (note?.y ?? -1) >= 0)
  const maxX = Math.max(...result.elements.map(element => element.x + element.w))
  assert.ok(maxX <= 8100, `normalized board ended at ${maxX}`)
})
