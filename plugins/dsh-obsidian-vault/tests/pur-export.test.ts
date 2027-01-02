/**
 * Native PureRef export: scene mapping, embedded pictures, the writer's
 * container and checksum, and the vault write under `收件箱/`.
 * @module dsh-obsidian-vault/tests/pur-export
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { importNativePur } from '../src/vault/pur-import.ts'
import { buildPurefExport, exportPurefToVault } from '../src/vault/pur-export.ts'
import { readPurScene, sceneHeaderLength } from '../src/vault/pur-sqlite.ts'
import { storePurImage } from '../src/vault/pur-store.ts'
import type { PurElement, PurImageElement } from '../src/pur-kernel/index.ts'

/** A 100x60 solid PNG; small enough to embed in the test and large enough to carry real dimensions. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAGQAAAA8CAIAAAAfXYiZAAAAe0lEQVR4nO3QUQkAIBTAQOO8/nkMYwX9GsLBAoxbe0aXrfzgo2DBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwXroAOVDeNaqDXkfAAAAAElFTkSuQmCC',
  'base64',
)

/** An SVG small enough to inline; its size comes from the width/height attributes. */
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="#8040ff"/></svg>', 'utf8')

/** Base64 data URL for the PNG fixture. */
const PNG_DATA_URL = `data:image/png;base64,${PNG.toString('base64')}`

/**
 * Read rows from the SQLite database inside one `.pur` by reconstructing it
 * from the displaced container.
 * @param bytes - `.pur` file bytes.
 * @param sql - query to run.
 * @returns row objects.
 */
function queryPur(bytes: Buffer, sql: string): readonly Record<string, unknown>[] {
  const headerLength = sceneHeaderLength(bytes)
  const database = Buffer.concat([bytes.subarray(bytes.length - headerLength), bytes.subarray(headerLength, bytes.length - headerLength)])
  const folder = mkdtempSync(join(tmpdir(), 'pur-export-db-'))
  try {
    const file = join(folder, 'scene.sqlite')
    writeFileSync(file, database)
    const connection = new DatabaseSync(file, { readOnly: true })
    try {
      return connection.prepare(sql).all() as readonly Record<string, unknown>[]
    } finally {
      connection.close()
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/**
 * Walk one serialized stroke list and report how many strokes it carries and
 * whether every byte was consumed. The cstart/fill_rule trailer of each path
 * is required, so a short payload fails here.
 * @param value - `items_drawings.strokes` cell.
 * @returns counts and the consumed byte total.
 */
function walkStrokes(value: string): { readonly count: number; readonly consumed: number; readonly total: number } {
  const bytes = Buffer.from(value, 'latin1')
  let offset = 0
  const nextU32 = (): number => {
    const number = bytes.readUInt32BE(offset)
    offset += 4
    return number
  }
  assert.equal(nextU32(), 1024)
  assert.equal(bytes[offset], 0)
  offset += 1
  const nameLength = nextU32()
  assert.equal(bytes.subarray(offset, offset + nameLength - 1).toString('latin1'), 'QList<GraphicsDrawItem::Stroke>')
  offset += nameLength
  const count = nextU32()
  for (let index = 0; index < count; index += 1) {
    offset += 2
    offset += 10
    offset += 8
    const pathElements = nextU32()
    offset += pathElements * 20
    if (pathElements > 0) offset += 8
    offset += 16
    offset += 4
  }
  return { count, consumed: offset, total: bytes.length }
}

/** One element tree covering every canvas kind and grouping case. */
function sceneElements(): PurElement[] {
  return [
    { id: 'img', type: 'image', x: 100, y: 100, w: 200, h: 120, original: 'red.png', title: 'Red shot', rotation: 15, opacity: 0.8 },
    { id: 'img-missing', type: 'image', x: 0, y: 0, w: 10, h: 10, original: 'gone.png' },
    { id: 'img-svg', type: 'image', x: 0, y: 500, w: 120, h: 80, original: 'pic.svg' },
    { id: 'text', type: 'text', x: 400, y: 80, w: 240, h: 120, content: 'Hello\n第二行 & <tag>', title: 'Note title', bgColor: 'rgba(43,47,58,0.5)', color: '#ffcc00', fontSize: 16 },
    { id: 'link', type: 'note-link', x: 400, y: 240, w: 240, h: 100, content: '# My Note\nbody text', link: '笔记/My Note.md' },
    { id: 'code', type: 'code-node', x: 400, y: 380, w: 260, h: 140, content: '', title: 'Add', code: 'return inputs.a + inputs.b', inputs: [{ id: 'a', label: 'a' }], outputs: [{ id: 'sum', label: 'sum' }] },
    {
      id: 'group',
      type: 'group',
      x: 60,
      y: 320,
      w: 280,
      h: 160,
      content: 'Group One',
      locked: true,
      children: [
        { id: 'img-child', type: 'image', x: 20, y: 30, w: 120, h: 72, original: 'red.png', title: 'Green' },
        { id: 'text-child', type: 'text', x: 160, y: 30, w: 90, h: 70, content: 'inside', color: '#ffffff' },
      ],
    },
    { id: 'group-empty', type: 'group', x: 400, y: 560, w: 240, h: 90, content: 'Empty Group', children: [] },
    { id: 'line-curve', type: 'line', from: 'img', to: 'link', style: 'curve', content: 'connects', color: 'rgba(80,170,255,0.9)', width: 3 },
    { id: 'line-rect', type: 'line', from: 'group-empty', to: 'code', style: 'rect', width: 2 },
  ]
}

/** Resolver serving the PNG and SVG fixtures and skipping the missing card. */
async function resolveFixtureImage(element: PurImageElement): Promise<{ data: Buffer; source?: string } | undefined> {
  if (element.id === 'img-missing') return undefined
  if (element.id === 'img-svg') return { data: SVG, source: 'pic.svg' }
  return { data: PNG, source: element.original }
}

test('the writer emits a checksum-valid PureRef 2.1 container', async () => {
  const summary = await buildPurefExport(sceneElements(), { resolveImage: resolveFixtureImage })
  const bytes = summary.bytes
  assert.equal(sceneHeaderLength(bytes), 108)
  // Header: format, reserved, db length, application version, checksum, preview length.
  assert.equal(bytes.subarray(0, 10).toString('latin1'), Buffer.concat([Buffer.from([0, 0, 0, 6]), Buffer.from('2.1', 'utf16le').swap16()]).toString('latin1'))
  const stored = Buffer.from(bytes.subarray(40, 104)).swap16().toString('utf16le')
  const computed = createHash('md5').update(bytes.subarray(104)).digest('hex')
  assert.equal(stored, computed)
  assert.equal(stored.length, 32)
  const scene = readPurScene(bytes)
  assert.ok(scene !== undefined)
  assert.equal(scene.applicationVersion, '2.1.3')
  const pragma = (name: string): unknown => queryPur(bytes, `PRAGMA ${name}`)[0]?.[name]
  assert.equal(pragma('user_version'), 200101)
  assert.equal(pragma('application_id'), 940753918)
  assert.equal(pragma('page_size'), 4096)
  assert.equal(pragma('auto_vacuum'), 1)
})

test('the canvas mapping preserves cards, pictures, groups and connections', async () => {
  const summary = await buildPurefExport(sceneElements(), { resolveImage: resolveFixtureImage })
  assert.equal(summary.images, 3)
  assert.equal(summary.notes, 9)
  assert.equal(summary.groups, 1)
  assert.equal(summary.drawings, 2)
  assert.deepEqual(summary.skippedImages, ['gone.png'])
  const scene = readPurScene(summary.bytes)
  assert.ok(scene !== undefined)
  // The same PNG bytes feed two cards, so the images table holds one shared row.
  assert.equal(scene.images.length, 2)
  const pngRow = scene.images.find(image => image.format === 'PNG')
  const svgRow = scene.images.find(image => image.format === 'SVG')
  assert.equal(pngRow?.bytes.equals(PNG), true)
  assert.deepEqual([pngRow?.width, pngRow?.height], [100, 60])
  assert.equal(svgRow?.bytes.equals(SVG), true)
  assert.deepEqual([svgRow?.width, svgRow?.height], [60, 40])
  assert.equal(scene.items.length, 15)

  const red = scene.items.find(item => item.name === 'Red shot' && item.image !== undefined)
  assert.ok(red !== undefined && red.image !== undefined)
  assert.equal(red.transform[6], 200)
  assert.equal(red.transform[7], 160)
  assert.ok(Math.abs((red.transform[0] ?? 0) - 2 * Math.cos((15 * Math.PI) / 180)) < 1e-9)
  assert.ok(Math.abs((red.transform[1] ?? 0) - 2 * Math.sin((15 * Math.PI) / 180)) < 1e-9)
  assert.equal(red.opacity, 0.8)
  const redTitle = scene.items.find(item => item.name === 'Red shot' && item.note !== undefined)
  assert.ok(redTitle !== undefined)
  assert.match(redTitle.note?.text ?? '', /<b>Red shot<\/b>/)
  assert.equal(redTitle.note?.backgroundColor, '#00000000')

  const group = scene.items.find(item => item.group === true)
  assert.ok(group !== undefined)
  assert.equal(group.name, 'Group One')
  assert.equal(group.locked, true)
  assert.equal(group.transform[6], 60)
  assert.equal(group.transform[7], 320)
  const child = scene.items.find(item => item.parent === group.id && item.name === 'Green' && item.image !== undefined)
  assert.ok(child !== undefined)
  assert.equal(child.transform[6], 80)
  assert.equal(child.transform[7], 66)
  assert.ok(Math.abs((child.transform[0] ?? 0) - 1.2) < 1e-9)

  const note = scene.items.find(item => item.name === 'Note title')?.note
  assert.ok(note !== undefined)
  assert.match(note.text, /<b>Note title<\/b>/)
  assert.match(note.text, /Hello\n第二行 &amp; &lt;tag&gt;/)
  assert.match(note.text, /color:#ffcc00/)
  assert.deepEqual([note.width, note.height], [240, 120])
  assert.equal(note.textColor, '#ffcc00')
  // CSS rgba(43,47,58,0.5) times the renderer's default bgOpacity 0.92, alpha first.
  assert.equal(note.backgroundColor, '#2b2f3a76')

  const link = scene.items.find(item => item.name === 'My Note')?.note
  assert.ok(link !== undefined)
  assert.match(link.text, /<b>My Note<\/b>/)
  assert.match(link.text, /笔记\/My Note\.md/)
  assert.equal(link.backgroundColor, '#483699f2')

  const code = scene.items.find(item => item.name === 'Add')?.note
  assert.ok(code !== undefined)
  assert.match(code.text, /a → sum/)
  assert.match(code.text, /return inputs\.a \+ inputs\.b/)

  const labelNote = scene.items.find(item => item.name === 'Group One' && item.note !== undefined)
  assert.ok(labelNote !== undefined)
  assert.equal(labelNote.note?.backgroundColor, '#00000000')
  const emptyGroup = scene.items.find(item => item.name === 'Empty Group')
  assert.ok(emptyGroup?.note !== undefined)
  const lineLabel = scene.items.find(item => item.name === 'connects' && item.note !== undefined)
  assert.ok(lineLabel !== undefined)
  assert.deepEqual([lineLabel.note?.width, lineLabel.note?.height].map(value => typeof value === 'number' && value > 0), [true, true])

  // Drawings are real rows with two strokes each: the routed line and its arrowhead.
  const drawings = queryPur(summary.bytes, 'SELECT id, strokes FROM items_drawings ORDER BY id')
  assert.equal(drawings.length, 2)
  for (const row of drawings) {
    const walked = walkStrokes(String(row['strokes']))
    assert.equal(walked.count, 2)
    assert.equal(walked.consumed, walked.total)
  }
})

test('the exported document imports back with its notes, pictures and groups', async () => {
  const summary = await buildPurefExport(sceneElements(), { resolveImage: resolveFixtureImage })
  const stored: { name: string; bytes: Uint8Array }[] = []
  const result = await importNativePur(summary.bytes, async (name, data) => {
    stored.push({ name, bytes: data })
    return `pur-asset:${name}`
  })
  assert.equal(result.placed, true)
  assert.equal(result.elements.length, 10)
  assert.equal(stored.length, 3)
  const texts = result.elements.filter(element => element.type === 'text')
  assert.ok(texts.some(element => element.type === 'text' && element.text.includes('Note title') && element.text.includes('Hello')))
  assert.ok(texts.some(element => element.type === 'text' && element.text.includes('return inputs.a + inputs.b')))
  assert.ok(result.elements.some(element => element.type === 'group'))
})

test('exportPurefToVault resolves data URLs, assets, vault files and located names', async () => {
  const base = mkdtempSync(join(tmpdir(), 'pur-export-vault-'))
  try {
    const root = join(base, 'vault')
    const assets = join(base, 'assets')
    mkdirSync(join(root, '附件'), { recursive: true })
    mkdirSync(join(root, '深层'), { recursive: true })
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(root, '附件', 'local.png'), PNG)
    writeFileSync(join(root, '深层', 'located.png'), PNG)
    const assetId = await storePurImage(assets, 'asset.png', PNG_DATA_URL)
    assert.ok(assetId !== undefined)
    const elements: PurElement[] = [
      { id: 'inline', type: 'image', x: 0, y: 0, w: 100, h: 60, original: '', dataURL: PNG_DATA_URL },
      { id: 'vault', type: 'image', x: 120, y: 0, w: 100, h: 60, original: '附件/local.png' },
      { id: 'asset', type: 'image', x: 240, y: 0, w: 100, h: 60, original: `pur-asset:${assetId}` },
      { id: 'located', type: 'image', x: 0, y: 100, w: 100, h: 60, original: 'located.png' },
      { id: 'remote-blocked', type: 'image', x: 120, y: 100, w: 100, h: 60, original: 'http://127.0.0.1/private.png' },
      { id: 'missing', type: 'image', x: 240, y: 100, w: 100, h: 60, original: 'gone.png' },
      { id: 'text', type: 'text', x: 0, y: 200, w: 200, h: 80, content: 'board' },
    ]
    const first = await exportPurefToVault({
      root,
      assetsFolder: assets,
      canvasPath: 'Pur画布/Board.PurStudio',
      name: 'Board',
      elements,
      locate: fileName => (fileName === 'located.png' ? '深层/located.png' : undefined),
    })
    assert.ok(first !== undefined)
    assert.equal(first.path, '收件箱/Board.pur')
    assert.equal(first.images, 4)
    assert.equal(first.notes, 1)
    assert.deepEqual(first.skippedImages, ['private.png', 'gone.png'])
    const written = readFileSync(join(root, '收件箱', 'Board.pur'))
    const scene = readPurScene(written)
    assert.ok(scene !== undefined)
    assert.equal(scene.images.length, 1)
    assert.equal(scene.images[0]?.bytes.equals(PNG), true)

    const second = await exportPurefToVault({ root, assetsFolder: assets, canvasPath: 'Pur画布/Board.PurStudio', name: 'Board', elements })
    assert.equal(second?.path, '收件箱/Board_1.pur')
    const named = await exportPurefToVault({ root, assetsFolder: assets, canvasPath: 'Pur画布/Other Board.PurStudio', elements: [{ id: 'text', type: 'text', x: 0, y: 0, w: 100, h: 50, content: 'x' }] })
    assert.equal(named?.path, '收件箱/Other Board.pur')
    const sanitized = await exportPurefToVault({ root, assetsFolder: assets, canvasPath: 'x.PurStudio', name: 'a/b:c', elements: [{ id: 'text', type: 'text', x: 0, y: 0, w: 100, h: 50, content: 'x' }] })
    assert.equal(sanitized?.path, '收件箱/a_b_c.pur')
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('an empty or unsupported canvas writes no file', async () => {
  const base = mkdtempSync(join(tmpdir(), 'pur-export-empty-'))
  try {
    const root = join(base, 'vault')
    mkdirSync(root, { recursive: true })
    const result = await exportPurefToVault({ root, assetsFolder: join(base, 'assets'), canvasPath: 'Pur画布/Empty.PurStudio', elements: [] })
    assert.equal(result, undefined)
    const summary = await buildPurefExport([
      { id: 'missing', type: 'image', x: 0, y: 0, w: 100, h: 60, original: 'gone.png' },
      { id: 'empty-group', type: 'group', x: 0, y: 0, w: 100, h: 100, children: [] },
    ], { resolveImage: async () => undefined })
    assert.deepEqual([summary.images, summary.notes, summary.groups, summary.drawings], [0, 0, 0, 0])
    assert.deepEqual(summary.skippedImages, ['gone.png'])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
