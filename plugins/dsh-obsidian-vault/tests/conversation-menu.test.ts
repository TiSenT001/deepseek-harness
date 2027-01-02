/**
 * Context-menu integration for "add to conversation": which entries the
 * explorer and reading scenes offer under each host fact, the content request
 * they dispatch, and the Pur canvas image menu plus its adapter dispatch.
 * @module dsh-obsidian-vault/tests/conversation-menu
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createT } from '../src/client/i18n.ts'
import { purBundles } from '../src/client/pur/labels.ts'
import { buildMenu, type MenuScene } from '../src/client/ui/menu/registry.ts'
import type { ConversationMenuFacts, MenuActions, MenuGroup } from '../src/client/ui/menu/types.ts'
import {
  PurController,
  runMenuAction,
  type PurElement,
  type PurImageElement,
  type PurMenuContext,
  type PurMenuEntry,
} from '../src/pur-kernel/index.ts'
import { envOf, hostOf, LABELS } from './helpers/pur-adapter-fixtures.ts'

/** Menu actions recording conversation requests; other entries are no-ops. */
function actionsOf(log: string[]): MenuActions {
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
    addToConversation: request => log.push(`add:${JSON.stringify(request)}`),
    addToOtherConversation: request => log.push(`other:${JSON.stringify(request)}`),
  }
}

function menuOf(
  scene: MenuScene,
  options: { readonly conversation?: ConversationMenuFacts; readonly folders?: readonly string[]; readonly log?: string[] },
): { readonly groups: readonly MenuGroup[]; readonly items: readonly { id: string; label: string; disabled?: boolean; icon?: string }[]; readonly log: string[] } {
  const log = options.log ?? []
  const actions = actionsOf(log)
  const groups = buildMenu(scene, {
    t: createT('zh'),
    actions: options.conversation === undefined ? actions : { ...actions, conversation: options.conversation },
    folders: options.folders ?? ['笔记', '空目录'],
    bookmarks: [],
    tabs: 0,
    panes: 1,
  })
  return {
    groups,
    items: groups.flat().map(item => ({
      id: item.id,
      label: item.label,
      ...(item.disabled === undefined ? {} : { disabled: item.disabled }),
      ...(item.icon === undefined ? {} : { icon: item.icon }),
    })),
    log,
  }
}

function itemOf(items: readonly { id: string; label: string }[], id: string): { id: string; label: string } {
  const item = items.find(candidate => candidate.id === id)
  assert.ok(item !== undefined, `menu entry ${id} missing: ${items.map(entry => entry.id).join(', ')}`)
  return item
}

test('tree-file offers the conversation entries only when DSH facts are present', () => {
  const absent = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, {})
  assert.equal(absent.items.some(item => item.id.startsWith('add-to-conversation')), false)

  const direct = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, {
    conversation: { direct: true, hasCurrent: true },
  })
  assert.equal(itemOf(direct.items, 'add-to-conversation').label, '添加到对话')
  assert.equal(itemOf(direct.items, 'add-to-other-conversation').label, '添加到其他对话…')
  assert.equal(direct.items[0]?.id, 'open')
  assert.equal(direct.items[1]?.id, 'open-new-tab')
  assert.equal(direct.items[direct.items.length - 1]?.id, 'delete')
  assert.equal(direct.items.find(item => item.id === 'add-to-conversation')?.icon, 'note')

  const chooser = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, {
    conversation: { direct: false, hasCurrent: true },
  })
  assert.equal(itemOf(chooser.items, 'add-to-conversation').label, '添加到对话…')
  assert.equal(itemOf(chooser.items, 'add-to-other-conversation').label, '添加到其他对话…')

  const noCurrent = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, {
    conversation: { direct: false, hasCurrent: false },
  })
  assert.equal(itemOf(noCurrent.items, 'add-to-conversation').label, '添加到对话…')
  assert.equal(noCurrent.items.some(item => item.id === 'add-to-other-conversation'), false)
})

test('tree-file conversation entries dispatch the file path request', () => {
  const log: string[] = []
  const { groups } = menuOf({ kind: 'tree-file', path: '笔记/a.md' }, {
    conversation: { direct: true, hasCurrent: true },
    log,
  })
  const flat = groups.flat()
  flat.find(item => item.id === 'add-to-conversation')?.onSelect?.()
  flat.find(item => item.id === 'add-to-other-conversation')?.onSelect?.()
  assert.deepEqual(log, [
    'add:{"kind":"paths","paths":["笔记/a.md"]}',
    'other:{"kind":"paths","paths":["笔记/a.md"]}',
  ])
})

test('tree-selection keeps folders, deduplicates paths, and always offers the conversation entries', () => {
  const mixed = menuOf({ kind: 'tree-selection', paths: ['笔记/a.md', '笔记', '脚本/run.ts', '笔记/a.md'] }, {
    conversation: { direct: false, hasCurrent: false },
    folders: ['笔记', '空目录'],
  })
  const log: string[] = []
  const withLog = menuOf({ kind: 'tree-selection', paths: ['笔记/a.md', '笔记', '脚本/run.ts'] }, {
    conversation: { direct: false, hasCurrent: false },
    folders: ['笔记', '空目录'],
    log,
  })
  assert.equal(itemOf(mixed.items, 'add-to-conversation').label, '添加到对话…')
  withLog.groups.flat().find(item => item.id === 'add-to-conversation')?.onSelect?.()
  assert.deepEqual(log, ['add:{"kind":"paths","paths":["笔记/a.md","笔记","脚本/run.ts"]}'])

  const foldersOnlyLog: string[] = []
  const foldersOnly = menuOf({ kind: 'tree-selection', paths: ['笔记', '空目录'] }, {
    conversation: { direct: true, hasCurrent: true },
    folders: ['笔记', '空目录'],
    log: foldersOnlyLog,
  })
  assert.equal(itemOf(foldersOnly.items, 'add-to-conversation').label, '添加到对话')
  foldersOnly.groups.flat().find(item => item.id === 'add-to-conversation')?.onSelect?.()
  assert.deepEqual(foldersOnlyLog, ['add:{"kind":"paths","paths":["笔记","空目录"]}'])
  assert.equal(itemOf(foldersOnly.items, 'open-tabs').label, '在新标签页中全部打开')
})

test('editor selections quote the selected text and carry the note title and section', () => {
  const log: string[] = []
  const { groups, items } = menuOf({
    kind: 'editor',
    path: '笔记/a.md',
    selection: '第一行\n第二行',
    title: '总纲',
    heading: '章节 A',
  }, { conversation: { direct: true, hasCurrent: true }, log })
  assert.equal(itemOf(items, 'add-to-conversation').label, '将选段添加到对话')
  assert.equal(itemOf(items, 'add-to-other-conversation').label, '添加到其他对话…')
  groups.flat().find(item => item.id === 'add-to-conversation')?.onSelect?.()
  groups.flat().find(item => item.id === 'add-to-other-conversation')?.onSelect?.()
  assert.deepEqual(log, [
    'add:{"kind":"selection","path":"笔记/a.md","selection":"第一行\\n第二行","title":"总纲","heading":"章节 A"}',
    'other:{"kind":"selection","path":"笔记/a.md","selection":"第一行\\n第二行","title":"总纲","heading":"章节 A"}',
  ])
})

test('editor selections use chooser wording in the main panel and fall back to the note when empty', () => {
  const chooser = menuOf({ kind: 'editor', path: '笔记/a.md', selection: 'text' }, {
    conversation: { direct: false, hasCurrent: false },
  })
  assert.equal(itemOf(chooser.items, 'add-to-conversation').label, '将选段添加到对话…')

  const emptyLog: string[] = []
  const empty = menuOf({ kind: 'editor', path: '笔记/a.md', selection: '   ' }, {
    conversation: { direct: true, hasCurrent: true },
    log: emptyLog,
  })
  assert.equal(itemOf(empty.items, 'add-to-conversation').label, '添加到对话')
  empty.groups.flat().find(item => item.id === 'add-to-conversation')?.onSelect?.()
  assert.deepEqual(emptyLog, ['add:{"kind":"paths","paths":["笔记/a.md"]}'])

  const absent = menuOf({ kind: 'editor', path: '笔记/a.md', selection: 'text' }, {})
  assert.equal(absent.items.some(item => item.id.startsWith('add-to-conversation')), false)
})

test('tree-dir offers the conversation entries with the folder path request', () => {
  const log: string[] = []
  const { groups, items } = menuOf({ kind: 'tree-dir', path: '笔记' }, {
    conversation: { direct: true, hasCurrent: true },
    folders: ['笔记', '空目录'],
    log,
  })
  assert.equal(itemOf(items, 'add-to-conversation').label, '添加到对话')
  assert.equal(itemOf(items, 'add-to-other-conversation').label, '添加到其他对话…')
  assert.equal(itemOf(items, 'copy-path').label, '复制路径')
  assert.equal(items[items.length - 1]?.id, 'delete')
  groups.flat().find(item => item.id === 'add-to-conversation')?.onSelect?.()
  groups.flat().find(item => item.id === 'add-to-other-conversation')?.onSelect?.()
  assert.deepEqual(log, [
    'add:{"kind":"paths","paths":["笔记"]}',
    'other:{"kind":"paths","paths":["笔记"]}',
  ])

  const chooser = menuOf({ kind: 'tree-dir', path: '笔记' }, {
    conversation: { direct: false, hasCurrent: false },
  })
  assert.equal(itemOf(chooser.items, 'add-to-conversation').label, '添加到对话…')
  assert.equal(chooser.items.some(item => item.id === 'add-to-other-conversation'), false)

  const absent = menuOf({ kind: 'tree-dir', path: '笔记' }, {})
  assert.equal(absent.items.some(item => item.id.startsWith('add-to-conversation')), false)
})

test('unrelated scenes never gain conversation entries', () => {
  const facts = { direct: true, hasCurrent: true }
  assert.equal(menuOf({ kind: 'tree-empty', folder: '' }, { conversation: facts }).items.some(item => item.id.startsWith('add-to-conversation')), false)
  assert.equal(menuOf({ kind: 'tab', index: 0, path: '笔记/a.md', preview: false }, { conversation: facts }).items.some(item => item.id.startsWith('add-to-conversation')), false)
  assert.equal(menuOf({ kind: 'tabbar-empty' }, { conversation: facts }).items.some(item => item.id.startsWith('add-to-conversation')), false)
})

const IMAGE: PurImageElement = { id: 'img1', type: 'image', x: 0, y: 0, w: 100, h: 100, original: '附件/pic.png', title: '图' }
const IMAGE_TWO: PurImageElement = { id: 'img2', type: 'image', x: 0, y: 150, w: 100, h: 100, original: '附件/pic2.png', title: '图2' }
const TEXT: PurElement = { id: 'txt1', type: 'text', x: 200, y: 0, w: 100, h: 50, content: 'hello' }
const BASE_MENU: PurMenuContext = {
  activeFileIsMarkdown: false,
  isPopout: false,
  isPinned: false,
  supportsPopout: false,
  supportsPinTop: false,
  supportsReveal: false,
}

function purController(elements: readonly PurElement[]): PurController {
  return new PurController(envOf(), LABELS, [...elements], { offsetX: 0, offsetY: 0, scale: 1 })
}

function menuIds(entries: readonly PurMenuEntry[]): readonly string[] {
  return entries.flatMap(entry => [entry.id, ...(entry.children === undefined ? [] : menuIds(entry.children))])
}

function entryOf(entries: readonly PurMenuEntry[], id: string): PurMenuEntry {
  const entry = entries.find(candidate => candidate.id === id)
  assert.ok(entry !== undefined, `pur menu entry ${id} missing: ${entries.map(candidate => candidate.id).join(', ')}`)
  return entry
}

test('the Pur image menu offers direct and other-conversation entries only for images', () => {
  const controller = purController([IMAGE, TEXT])
  const imageMenu = controller.contextMenu(20, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: true,
    directConversation: true,
  }).model.entries
  const direct = entryOf(imageMenu, 'add-to-conversation')
  assert.equal(direct.labelKey, 'addToConversation')
  assert.equal(direct.separatorAfter, undefined)
  const other = entryOf(imageMenu, 'add-to-other-conversation')
  assert.equal(other.labelKey, 'addToOtherConversation')
  assert.equal(other.separatorAfter, true)

  const chooser = purController([IMAGE]).contextMenu(20, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: true,
    directConversation: false,
  }).model.entries
  assert.equal(entryOf(chooser, 'add-to-conversation').labelKey, 'addToConversationChoose')

  const noCurrent = purController([IMAGE]).contextMenu(20, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: false,
    directConversation: false,
  }).model.entries
  assert.equal(entryOf(noCurrent, 'add-to-conversation').labelKey, 'addToConversationChoose')
  assert.equal(menuIds(noCurrent).includes('add-to-other-conversation'), false)

  const disabled = purController([IMAGE]).contextMenu(20, 20, BASE_MENU).model.entries
  assert.equal(menuIds(disabled).some(id => id.startsWith('add-to-conversation') || id === 'add-to-other-conversation'), false)

  const textMenu = purController([IMAGE, TEXT]).contextMenu(220, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: true,
    directConversation: true,
  }).model.entries
  assert.equal(menuIds(textMenu).some(id => id.startsWith('add-to-conversation') || id === 'add-to-other-conversation'), false)
})

test('Pur conversation label keys resolve through the shared dictionaries', () => {
  const controller = purController([IMAGE])
  const entries = controller.contextMenu(20, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: true,
    directConversation: false,
  }).model.entries
  const zh = purBundles(createT('zh'))
  const en = purBundles(createT('en'))
  assert.equal(zh.menuTitle(entryOf(entries, 'add-to-conversation')), '添加到对话…')
  assert.equal(en.menuTitle(entryOf(entries, 'add-to-conversation')), 'Add to conversation…')
  assert.equal(zh.menuTitle(entryOf(entries, 'add-to-conversation')), createT('zh')('pur.addToConversationChoose'))
  assert.equal(zh.menuTitle(entryOf(entries, 'add-to-other-conversation')), '添加到其他对话…')
  assert.equal(en.menuTitle(entryOf(entries, 'add-to-other-conversation')), 'Add to another conversation…')
  const direct = purController([IMAGE]).contextMenu(20, 20, {
    ...BASE_MENU,
    supportsConversation: true,
    hasCurrentConversation: true,
    directConversation: true,
  }).model.entries
  assert.equal(zh.menuTitle(entryOf(direct, 'add-to-conversation')), '添加到对话')
  assert.equal(en.menuTitle(entryOf(direct, 'add-to-conversation')), 'Add to conversation')
})

test('the Pur adapter forwards every selected image element and the menu mode to the host', () => {
  const controller = purController([IMAGE, IMAGE_TWO, TEXT])
  controller.state.selectedIds = new Set(['img1', 'img2', 'txt1'])
  const { host, calls } = hostOf()
  assert.deepEqual(runMenuAction(controller, host, { id: 'add-to-conversation', world: { x: 0, y: 0 } }), [])
  assert.deepEqual(runMenuAction(controller, host, { id: 'add-to-other-conversation', world: { x: 0, y: 0 } }), [])
  assert.deepEqual(calls, [
    'addImagesToConversation:primary:img1,img2',
    'addImagesToConversation:other:img1,img2',
  ])
})

test('the Pur adapter ignores unselected images and a group containing them', () => {
  const group: PurElement = {
    id: 'grp',
    type: 'group',
    x: 300,
    y: 0,
    w: 200,
    h: 200,
    content: '组',
    children: [IMAGE],
  }
  const controller = purController([group, IMAGE_TWO])
  controller.state.selectedIds = new Set(['grp', 'img2'])
  const { host, calls } = hostOf()
  runMenuAction(controller, host, { id: 'add-to-conversation', world: { x: 0, y: 0 } })
  assert.deepEqual(calls, ['addImagesToConversation:primary:img2'])
})

test('the Pur adapter forwards an empty image list when the selection lost its images', () => {
  const controller = purController([TEXT])
  const { host, calls } = hostOf()
  runMenuAction(controller, host, { id: 'add-to-conversation', world: { x: 0, y: 0 } })
  assert.deepEqual(calls, ['addImagesToConversation:primary:'])
})
