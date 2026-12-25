import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TreeNodeDto } from '../src/protocol.ts'
import {
  createCanvasLinkResolver, resolveCanvasTabsLinks, resolvePanesCanvasLinks,
} from '../src/client/ui/pur-canvas-link.ts'
import type { PanesState } from '../src/client/ui/panes.ts'

const file = (path: string): TreeNodeDto => ({
  name: path.slice(path.lastIndexOf('/') + 1), path, kind: 'file',
})
const dir = (path: string, children: readonly TreeNodeDto[]): TreeNodeDto => ({
  name: path.slice(path.lastIndexOf('/') + 1), path, kind: 'dir', children,
})

const nestedTree: readonly TreeNodeDto[] = [
  dir('Pur画布', [
    dir('Pur画布/附件图库', [
      file('Pur画布/附件图库/附件图管理.PurStudio'),
    ]),
  ]),
]

test('a canonical canvas link resolves to the canvas file in a subfolder', () => {
  const resolve = createCanvasLinkResolver(nestedTree)
  assert.equal(
    resolve('Pur画布/附件图管理.PurStudio'),
    'Pur画布/附件图库/附件图管理.PurStudio',
  )
})

test('the canonical folder, root, then nested lookup order match image resolution', () => {
  const canonical: readonly TreeNodeDto[] = [
    dir('Pur画布', [
      dir('Pur画布/嵌套', [file('Pur画布/嵌套/画布.PurStudio')]),
      file('Pur画布/画布.PurStudio'),
    ]),
    file('画布.PurStudio'),
  ]
  assert.equal(createCanvasLinkResolver(canonical)('Pur画布/画布.PurStudio'), 'Pur画布/画布.PurStudio')

  const root: readonly TreeNodeDto[] = [
    dir('Pur画布', [dir('Pur画布/嵌套', [file('Pur画布/嵌套/画布.PurStudio')])]),
    file('画布.PurStudio'),
  ]
  assert.equal(createCanvasLinkResolver(root)('Pur画布/画布.PurStudio'), '画布.PurStudio')

  const firstNested: readonly TreeNodeDto[] = [
    dir('A', [file('A/画布.PurStudio')]),
    dir('Pur画布', [dir('Pur画布/嵌套', [file('Pur画布/嵌套/画布.PurStudio')])]),
  ]
  assert.equal(
    createCanvasLinkResolver(firstNested)('Pur画布/画布.PurStudio'),
    'A/画布.PurStudio',
  )
})

test('non-canvas paths, resolved paths, and unknown canvases stay unchanged', () => {
  const resolve = createCanvasLinkResolver([
    ...nestedTree,
    file('Pur画布/附件图库/已定位.PurStudio'),
    file('Pur画布/note.md'),
  ])
  assert.equal(resolve('Pur画布/附件图库/已定位.PurStudio'), 'Pur画布/附件图库/已定位.PurStudio')
  assert.equal(resolve('Pur画布/缺失.PurStudio'), 'Pur画布/缺失.PurStudio')
  assert.equal(resolve('Pur画布/note.md'), 'Pur画布/note.md')
  assert.equal(resolve('其他/附件图管理.PurStudio'), '其他/附件图管理.PurStudio')
  assert.equal(resolve('Pur画布/画布.canvas'), 'Pur画布/画布.canvas')
})

test('tab and history paths resolve, duplicate tabs collapse, and clean tabs keep identity', () => {
  const resolve = createCanvasLinkResolver(nestedTree)
  const stale = 'Pur画布/附件图管理.PurStudio'
  const actual = 'Pur画布/附件图库/附件图管理.PurStudio'
  const tabs = {
    items: [
      { path: '笔记.md', preview: false, history: { items: ['笔记.md'], index: 0 } },
      { path: stale, preview: false, history: { items: ['笔记.md', stale, actual], index: 1 } },
      { path: actual, preview: false, history: { items: [actual], index: 0 } },
      { path: '', preview: false, history: { items: [], index: -1 } },
    ],
    active: 1,
  }
  const resolved = resolveCanvasTabsLinks(tabs, resolve)
  assert.deepEqual(resolved.items.map(item => item.path), ['笔记.md', actual, ''])
  assert.deepEqual(resolved.items[1]?.history, { items: ['笔记.md', actual], index: 1 })
  assert.equal(resolved.active, 1)

  const clean = { items: [tabs.items[0]!], active: 0 }
  assert.equal(resolveCanvasTabsLinks(clean, resolve), clean)
  const empty = { items: [], active: 0 }
  assert.equal(resolveCanvasTabsLinks(empty, resolve), empty)
})

test('saved panes resolve every tab and keep the state identity when nothing changes', () => {
  const resolve = createCanvasLinkResolver(nestedTree)
  const panes: PanesState = {
    panes: [
      {
        id: 0,
        size: 1,
        tabs: {
          items: [{ path: 'Pur画布/附件图管理.PurStudio', preview: true, history: { items: ['Pur画布/附件图管理.PurStudio'], index: 0 } }],
          active: 0,
        },
      },
    ],
    active: 0,
    direction: 'row',
    nextId: 1,
  }
  const resolved = resolvePanesCanvasLinks(panes, resolve)
  assert.equal(resolved.panes[0]?.tabs.items[0]?.path, 'Pur画布/附件图库/附件图管理.PurStudio')

  const alreadyResolved = resolvePanesCanvasLinks(resolved, resolve)
  assert.equal(alreadyResolved, resolved)
})
