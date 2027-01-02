/**
 * Palette wiring for the three note views: the new document command sits next
 * to the legacy source (`view.edit`) and reading commands without changing
 * their labels or behaviour.
 * @module dsh-obsidian-vault/tests/editor-document-mode
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCommands } from '../src/client/ui/commands.ts'
import { createT } from '../src/client/i18n.ts'
import type { MenuActions } from '../src/client/ui/menu/types.ts'

/** Menu actions with the calls these tests observe. */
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
    promptMove: noop,
    copy: noop,
    copyPaths: noop,
    newTab: noop,
    closeTab: noop,
    closeOthers: noop,
    closeAllTabs: noop,
    pinTab: noop,
    splitPane: noop,
    closePane: noop,
    reload: () => log.push('reload'),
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

/** Command context with recording view callbacks. */
function context(log: string[], options: { editable?: boolean; openDocument?: boolean } = {}) {
  const noop = (): void => undefined
  return {
    t: createT('zh'),
    actions: actions(log),
    openSearch: noop,
    ...(options.openDocument === false ? {} : { openDocument: () => log.push('openDocument') }),
    openEdit: () => log.push('openEdit'),
    openReading: () => log.push('openReading'),
    openSettings: noop,
    openVaults: noop,
    openPurStudio: noop,
    closeCurrentTab: noop,
    openBookmarks: noop,
    notePath: undefined,
    bookmarked: false,
    toggleBookmark: noop,
    editable: options.editable ?? true,
    extra: [],
  }
}

test('view.document joins the palette without disturbing the legacy edit/reading ids', () => {
  const log: string[] = []
  const commands = buildCommands(context(log))
  const ids = commands.map(entry => entry.id)
  assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(',')}`)
  assert.ok(ids.includes('view.document') && ids.includes('view.edit') && ids.includes('view.reading'))
  assert.equal(commands.find(entry => entry.id === 'view.document')?.label, '文档')
  assert.equal(commands.find(entry => entry.id === 'view.document')?.hint, 'Ctrl+E')
  assert.equal(commands.find(entry => entry.id === 'view.edit')?.label, '编辑')
  assert.equal(commands.find(entry => entry.id === 'view.reading')?.label, '阅读')
  // The old command-mode filter for 编辑 must still find exactly the source command.
  assert.deepEqual(commands.filter(entry => entry.label.includes('编辑')).map(entry => entry.id), ['view.edit'])
  assert.deepEqual(commands.filter(entry => entry.label.includes('文档')).map(entry => entry.id), ['view.document'])

  commands.find(entry => entry.id === 'view.document')?.run()
  commands.find(entry => entry.id === 'view.edit')?.run()
  commands.find(entry => entry.id === 'view.reading')?.run()
  assert.deepEqual(log, ['openDocument', 'openEdit', 'openReading'])
})

test('view.document falls back to the source editor without an openDocument callback', () => {
  const log: string[] = []
  const commands = buildCommands(context(log, { openDocument: false }))
  commands.find(entry => entry.id === 'view.document')?.run()
  assert.deepEqual(log, ['openEdit'])
})

test('view commands stay hidden while the active tab is not editable', () => {
  const ids = buildCommands(context([], { editable: false })).map(entry => entry.id)
  assert.deepEqual(ids.filter(id => id.startsWith('view.')), [])
})
