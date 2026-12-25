/**
 * System-clipboard image sources: selected images, including group children,
 * resolve to fetchable URLs without relying on the canvas controller.
 * @module dsh-obsidian-vault/tests/pur-clipboard
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { purClipboardImageSources, purClipboardImageUrl } from '../src/client/ui/kit/pur-clipboard.ts'
import type { PurElement } from '../src/pur-kernel/index.ts'

test('copied images are collected in document order, including group children', () => {
  const elements: PurElement[] = [
    {
      id: 'g',
      type: 'group',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      content: '组',
      children: [{ id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: 'pur-asset:a.png' }],
    },
    { id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, content: '文字' },
    { id: 'i2', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '', dataURL: 'data:image/png;base64,AAAA' },
  ]
  assert.deepEqual(purClipboardImageSources(elements), [
    { original: 'pur-asset:a.png' },
    { dataURL: 'data:image/png;base64,AAAA' },
  ])
})

test('image sources resolve to same-origin asset URLs or inline data URLs', () => {
  const asset = purClipboardImageUrl({ original: 'pur-asset:a.png' })
  assert.ok(asset !== undefined)
  assert.match(asset, /\/pur\/asset\?id=a\.png$/)
  assert.equal(purClipboardImageUrl({ original: 'data:image/png;base64,AAAA' }), 'data:image/png;base64,AAAA')
  assert.equal(purClipboardImageUrl({ original: '', dataURL: 'data:image/png;base64,BBBB' }), 'data:image/png;base64,BBBB')
  assert.equal(purClipboardImageUrl({}), undefined)
})
