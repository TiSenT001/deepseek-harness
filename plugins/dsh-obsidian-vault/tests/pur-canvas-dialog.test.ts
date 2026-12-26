/**
 * Canvas chooser helpers: search over the vault's canvases, folder display and
 * PureRef/canvas name cleanup.
 * @module dsh-obsidian-vault/tests/pur-canvas-dialog
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterCanvases, canvasFolderOf, type CanvasOption } from '../src/client/ui/canvas-link.ts'
import { suggestedCanvasName } from '../src/client/ui/canvas-import.ts'
import { cleanCanvasName } from '../src/client/ui/newCanvas.ts'

const CANVASES: readonly CanvasOption[] = [
  { path: '作品补充.purstudio', name: '作品补充' },
  { path: 'Pur画布/独立游戏参考图.PurStudio', name: '独立游戏参考图' },
  { path: 'Pur画布/附件图库/人物设定.PurStudio', name: '人物设定' },
]

test('canvas search matches names and folders, ignoring case', () => {
  assert.deepEqual(filterCanvases(CANVASES, ''), CANVASES)
  assert.deepEqual(filterCanvases(CANVASES, '独立').map(canvas => canvas.name), ['独立游戏参考图'])
  assert.deepEqual(filterCanvases(CANVASES, '附件图库').map(canvas => canvas.name), ['人物设定'])
  assert.deepEqual(filterCanvases(CANVASES, 'PURSTUDIO').map(canvas => canvas.name), CANVASES.map(canvas => canvas.name))
  assert.deepEqual(filterCanvases(CANVASES, '不存在'), [])
})

test('a canvas folder is the path without its file name', () => {
  assert.equal(canvasFolderOf('作品补充.purstudio'), '')
  assert.equal(canvasFolderOf('Pur画布/独立游戏参考图.PurStudio'), 'Pur画布')
  assert.equal(canvasFolderOf('Pur画布/附件图库/人物设定.PurStudio'), 'Pur画布/附件图库')
})

test('PureRef file names suggest a canvas stem without the archive suffix', () => {
  assert.equal(suggestedCanvasName('作品补充.pur'), '作品补充')
  assert.equal(suggestedCanvasName('独立游戏.PURZ'), '独立游戏')
  assert.equal(suggestedCanvasName('plain'), 'plain')
  assert.equal(suggestedCanvasName('  spaced.pur  '), 'spaced')
  assert.equal(suggestedCanvasName('.pur'), '')
})

test('canvas names are sanitized and keep a usable fallback', () => {
  assert.equal(cleanCanvasName(' 作品补充 '), '作品补充')
  assert.equal(cleanCanvasName('作品补充.PurStudio'), '作品补充')
  assert.equal(cleanCanvasName('a/b:c?d'), 'a-b-c-d')
  assert.equal(cleanCanvasName('   '), '新画布')
  assert.equal(cleanCanvasName('.PurStudio'), '新画布')
  assert.equal(cleanCanvasName('x'.repeat(120)).length, 80)
})
