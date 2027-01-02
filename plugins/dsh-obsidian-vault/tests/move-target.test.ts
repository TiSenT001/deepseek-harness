/**
 * The Move To prompt's path rules and its menu wiring: typed and pasted
 * targets (relative, backslash, absolute inside the vault, root spellings,
 * escapes), destination checks, and the leaf menu item that opens the prompt
 * instead of listing folders.
 * @module dsh-obsidian-vault/tests/move-target
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createT } from '../src/client/i18n.ts'
import { buildMenu } from '../src/client/ui/menu/registry.ts'
import type { MenuActions } from '../src/client/ui/menu/types.ts'
import { moveDestination, normalizeMoveTarget } from '../src/client/ui/move-target.ts'

const ROOT = 'G:\\个人知识库'

function target(folder: string): void {
  assert.deepEqual(normalizeMoveTarget(folder, ROOT), { kind: 'target', folder: '' })
}

test('empty, dot, and separator-only inputs mean the vault root', () => {
  for (const raw of ['', '   ', '.', ' ./ ', '/', '\\', '//', '///', '.\\']) {
    assert.deepEqual(normalizeMoveTarget(raw, ROOT), { kind: 'target', folder: '' }, JSON.stringify(raw))
  }
})

test('relative vault paths accept either separator and leading or trailing slashes', () => {
  for (const raw of ['附件/子目录', '/附件/子目录', '附件\\子目录', '\\附件\\子目录', '附件/子目录/', ' 附件/子目录 ']) {
    assert.deepEqual(normalizeMoveTarget(raw, ROOT), { kind: 'target', folder: '附件/子目录' }, JSON.stringify(raw))
  }
  assert.deepEqual(normalizeMoveTarget('附件//子目录', ROOT), { kind: 'target', folder: '附件/子目录' })
  assert.deepEqual(normalizeMoveTarget('./附件/./子目录', ROOT), { kind: 'target', folder: '附件/子目录' })
})

test('a relative path may use .. while it stays inside the vault', () => {
  assert.deepEqual(normalizeMoveTarget('附件/子目录/..', ROOT), { kind: 'target', folder: '附件' })
  assert.deepEqual(normalizeMoveTarget('附件/../笔记', ROOT), { kind: 'target', folder: '笔记' })
})

test('a relative path that climbs above the root is rejected', () => {
  for (const raw of ['..', '../x', '附件/../..', '附件/../../x']) {
    assert.deepEqual(normalizeMoveTarget(raw, ROOT), { kind: 'error', reason: 'outside-vault' }, JSON.stringify(raw))
  }
})

test('absolute paths inside the vault become vault-relative targets', () => {
  for (const raw of [
    'G:\\个人知识库\\附件',
    'G:/个人知识库/附件',
    'g:\\个人知识库\\附件\\子目录\\',
    'G:\\个人知识库\\附件\\..\\笔记',
    'G:\\个人知识库\\',
  ]) {
    const expected = raw === 'G:\\个人知识库\\' ? '' : raw.includes('子目录') ? '附件/子目录' : raw.includes('..') ? '笔记' : '附件'
    assert.deepEqual(normalizeMoveTarget(raw, ROOT), { kind: 'target', folder: expected }, JSON.stringify(raw))
  }
  assert.deepEqual(normalizeMoveTarget('G:\\个人知识库', ROOT), { kind: 'target', folder: '' })
  assert.deepEqual(normalizeMoveTarget('G:\\个人知识库\\', ROOT), { kind: 'target', folder: '' })
})

test('absolute paths outside the vault are rejected', () => {
  for (const raw of [
    'G:\\其他目录',
    'G:\\个人知识库2\\附件',
    'C:\\个人知识库\\附件',
    'G:\\个人知识库\\..\\其他',
    'G:\\个人知识库\\附件\\..\\..\\其他',
  ]) {
    assert.deepEqual(normalizeMoveTarget(raw, ROOT), { kind: 'error', reason: 'outside-vault' }, JSON.stringify(raw))
  }
})

test('absolute paths need a known vault root', () => {
  assert.deepEqual(normalizeMoveTarget('G:\\个人知识库\\附件'), { kind: 'error', reason: 'outside-vault' })
  assert.deepEqual(normalizeMoveTarget('G:\\个人知识库\\附件', ''), { kind: 'error', reason: 'outside-vault' })
  assert.deepEqual(normalizeMoveTarget('附件/子目录'), { kind: 'target', folder: '附件/子目录' })
})

test('UNC and POSIX vault roots are handled', () => {
  assert.deepEqual(normalizeMoveTarget('\\\\nas\\share\\vault\\附件', '\\\\nas\\share\\vault'), { kind: 'target', folder: '附件' })
  assert.deepEqual(normalizeMoveTarget('/home/me/vault/附件', '/home/me/vault'), { kind: 'target', folder: '附件' })
  assert.deepEqual(normalizeMoveTarget('/home/me/other', '/home/me/vault'), { kind: 'error', reason: 'outside-vault' })
  // A leading slash without a drive or UNC share is root-relative, not absolute.
  assert.deepEqual(normalizeMoveTarget('/个人知识库/附件', ROOT), { kind: 'target', folder: '个人知识库/附件' })
  assert.deepEqual(normalizeMoveTarget('G:\\个人知识库\\附件', '/home/me/vault'), { kind: 'error', reason: 'outside-vault' })
})

test('moving one entry reports its destination, no-op, or into-self error', () => {
  assert.deepEqual(moveDestination('笔记/a.md', '附件'), { kind: 'move', destination: '附件/a.md' })
  assert.deepEqual(moveDestination('笔记/a.md', ''), { kind: 'move', destination: 'a.md' })
  assert.deepEqual(moveDestination('笔记/a.md', '笔记'), { kind: 'noop', destination: '笔记/a.md' })
  assert.deepEqual(moveDestination('笔记', ''), { kind: 'noop', destination: '笔记' })
  assert.deepEqual(moveDestination('笔记', '笔记/子目录'), { kind: 'error', reason: 'into-self' })
  assert.deepEqual(moveDestination('笔记', '笔记2'), { kind: 'move', destination: '笔记2/笔记' })
})

/** Menu actions recording the prompt call; other entries are no-ops. */
function actions(log: string[]): MenuActions {
  const noop = (): void => undefined
  return {
    open: noop,
    openGraph: noop,
    createNote: noop,
    createFolder: noop,
    importMarkdown: noop,
    createTarget: noop,
    rename: noop,
    remove: noop,
    move: noop,
    promptMove: (paths, initial) => log.push(`promptMove:${paths.join('|')}:${initial ?? '<none>'}`),
    copy: noop,
    copyPaths: noop,
    newTab: noop,
    closeTab: noop,
    closeOthers: noop,
    closeAllTabs: noop,
    pinTab: noop,
    splitPane: noop,
    closePane: noop,
    reload: noop,
    collapseTree: noop,
    showGraph: noop,
    toggleExplorer: noop,
    toggleRail: noop,
    quickSwitch: noop,
    setRail: noop,
    filterTag: noop,
    toggleBookmark: noop,
    openHistory: noop,
    openMerge: noop,
    openSplit: noop,
    addToConversation: noop,
    addToOtherConversation: noop,
  }
}

function menuOf(scene: Parameters<typeof buildMenu>[0], log: string[], folders: readonly string[] = ['笔记', '空目录', '附件']) {
  const groups = buildMenu(scene, {
    t: createT('zh'),
    actions: actions(log),
    folders,
    bookmarks: [],
    tabs: 0,
    panes: 1,
  })
  return groups.flat()
}

test('tree-file and tree-dir offer Move To as one leaf that opens the prompt', () => {
  const fileLog: string[] = []
  const fileMenu = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, fileLog)
  const fileMove = fileMenu.find(item => item.id === 'move')
  assert.ok(fileMove !== undefined, `move missing: ${fileMenu.map(item => item.id).join(', ')}`)
  assert.equal(fileMove.label, '移动到…')
  assert.equal(fileMove.children, undefined)
  assert.equal(fileMove.disabled, undefined)
  fileMove.onSelect?.()
  assert.deepEqual(fileLog, ['promptMove:笔记/a.md:笔记'])

  const dirLog: string[] = []
  const dirMenu = menuOf({ kind: 'tree-dir', path: '笔记/子目录' }, dirLog)
  const dirMove = dirMenu.find(item => item.id === 'move')
  assert.ok(dirMove !== undefined)
  assert.equal(dirMove.children, undefined)
  dirMove.onSelect?.()
  assert.deepEqual(dirLog, ['promptMove:笔记/子目录:笔记'])
  // No folder-specific move targets remain anywhere in the menu.
  assert.equal(fileMenu.some(item => item.id.startsWith('move:')), false)
  assert.equal(dirMenu.some(item => item.id.startsWith('move:')), false)
})

test('a multi-selection prompts once with the shared parent or an empty initial value', () => {
  const sharedLog: string[] = []
  const shared = menuOf({ kind: 'tree-selection', paths: ['笔记/a.md', '笔记/b.md'] }, sharedLog)
  shared.find(item => item.id === 'move')?.onSelect?.()
  assert.deepEqual(sharedLog, ['promptMove:笔记/a.md|笔记/b.md:笔记'])

  const mixedLog: string[] = []
  const mixed = menuOf({ kind: 'tree-selection', paths: ['笔记/a.md', '附件/pic.png'] }, mixedLog)
  mixed.find(item => item.id === 'move')?.onSelect?.()
  assert.deepEqual(mixedLog, ['promptMove:笔记/a.md|附件/pic.png:'])
})

test('Move To is never disabled by the folder list', () => {
  const log: string[] = []
  const items = menuOf({ kind: 'tree-dir', path: '笔记' }, log, [])
  const move = items.find(item => item.id === 'move')
  assert.ok(move !== undefined)
  assert.equal(move.disabled, undefined)
  assert.equal(move.children, undefined)
})
