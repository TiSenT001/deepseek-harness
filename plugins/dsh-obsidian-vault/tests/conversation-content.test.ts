/**
 * Pure content and target logic for "add to conversation": quote formatting,
 * file-reference blocks, attachment names and MIME selection, canvas image
 * sources, target filtering/sorting/search, and the default new-conversation
 * Workspace.
 * @module dsh-obsidian-vault/tests/conversation-content
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createNoteTriggerSource } from '../src/client/composer/note-trigger.ts'
import { formatFileReference } from '../src/client/composer/note-reference.ts'
import {
  contentKindOfPath,
  formatByteSize,
  formatSelectionQuote,
  imageFileName,
  imageMimeFromName,
  isSupportedImageMime,
  normalizeImageMime,
  normalizeSelection,
  purImageName,
  purImageSource,
  referenceLabelForPath,
  titleForPath,
} from '../src/client/dsh/content.ts'
import {
  buildConversationLinkSnapshot,
  buildConversationTargets,
  currentConversationId,
  defaultNewConversationWorkspace,
  filterConversationTargets,
  workspaceNameOf,
} from '../src/client/dsh/targets.ts'
import type {
  SessionListStateLike,
  SessionSummaryLike,
  WorkspaceListStateLike,
  WorkspaceViewLike,
} from '../src/client/dsh/types.ts'

const ZH_LABELS = { heading: '知识库选段', path: '路径：', title: '标题：', section: '章节：' }

test('a selection quote carries heading, path, title, section, and body', () => {
  const quote = formatSelectionQuote({
    path: '工具链/总纲.md',
    title: '总纲',
    selection: '第一行\n第二行',
    heading: '章节 A',
    labels: ZH_LABELS,
  })
  assert.ok(quote !== undefined)
  assert.equal(
    quote.text,
    '## 知识库选段\n\n路径：`工具链/总纲.md`\n标题：总纲\n章节：章节 A\n\n第一行\n第二行',
  )
  assert.deepEqual(quote.summary, {
    label: '知识库选段',
    title: '工具链/总纲.md',
    detail: '总纲 · 章节 A',
    body: '第一行\n第二行',
  })
})

test('a selection quote omits the section and normalizes line endings and whitespace', () => {
  assert.equal(normalizeSelection('\r\n  a  \r\nb\r\n\r\n'), '  a\nb')
  assert.equal(normalizeSelection('   \n\n'), '')
  const quote = formatSelectionQuote({
    path: 'note.md',
    title: 'Note',
    selection: 'a  \r\nb\r\n',
    labels: ZH_LABELS,
  })
  assert.ok(quote !== undefined)
  assert.equal(quote.text, '## 知识库选段\n\n路径：`note.md`\n标题：Note\n\na\nb')
  assert.deepEqual(quote.summary, { label: '知识库选段', title: 'note.md', detail: 'Note', body: 'a\nb' })
  assert.equal(formatSelectionQuote({ path: 'a.md', title: 'a', selection: '  \n', labels: ZH_LABELS }), undefined)
})

test('a file reference block carries metadata and bounded text', () => {
  const block = formatFileReference({
    path: 'src/a.ts',
    vault: 'G:\\v',
    kind: 'code',
    mime: 'text/plain; charset=utf-8',
    size: 12,
    text: 'const x = 1\n',
  })
  assert.equal(
    block,
    '<obsidian-file path="src/a.ts" kind="code" mime="text/plain; charset=utf-8" size="12">\nconst x = 1\n</obsidian-file>',
  )
  const binary = formatFileReference({
    path: 'x.bin',
    vault: '/v',
    kind: 'binary',
    mime: 'application/octet-stream',
    size: 9,
  })
  assert.equal(binary, '<obsidian-file path="x.bin" kind="binary" mime="application/octet-stream" size="9" />')
  const empty = formatFileReference({ path: 'empty.ts', vault: '/v', text: '   \n' })
  assert.equal(empty, '<obsidian-file path="empty.ts" />')
})

test('a truncated file reference reports the full location', () => {
  const byLength = formatFileReference({
    path: 'x.txt',
    vault: '/v',
    size: 20,
    text: 'x'.repeat(50),
    maxChars: 10,
  })
  assert.ok(byLength.includes('x'.repeat(10)))
  assert.ok(byLength.includes('已截断'))
  assert.ok(byLength.includes('共 20 字节'))
  assert.ok(byLength.includes('/v\\x.txt'))
  const flagged = formatFileReference({ path: 'big.log', vault: 'G:\\v', text: 'short', truncated: true })
  assert.ok(flagged.includes('已截断'))
  assert.ok(flagged.includes('完整内容在 G:\\v\\big.log'))
})

test('file reference attributes escape XML-significant characters', () => {
  const block = formatFileReference({ path: 'a&b"<c>.bin', vault: '/v' })
  assert.equal(block, '<obsidian-file path="a&amp;b&quot;&lt;c&gt;.bin" />')
})

test('non-note references serialize through the note codec with file metadata', async () => {
  const source = createNoteTriggerSource({
    search: async () => [],
    file: async () => ({ kind: 'code', mime: 'text/plain; charset=utf-8', size: 11, text: 'const a = 1' }),
    vaultRoot: async () => 'G:\\vault',
  })
  const text = await source.codec.serialize('工具/代码.ts', new AbortController().signal)
  assert.equal(
    text,
    '<obsidian-file path="工具/代码.ts" kind="code" mime="text/plain; charset=utf-8" size="11">\nconst a = 1\n</obsidian-file>',
  )
  const note = createNoteTriggerSource({
    search: async () => [],
    file: async () => ({ kind: 'markdown', text: '# note' }),
    vaultRoot: async () => 'G:\\vault',
  })
  const noteText = await note.codec.serialize('笔记.markdown', new AbortController().signal)
  assert.ok(noteText.startsWith('<obsidian-note path="笔记.markdown" title="笔记" vault="G:\\vault">'))
})

test('the note source opens reference chips through its injected opener', () => {
  const opened: string[] = []
  const source = createNoteTriggerSource({
    search: async () => [],
    file: async () => ({}),
    vaultRoot: async () => '',
    openReference: (ref) => {
      opened.push(ref)
      return ref.endsWith('.md')
    },
  })
  assert.equal(source.openReference?.({ sessionId: 's' }, { ref: 'a.md', appearance: 'file' }), true)
  assert.equal(source.openReference?.({ sessionId: 's' }, { ref: 'a.bin' }), false)
  assert.deepEqual(opened, ['a.md', 'a.bin'])
  const inert = createNoteTriggerSource({ search: async () => [], file: async () => ({}), vaultRoot: async () => '' })
  assert.equal(inert.openReference?.({ sessionId: 's' }, { ref: 'a.md' }), false)
})

test('vault paths classify into note, image, and other file content', () => {
  assert.equal(contentKindOfPath('笔记/总纲.md'), 'note')
  assert.equal(contentKindOfPath('附件/图.PNG'), 'image')
  assert.equal(contentKindOfPath('脚本/run.ts'), 'file')
  assert.equal(contentKindOfPath('文档/方案.pdf'), 'file')
  assert.equal(contentKindOfPath('Pur画布/画布.canvas'), 'file')
  // A folder path has no extension; the binary fallback keeps it a path reference.
  assert.equal(contentKindOfPath('笔记'), 'file')
  assert.equal(contentKindOfPath('笔记/子目录'), 'file')
  assert.equal(titleForPath('笔记/总纲.md'), '总纲')
  assert.equal(titleForPath('附件/图.png'), '图.png')
  assert.equal(titleForPath('笔记/子目录'), '子目录')
  assert.equal(referenceLabelForPath('笔记/总纲.md'), '总纲')
  assert.equal(referenceLabelForPath('脚本/run.ts'), 'run.ts')
  assert.equal(referenceLabelForPath('笔记/子目录'), '子目录')
})

test('image names sanitize Windows-forbidden characters and settle extensions', () => {
  assert.equal(imageFileName('我的 图', 'image/png'), '我的 图.png')
  assert.equal(imageFileName('pic.jpg', 'image/png'), 'pic.png')
  assert.equal(imageFileName('photo.JPEG', 'image/jpeg'), 'photo.JPEG')
  assert.equal(imageFileName('a.svg', 'image/png'), 'a.png')
  assert.equal(imageFileName('bad:name?.png', 'image/png'), 'bad_name.png')
  assert.equal(imageFileName('', 'image/webp'), 'image.webp')
  assert.equal(imageFileName('a/b/photo.webp', 'image/webp'), 'photo.webp')
  assert.equal(imageFileName('one.two.png', 'image/png'), 'one.two.png')
})

test('image MIME resolution trusts real image headers, then known extensions', () => {
  assert.equal(imageMimeFromName('PIC.JPG'), 'image/jpeg')
  assert.equal(imageMimeFromName('a.svg'), 'image/svg+xml')
  assert.equal(imageMimeFromName('noext'), undefined)
  assert.equal(imageMimeFromName('a.jpg?raw=1'), 'image/jpeg')
  assert.equal(isSupportedImageMime('image/png'), true)
  assert.equal(isSupportedImageMime('image/svg+xml'), false)
  assert.equal(normalizeImageMime('image/png; charset=binary', 'x'), 'image/png')
  assert.equal(normalizeImageMime(null, 'a.JPG'), 'image/jpeg')
  assert.equal(normalizeImageMime('application/octet-stream', 'a.webp'), 'image/webp')
  assert.equal(normalizeImageMime('image/svg+xml', 'a.svg'), 'image/svg+xml')
  assert.equal(normalizeImageMime('text/plain', 'a.bin'), 'text/plain')
  assert.equal(normalizeImageMime(null, 'a.bin'), undefined)
})

test('canvas image sources prefer data URLs, then remote URLs, then assets', () => {
  const assetUrl = (path: string): string => `/asset/${path}`
  const purAssetUrl = (original: string): string => `/pur/${original.replace('pur-asset:', '')}`
  assert.deepEqual(
    purImageSource({ title: 'T', original: '附件/pic.png', dataURL: 'data:image/png;base64,AAA' }, assetUrl, purAssetUrl),
    { kind: 'data', url: 'data:image/png;base64,AAA', name: 'T' },
  )
  assert.deepEqual(
    purImageSource({ original: 'pur-asset:abc' }, assetUrl, purAssetUrl),
    { kind: 'asset', url: '/pur/abc', name: 'image-abc' },
  )
  assert.deepEqual(
    purImageSource({ original: 'https://example.com/pic.png' }, assetUrl, purAssetUrl),
    { kind: 'remote', url: 'https://example.com/pic.png', name: 'pic.png' },
  )
  assert.deepEqual(
    purImageSource({ title: '封面', original: '附件/图.png' }, assetUrl, purAssetUrl),
    { kind: 'asset', url: '/asset/附件/图.png', name: '封面' },
  )
  assert.equal(purImageSource({ original: '' }, assetUrl, purAssetUrl), undefined)
  assert.equal(purImageName({ title: '标题', original: '附件/x.png' }), '标题')
  assert.equal(purImageName({ original: '附件/x.png' }), 'x.png')
  assert.equal(purImageName({ original: '' }), 'image')
  assert.equal(formatByteSize(5 * 1024 * 1024), '5.0 MB')
  assert.equal(formatByteSize(2048), '2.0 KB')
  assert.equal(formatByteSize(512), '512 B')
})

/** Build one Session list snapshot from rows. */
function listOf(rows: readonly SessionSummaryLike[]): SessionListStateLike {
  return {
    ids: rows.map(row => row.id),
    byId: Object.fromEntries(rows.map(row => [row.id, row])),
  }
}

const WORKSPACES: WorkspaceListStateLike = {
  items: [
    { workspaceId: 'w1', title: 'Project One', path: 'G:\\proj', sessionIds: ['current', 'recent', 'archived'] },
    { workspaceId: 'w2', title: ' ', path: 'G:\\other\\Project Two', sessionIds: ['older'] },
  ],
  archivedSessionIds: ['archived'],
}

const ROWS: readonly SessionSummaryLike[] = [
  { id: 'archived', displayTitle: 'Archived', updatedAt: 200, retainedBy: {} },
  { id: 'subagent', displayTitle: 'Child', origin: 'subagent', parentId: 'current', updatedAt: 300 },
  { id: 'side', displayTitle: 'Side', origin: 'side', updatedAt: 300 },
  { id: 'blank', displayTitle: 'New', blank: true, updatedAt: 300 },
  { id: 'current', displayTitle: 'Current conversation', updatedAt: 100, retainedBy: { mainView: 1 }, cwd: 'G:\\proj' },
  { id: 'recent', displayTitle: 'Recent', updatedAt: 90 },
  { id: 'older', displayTitle: 'Older', updatedAt: 80 },
  { id: 'ungrouped', displayTitle: 'Loose', updatedAt: 70, cwd: 'G:\\loose\\Loose Project' },
]

test('the current conversation is the regular Session retained by the main view', () => {
  const list = listOf(ROWS)
  assert.equal(currentConversationId(list), 'current')
  const child = listOf([
    { id: 'parent', displayTitle: 'Parent', updatedAt: 1 },
    { id: 'child', displayTitle: 'Child', origin: 'subagent', parentId: 'parent', retainedBy: { mainView: 1 } },
  ])
  assert.equal(currentConversationId(child), 'parent')
  const orphan = listOf([
    { id: 'side', displayTitle: 'Side', origin: 'side', parentId: 'missing', retainedBy: { mainView: 1 } },
  ])
  assert.equal(currentConversationId(orphan), undefined)
  assert.equal(currentConversationId(listOf([{ id: 'a', displayTitle: 'A', updatedAt: 1 }])), undefined)
  assert.equal(currentConversationId(undefined), undefined)
})

test('targets exclude archived, subagent, side, and blank Sessions and pin the current one first', () => {
  const targets = buildConversationTargets(listOf(ROWS), WORKSPACES)
  assert.deepEqual(targets, [
    { sessionId: 'current', title: 'Current conversation', workspaceId: 'w1', workspaceName: 'Project One', updatedAt: 100, current: true },
    { sessionId: 'recent', title: 'Recent', workspaceId: 'w1', workspaceName: 'Project One', updatedAt: 90, current: false },
    { sessionId: 'older', title: 'Older', workspaceId: 'w2', workspaceName: 'Project Two', updatedAt: 80, current: false },
    { sessionId: 'ungrouped', title: 'Loose', workspaceName: 'Loose Project', updatedAt: 70, current: false },
  ])
  // A current regular Session the Host list has not caught up with stays selectable.
  const unlisted = buildConversationTargets({
    ids: ['other'],
    byId: {
      other: { id: 'other', displayTitle: 'Other', updatedAt: 5 },
      current: { id: 'current', displayTitle: 'Current', updatedAt: 1, retainedBy: { mainView: 1 } },
    },
  }, undefined)
  assert.deepEqual(unlisted.map(target => [target.sessionId, target.current]), [['current', true], ['other', false]])
  // A blank current conversation is not a chooser target.
  const blankCurrent = buildConversationTargets(listOf([
    { id: 'new', displayTitle: 'New', blank: true, retainedBy: { mainView: 1 }, updatedAt: 9 },
    { id: 'old', displayTitle: 'Old', updatedAt: 1 },
  ]), undefined)
  assert.deepEqual(blankCurrent.map(target => target.sessionId), ['old'])
  assert.deepEqual(buildConversationTargets(undefined, WORKSPACES), [])
})

test('workspace names fall back from title to folder basename to id', () => {
  assert.equal(workspaceNameOf({ workspaceId: 'w', title: ' Title ', path: 'G:\\x' }), 'Title')
  assert.equal(workspaceNameOf({ workspaceId: 'w', path: 'G:\\projects\\MyProj\\' }), 'MyProj')
  assert.equal(workspaceNameOf({ workspaceId: 'w' }), 'w')
})

test('target search matches title, workspace, and id, ignoring case, width, and diacritics', () => {
  const targets = buildConversationTargets(listOf(ROWS), WORKSPACES)
  assert.deepEqual(filterConversationTargets(targets, 'project two').map(target => target.sessionId), ['older'])
  assert.deepEqual(filterConversationTargets(targets, 'ＲＥＣＥＮＴ').map(target => target.sessionId), ['recent'])
  assert.deepEqual(filterConversationTargets(targets, 'ungrouped').map(target => target.sessionId), ['ungrouped'])
  assert.deepEqual(filterConversationTargets(targets, 'current project').map(target => target.sessionId), ['current'])
  assert.deepEqual(filterConversationTargets(targets, 'zzz'), [])
  assert.equal(filterConversationTargets(targets, '   '), targets)
  const accented = [{ sessionId: 'cafe', title: 'Café notes', updatedAt: 1, current: false }]
  assert.equal(filterConversationTargets(accented, 'cafe notes').length, 1)
})

test('the default new-conversation Workspace follows the current Session, then recency', () => {
  const list = listOf(ROWS)
  assert.deepEqual(defaultNewConversationWorkspace(list, WORKSPACES, 'older'), { id: 'w2', name: 'Project Two' })
  assert.deepEqual(defaultNewConversationWorkspace(list, WORKSPACES, 'ungrouped'), { id: 'w1', name: 'Project One' })
  assert.deepEqual(defaultNewConversationWorkspace(list, WORKSPACES, undefined), { id: 'w1', name: 'Project One' })
  const timed: WorkspaceListStateLike = {
    items: [
      { workspaceId: 'a', updatedAt: '2026-01-01T00:00:00Z', sessionIds: [] },
      { workspaceId: 'b', createdAt: '2026-02-01T00:00:00Z', sessionIds: [] },
    ],
  }
  assert.deepEqual(defaultNewConversationWorkspace(undefined, timed, undefined), { id: 'b', name: 'b' })
  assert.equal(defaultNewConversationWorkspace(list, { items: [] }, 'current'), undefined)
  assert.equal(defaultNewConversationWorkspace(list, undefined, 'current'), undefined)
})

test('the chooser snapshot bundles availability, current id, targets, and new workspace', () => {
  assert.deepEqual(buildConversationLinkSnapshot(false, listOf(ROWS), WORKSPACES), { available: false, targets: [] })
  const snapshot = buildConversationLinkSnapshot(true, listOf(ROWS), WORKSPACES)
  assert.equal(snapshot.available, true)
  assert.equal(snapshot.currentId, 'current')
  assert.equal(snapshot.targets.length, 4)
  assert.deepEqual(snapshot.newWorkspace, { id: 'w1', name: 'Project One' })
  const noCurrent = buildConversationLinkSnapshot(true, listOf([{ id: 'x', displayTitle: 'X', updatedAt: 2 }]), undefined)
  assert.equal(noCurrent.currentId, undefined)
  assert.equal(noCurrent.newWorkspace, undefined)
})
