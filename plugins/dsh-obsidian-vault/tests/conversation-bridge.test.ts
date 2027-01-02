/**
 * Conversation bridge behaviour with injected DSH services: target resolution,
 * quote/reference/attachment insertion order, retain/open/focus/release
 * choreography, image reading and fallbacks, rollback on refusal, and note
 * jumps across mounted vault workspaces.
 * @module dsh-obsidian-vault/tests/conversation-bridge
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ConversationLinkError,
  createConversationBridge,
  type ConversationBridge,
  type ConversationImageDeps,
} from '../src/client/dsh/bridge.ts'
import type {
  ConversationInputLike,
  ConversationLinkErrorCode,
  ConversationServiceLike,
  DraftAttachmentLike,
  QuoteSummaryLike,
  ReferenceInsertLike,
  SessionBindingLike,
  SessionListStateLike,
  SessionSnapshotLike,
  SessionSummaryLike,
  SessionsServiceLike,
  UiWorkspaceLike,
  WorkspaceListStateLike,
  WorkspacesServiceLike,
} from '../src/client/dsh/types.ts'
import { createT } from '../src/client/i18n.ts'

interface SessionFixture {
  readonly id: string
  readonly title?: string
  readonly origin?: string
  readonly blank?: boolean
  readonly parentId?: string
  readonly updatedAt?: number
  readonly retainedBy?: Readonly<Record<string, number | undefined>>
  readonly cwd?: string
}

interface WorkspaceFixture {
  readonly workspaceId: string
  readonly title?: string
  readonly path?: string
  readonly sessionIds?: readonly string[]
  readonly createdAt?: string
  readonly updatedAt?: string
}

interface FixtureOptions {
  readonly sessionRows?: readonly SessionFixture[]
  readonly workspaceRows?: readonly WorkspaceFixture[]
  readonly archived?: readonly string[]
  readonly bindingStates?: Readonly<Record<string, SessionSnapshotLike>>
  readonly inputOverrides?: Partial<ConversationInputLike>
  readonly image?: Partial<ConversationImageDeps>
  readonly withoutConversation?: boolean
  readonly withoutSessions?: boolean
  readonly withoutUiWorkspace?: boolean
  readonly withoutWorkspaces?: boolean
  readonly withoutLayout?: boolean
  readonly withoutDraftMethods?: boolean
  readonly createDraftsImpl?: (sessionId: string, files: readonly File[], uploadImages: boolean) => readonly DraftAttachmentLike[]
  readonly openSessionError?: string
  readonly connectWorkspaceError?: string
  readonly selectPanelError?: string
  readonly readyError?: string
  readonly retainError?: string
  readonly connectWorkspaceId?: string
  readonly phase?: string
}

interface InputSpy {
  readonly input: ConversationInputLike
  readonly refs: ReferenceInsertLike[]
  readonly quotes: { readonly text: string; readonly summary?: QuoteSummaryLike }[]
  readonly attachments: string[]
}

interface Fixture {
  readonly bridge: ConversationBridge
  readonly calls: string[]
  readonly inputFor: (sessionId: string) => InputSpy
  readonly opened: string[]
  readonly connected: string[]
  readonly panels: (string | null)[]
  readonly retained: { readonly sessionId: string; readonly source: string; released: boolean }[]
  readonly createdDrafts: { readonly sessionId: string; readonly files: readonly File[]; readonly uploadImages: boolean }[]
  readonly releasedDraftBatches: string[][]
  readonly fetchCalls: string[]
  readonly convertCalls: { readonly size: number; readonly name: string }[]
  readonly setSessions: (rows: readonly SessionFixture[]) => void
  readonly emitSessions: () => void
  readonly emitWorkspaces: () => void
}

function sessionsOf(rows: readonly SessionFixture[]): SessionListStateLike {
  const byId: Record<string, SessionSummaryLike> = {}
  for (const row of rows) {
    byId[row.id] = {
      id: row.id,
      displayTitle: row.title ?? row.id,
      ...(row.origin === undefined ? {} : { origin: row.origin }),
      ...(row.blank === undefined ? {} : { blank: row.blank }),
      ...(row.parentId === undefined ? {} : { parentId: row.parentId }),
      ...(row.updatedAt === undefined ? {} : { updatedAt: row.updatedAt }),
      retainedBy: row.retainedBy ?? {},
      ...(row.cwd === undefined ? {} : { cwd: row.cwd }),
    }
  }
  return { ids: rows.map(row => row.id), byId }
}

function createInput(
  log: (entry: string) => void,
  overrides: Partial<ConversationInputLike>,
  phase: string,
): InputSpy {
  const refs: ReferenceInsertLike[] = []
  const quotes: { readonly text: string; readonly summary?: QuoteSummaryLike }[] = []
  const attachments: string[] = []
  const input: ConversationInputLike = {
    insertQuote: (text, summary) => {
      log('insertQuote')
      quotes.push({ text, ...(summary === undefined ? {} : { summary }) })
      return true
    },
    addReferences: (entries) => {
      log(`addReferences:${entries.map(entry => entry.ref).join('|')}`)
      refs.splice(0, refs.length, ...entries)
      return true
    },
    canInsertReferences: () => true,
    addAttachments: (ids) => {
      log(`addAttachments:${ids.join('|')}`)
      attachments.push(...ids)
      return true
    },
    removeAttachment: (id) => {
      log(`removeAttachment:${id}`)
      const index = attachments.indexOf(id)
      if (index === -1) return false
      attachments.splice(index, 1)
      return true
    },
    focus: () => log('focus'),
    notify: (level, text) => log(`notify:${level}:${text}`),
    state: { getSnapshot: () => ({ phase }), subscribe: () => () => undefined },
    ...overrides,
  }
  return { input, refs, quotes, attachments }
}

function createFixture(options: FixtureOptions = {}): Fixture {
  const calls: string[] = []
  const opened: string[] = []
  const connected: string[] = []
  const panels: (string | null)[] = []
  const retained: { readonly sessionId: string; readonly source: string; released: boolean }[] = []
  const createdDrafts: { readonly sessionId: string; readonly files: readonly File[]; readonly uploadImages: boolean }[] = []
  const releasedDraftBatches: string[][] = []
  const fetchCalls: string[] = []
  const convertCalls: { readonly size: number; readonly name: string }[] = []
  const inputs = new Map<string, InputSpy>()
  const inputFor = (sessionId: string): InputSpy => {
    let spy = inputs.get(sessionId)
    if (spy === undefined) {
      spy = createInput(entry => { calls.push(entry) }, options.inputOverrides ?? {}, options.phase ?? 'plain')
      inputs.set(sessionId, spy)
    }
    return spy
  }

  const sessionRows = options.sessionRows ?? [{ id: 's1', title: 'Current', retainedBy: { mainView: 1 }, updatedAt: 100 }]
  let sessionsState = sessionsOf(sessionRows)
  const sessionListeners = new Set<() => void>()
  const workspaceListeners = new Set<() => void>()
  const sessions: SessionsServiceLike = {
    list: {
      getSnapshot: () => sessionsState,
      subscribe: (listener) => {
        sessionListeners.add(listener)
        return () => { sessionListeners.delete(listener) }
      },
    },
    retain: (target, opts) => {
      calls.push(`retain:${target}:${opts.source}`)
      if (options.retainError !== undefined) throw new Error(options.retainError)
      const record = { sessionId: target, source: opts.source, released: false }
      retained.push(record)
      const binding: SessionBindingLike = {
        sessionId: target,
        ctx: { sessionId: target },
        session: { getSnapshot: () => options.bindingStates?.[target] ?? {} },
      }
      return {
        sessionId: target,
        ready: options.readyError === undefined ? Promise.resolve(binding) : Promise.reject(new Error(options.readyError)),
        release: () => {
          calls.push(`release:${target}`)
          record.released = true
        },
      }
    },
  }

  const conversation: ConversationServiceLike = {
    input: { for: actx => inputFor((actx as { readonly sessionId: string }).sessionId).input },
    ...(options.withoutDraftMethods === true
      ? {}
      : {
        createDrafts: (sessionId, files, uploadImages) => {
          createdDrafts.push({ sessionId, files, uploadImages })
          if (options.createDraftsImpl !== undefined) return options.createDraftsImpl(sessionId, files, uploadImages)
          return files.map((_file, index) => ({ id: `draft-${sessionId}-${createdDrafts.length}-${index}` }))
        },
        releaseDraftAttachments: (batch: readonly DraftAttachmentLike[]) => {
          calls.push(`releaseDrafts:${batch.map(draft => draft.id).join('|')}`)
          releasedDraftBatches.push(batch.map(draft => draft.id))
        },
      }),
  }

  const uiWorkspace: UiWorkspaceLike = {
    openSession: (sessionId) => {
      calls.push(`open:${sessionId}`)
      if (options.openSessionError !== undefined) throw new Error(options.openSessionError)
      opened.push(sessionId)
    },
    connectWorkspace: async (workspaceId) => {
      calls.push(`connect:${workspaceId}`)
      if (options.connectWorkspaceError !== undefined) throw new Error(options.connectWorkspaceError)
      connected.push(workspaceId)
      return options.connectWorkspaceId ?? 'fresh-session'
    },
  }

  const layout = {
    selectPanel: (panelId: string | null) => {
      calls.push(`panel:${panelId}`)
      if (options.selectPanelError !== undefined) throw new Error(options.selectPanelError)
      panels.push(panelId)
    },
  }

  const workspaceState: WorkspaceListStateLike = {
    items: (options.workspaceRows ?? [
      { workspaceId: 'w1', title: 'Project One', path: 'G:\\proj', sessionIds: sessionRows.map(row => row.id) },
    ]).map(row => ({ ...row })),
    archivedSessionIds: options.archived ?? [],
  }
  const workspacesService: WorkspacesServiceLike = {
    list: {
      getSnapshot: () => workspaceState,
      subscribe: (listener) => {
        workspaceListeners.add(listener)
        return () => { workspaceListeners.delete(listener) }
      },
    },
  }

  const imageDeps: ConversationImageDeps = {
    fetch: async (url) => {
      fetchCalls.push(url)
      return new Response(new Blob(['img'], { type: 'image/png' }), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      })
    },
    convertToPng: async (blob, name) => {
      convertCalls.push({ size: blob.size, name })
      return new File([blob], name.endsWith('.png') ? name : `${name}.png`, { type: 'image/png' })
    },
    assetUrl: path => `/obsidian/api/asset?path=${encodeURIComponent(path)}`,
    purAssetUrl: original => `/obsidian/api/pur/asset?id=${encodeURIComponent(original.replace('pur-asset:', ''))}`,
    fetchRemoteImage: undefined,
    maxBytes: 1024 * 1024,
    maxImages: 20,
    ...options.image,
  }

  const services: Record<string, unknown> = {}
  if (options.withoutSessions !== true) services.sessions = sessions
  if (options.withoutConversation !== true) services.conversation = conversation
  if (options.withoutUiWorkspace !== true) services.uiWorkspace = uiWorkspace
  if (options.withoutWorkspaces !== true) services.workspaces = workspacesService
  if (options.withoutLayout !== true) services.layout = layout

  const bridge = createConversationBridge({
    getService: name => services[name],
    t: () => createT('zh'),
    panelId: 'obsidian',
    image: imageDeps,
    scheduleFocus: () => undefined,
  })

  return {
    bridge,
    calls,
    inputFor,
    opened,
    connected,
    panels,
    retained,
    createdDrafts,
    releasedDraftBatches,
    fetchCalls,
    convertCalls,
    setSessions: (rows) => { sessionsState = sessionsOf(rows) },
    emitSessions: () => { for (const listener of sessionListeners) listener() },
    emitWorkspaces: () => { for (const listener of workspaceListeners) listener() },
  }
}

async function rejectsWith(promise: Promise<unknown>, code: ConversationLinkErrorCode): Promise<ConversationLinkError> {
  try {
    await promise
  } catch (error) {
    assert.ok(error instanceof ConversationLinkError, `expected ConversationLinkError, got ${String(error)}`)
    assert.equal(error.code, code)
    return error
  }
  assert.fail(`expected rejection with ${code}`)
}

test('without the DSH services the bridge is hidden and every operation stays inert', async () => {
  const missing = createFixture({ withoutConversation: true })
  assert.equal(missing.bridge.available(), false)
  assert.deepEqual(missing.bridge.getSnapshot(), { available: false, targets: [] })
  assert.equal(missing.bridge.currentConversationId(), undefined)
  assert.equal(missing.bridge.openNote('a.md'), false)
  const unsubscribe = missing.bridge.subscribe(() => undefined)
  unsubscribe()
  await rejectsWith(
    missing.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'unavailable',
  )
  const noSessions = createFixture({ withoutSessions: true })
  assert.equal(noSessions.bridge.available(), false)
  await rejectsWith(
    noSessions.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'unavailable',
  )
})

test('the chooser snapshot caches on list identity and follows Session and Workspace changes', () => {
  const fixture = createFixture({
    sessionRows: [
      { id: 's1', title: 'Current', retainedBy: { mainView: 1 }, updatedAt: 100 },
      { id: 's2', title: 'Other', updatedAt: 90 },
      { id: 's3', title: 'Archived', updatedAt: 200 },
    ],
    archived: ['s3'],
  })
  const first = fixture.bridge.getSnapshot()
  assert.equal(fixture.bridge.getSnapshot(), first)
  assert.equal(fixture.bridge.currentConversationId(), 's1')
  assert.deepEqual(first.targets.map(target => target.sessionId), ['s1', 's2'])
  assert.deepEqual(first.newWorkspace, { id: 'w1', name: 'Project One' })
  let notifications = 0
  const unsubscribe = fixture.bridge.subscribe(() => { notifications += 1 })
  fixture.setSessions([
    { id: 's1', title: 'Current', retainedBy: { mainView: 1 }, updatedAt: 100 },
    { id: 's4', title: 'Fresh', updatedAt: 300 },
  ])
  fixture.emitSessions()
  assert.equal(notifications, 1)
  const second = fixture.bridge.getSnapshot()
  assert.notEqual(second, first)
  assert.deepEqual(second.targets.map(target => target.sessionId), ['s1', 's4'])
  fixture.emitWorkspaces()
  assert.equal(notifications, 2)
  unsubscribe()
  fixture.emitSessions()
  assert.equal(notifications, 2)
})

test('a Markdown path becomes an obsidian-notes reference chip without opening the conversation', async () => {
  const fixture = createFixture()
  const result = await fixture.bridge.addContent(
    { kind: 'paths', paths: ['笔记/总纲.md'] },
    { sessionId: 's1', open: false },
  )
  assert.equal(result.sessionId, 's1')
  const spy = fixture.inputFor('s1')
  assert.deepEqual(spy.refs, [{
    source: 'obsidian-notes',
    ref: '笔记/总纲.md',
    label: '总纲',
    appearance: 'file',
    clipboardText: '@[[笔记/总纲.md]]',
  }])
  assert.deepEqual(fixture.calls, ['retain:s1:obsidianVault', 'addReferences:笔记/总纲.md', 'focus', 'release:s1'])
  assert.equal(fixture.retained[0]?.source, 'obsidianVault')
  assert.equal(fixture.retained[0]?.released, true)
  assert.deepEqual(fixture.opened, [])
})

test('a folder path becomes a path reference chip beside files and images', async () => {
  const fixture = createFixture()
  await fixture.bridge.addContent(
    { kind: 'paths', paths: ['笔记', '附件/图.png', '笔记/总纲.md'] },
    { sessionId: 's1', open: false },
  )
  const spy = fixture.inputFor('s1')
  assert.deepEqual(spy.refs, [
    {
      source: 'obsidian-notes',
      ref: '笔记',
      label: '笔记',
      appearance: 'file',
      clipboardText: '@[[笔记]]',
    },
    {
      source: 'obsidian-notes',
      ref: '笔记/总纲.md',
      label: '总纲',
      appearance: 'file',
      clipboardText: '@[[笔记/总纲.md]]',
    },
  ])
  assert.deepEqual(spy.attachments, ['draft-s1-1-0'])
})

test('adding to another conversation reveals it before focusing and releases the retain last', async () => {
  const fixture = createFixture({
    sessionRows: [
      { id: 's1', title: 'Current', retainedBy: { mainView: 1 }, updatedAt: 100 },
      { id: 's2', title: 'Other', updatedAt: 90 },
    ],
  })
  const result = await fixture.bridge.addContent(
    { kind: 'paths', paths: ['代码.ts', '说明.md'] },
    { sessionId: 's2', open: true },
  )
  assert.equal(result.sessionId, 's2')
  assert.deepEqual(fixture.opened, ['s2'])
  const spy = fixture.inputFor('s2')
  assert.deepEqual(spy.refs.map(ref => ref.ref), ['代码.ts', '说明.md'])
  assert.equal(spy.refs[0]?.label, '代码.ts')
  assert.deepEqual(fixture.calls, [
    'retain:s2:obsidianVault',
    'addReferences:代码.ts|说明.md',
    'open:s2',
    'focus',
    'release:s2',
  ])
})

test('a fresh conversation connects its Workspace, inserts, opens, focuses, and releases', async () => {
  const fixture = createFixture({ connectWorkspaceId: 'fresh' })
  const result = await fixture.bridge.addContent(
    { kind: 'paths', paths: ['说明.md'] },
    { workspaceId: 'w1', open: true },
  )
  assert.equal(result.sessionId, 'fresh')
  assert.deepEqual(fixture.connected, ['w1'])
  assert.deepEqual(fixture.opened, ['fresh'])
  assert.deepEqual(fixture.calls, [
    'connect:w1',
    'retain:fresh:obsidianVault',
    'addReferences:说明.md',
    'open:fresh',
    'focus',
    'release:fresh',
  ])
})

test('a selection is inserted as an atomic quote with its composer summary', async () => {
  const fixture = createFixture()
  await fixture.bridge.addContent(
    {
      kind: 'selection',
      path: '工具链/总纲.md',
      title: '总纲',
      selection: '第一行\r\n第二行',
      heading: '章节 A',
    },
    { sessionId: 's1', open: false },
  )
  const spy = fixture.inputFor('s1')
  assert.equal(spy.quotes.length, 1)
  assert.equal(spy.quotes[0]?.text, '## 知识库选段\n\n路径：`工具链/总纲.md`\n标题：总纲\n章节：章节 A\n\n第一行\n第二行')
  assert.deepEqual(spy.quotes[0]?.summary, {
    label: '知识库选段',
    title: '工具链/总纲.md',
    detail: '总纲 · 章节 A',
    body: '第一行\n第二行',
  })
  assert.deepEqual(fixture.calls, ['retain:s1:obsidianVault', 'insertQuote', 'focus', 'release:s1'])
})

test('a selection without a title falls back to the path basename', async () => {
  const fixture = createFixture()
  await fixture.bridge.addContent(
    { kind: 'selection', path: 'a/b.md', selection: 'text' },
    { sessionId: 's1', open: false },
  )
  const quote = fixture.inputFor('s1').quotes[0]
  assert.equal(quote?.text, '## 知识库选段\n\n路径：`a/b.md`\n标题：b\n\ntext')
  assert.deepEqual(quote?.summary, { label: '知识库选段', title: 'a/b.md', detail: 'b', body: 'text' })
})

test('empty selections, empty path lists, and missing targets fail as empty', async () => {
  const fixture = createFixture()
  await rejectsWith(
    fixture.bridge.addContent({ kind: 'selection', path: 'a.md', selection: ' \n ' }, { sessionId: 's1', open: false }),
    'empty',
  )
  await rejectsWith(fixture.bridge.addContent({ kind: 'paths', paths: [] }, { sessionId: 's1', open: false }), 'empty')
  await rejectsWith(fixture.bridge.addContent({ kind: 'pur-images', images: [] }, { sessionId: 's1', open: false }), 'empty')
  await rejectsWith(fixture.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { open: false }), 'empty')
  assert.equal(fixture.inputFor('s1').refs.length, 0)
  assert.equal(fixture.retained.every(record => record.released), true)
})

test('a composer that is sending, read-only, or refuses references reports locked', async () => {
  const sending = createFixture({ phase: 'sending' })
  await rejectsWith(
    sending.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'locked',
  )
  assert.equal(sending.inputFor('s1').refs.length, 0)
  assert.equal(sending.retained[0]?.released, true)

  const readOnly = createFixture({ inputOverrides: { canInsertReferences: () => false } })
  await rejectsWith(
    readOnly.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'locked',
  )
  assert.deepEqual(readOnly.calls, ['retain:s1:obsidianVault', 'release:s1'])

  const refused = createFixture({ inputOverrides: { insertQuote: () => false } })
  await rejectsWith(
    refused.bridge.addContent({ kind: 'selection', path: 'a.md', selection: 'text' }, { sessionId: 's1', open: false }),
    'locked',
  )
})

test('a refused reference insertion rolls back created attachments', async () => {
  const fixture = createFixture({ inputOverrides: { addReferences: () => false } })
  await rejectsWith(
    fixture.bridge.addContent(
      { kind: 'paths', paths: ['附件/图.png', '笔记.md'] },
      { sessionId: 's1', open: false },
    ),
    'insert',
  )
  const fileName = fixture.createdDrafts[0]?.files[0]?.name
  assert.equal(fileName, '图.png')
  assert.deepEqual(fixture.releasedDraftBatches, [['draft-s1-1-0']])
  assert.deepEqual(fixture.calls, [
    'retain:s1:obsidianVault',
    'addAttachments:draft-s1-1-0',
    'removeAttachment:draft-s1-1-0',
    'releaseDrafts:draft-s1-1-0',
    'release:s1',
  ])
  assert.equal(fixture.retained[0]?.released, true)
})

test('a refused attachment admission releases the drafts without touching the composer', async () => {
  const fixture = createFixture({ inputOverrides: { addAttachments: () => false } })
  await rejectsWith(
    fixture.bridge.addContent({ kind: 'paths', paths: ['附件/图.png'] }, { sessionId: 's1', open: false }),
    'locked',
  )
  assert.deepEqual(fixture.releasedDraftBatches, [['draft-s1-1-0']])
  assert.equal(fixture.calls.includes('removeAttachment:draft-s1-1-0'), false)
  assert.equal(fixture.retained[0]?.released, true)
})

test('a mixed selection attaches images and inserts note and file references', async () => {
  const fixture = createFixture()
  await fixture.bridge.addContent(
    { kind: 'paths', paths: ['附件/图.png', '笔记.md', '脚本/run.ts'] },
    { sessionId: 's1', open: false },
  )
  const spy = fixture.inputFor('s1')
  assert.deepEqual(spy.refs.map(ref => ref.ref), ['笔记.md', '脚本/run.ts'])
  assert.deepEqual(spy.attachments, ['draft-s1-1-0'])
  assert.equal(fixture.createdDrafts.length, 1)
  assert.equal(fixture.createdDrafts[0]?.files.length, 1)
  assert.equal(fixture.createdDrafts[0]?.files[0]?.name, '图.png')
  assert.equal(fixture.createdDrafts[0]?.files[0]?.type, 'image/png')
  assert.equal(fixture.createdDrafts[0]?.uploadImages, true)
  assert.deepEqual(fixture.calls, [
    'retain:s1:obsidianVault',
    'addAttachments:draft-s1-1-0',
    'addReferences:笔记.md|脚本/run.ts',
    'focus',
    'release:s1',
  ])
})

test('a subagent continuation does not request image uploads', async () => {
  const fixture = createFixture({
    bindingStates: { s1: { subagent: { address: { mode: 'one-shot' } } } },
  })
  await fixture.bridge.addContent({ kind: 'paths', paths: ['附件/图.png'] }, { sessionId: 's1', open: false })
  assert.equal(fixture.createdDrafts[0]?.uploadImages, false)
})

test('canvas image data URLs become named image drafts', async () => {
  const fixture = createFixture()
  await fixture.bridge.addContent(
    { kind: 'pur-images', images: [{ title: '画布图', original: '', dataURL: 'data:image/png;base64,AAAA' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(fixture.fetchCalls, ['data:image/png;base64,AAAA'])
  assert.equal(fixture.createdDrafts[0]?.files[0]?.name, '画布图.png')
  assert.equal(fixture.createdDrafts[0]?.files[0]?.type, 'image/png')
  assert.deepEqual(fixture.inputFor('s1').attachments, ['draft-s1-1-0'])
})

test('canvas image assets and remote images resolve through the asset and proxy routes', async () => {
  const direct = createFixture()
  await direct.bridge.addContent(
    { kind: 'pur-images', images: [{ original: 'https://example.com/pic.png' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(direct.fetchCalls, ['https://example.com/pic.png'])
  assert.equal(direct.createdDrafts[0]?.files[0]?.name, 'pic.png')

  const proxiedFetch: string[] = []
  const proxied = createFixture({
    image: {
      fetchRemoteImage: async () => ({ ref: 'pur-asset:stored' }),
      fetch: async (url) => {
        proxiedFetch.push(url)
        return new Response(new Blob(['img'], { type: 'image/png' }), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
      },
    },
  })
  await proxied.bridge.addContent(
    { kind: 'pur-images', images: [{ original: 'https://example.com/pic.png' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(proxiedFetch, ['/obsidian/api/pur/asset?id=stored'])
  assert.equal(proxied.createdDrafts[0]?.files[0]?.name, 'pic.png')

  const proxiedAsset = createFixture()
  await proxiedAsset.bridge.addContent(
    { kind: 'pur-images', images: [{ title: '资产', original: 'pur-asset:abc' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(proxiedAsset.fetchCalls, ['/obsidian/api/pur/asset?id=abc'])
  assert.equal(proxiedAsset.createdDrafts[0]?.files[0]?.name, '资产.png')
})

test('a remote proxy failure falls back to fetching the URL directly', async () => {
  const urls: string[] = []
  const fixture = createFixture({
    image: {
      fetchRemoteImage: async () => { throw new Error('proxy offline') },
      fetch: async (url) => {
        urls.push(url)
        return new Response(new Blob(['img'], { type: 'image/png' }), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
      },
    },
  })
  await fixture.bridge.addContent(
    { kind: 'pur-images', images: [{ original: 'https://example.com/pic.png' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(urls, ['https://example.com/pic.png'])
})

test('unsupported image formats are rasterized to PNG before draft creation', async () => {
  const fixture = createFixture({
    image: {
      fetch: async () => new Response(new Blob(['<svg/>'], { type: 'image/svg+xml' }), {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      }),
    },
  })
  await fixture.bridge.addContent({ kind: 'paths', paths: ['附件/图标.svg'] }, { sessionId: 's1', open: false })
  assert.deepEqual(fixture.convertCalls, [{ size: 6, name: '图标.png' }])
  assert.equal(fixture.createdDrafts[0]?.files[0]?.name, '图标.png')
  assert.equal(fixture.createdDrafts[0]?.files[0]?.type, 'image/png')
})

test('image failures surface as typed errors before drafts exist', async () => {
  const readFailure = createFixture({
    image: { fetch: async () => { throw new Error('network down') } },
  })
  const read = await rejectsWith(
    readFailure.bridge.addContent({ kind: 'paths', paths: ['附件/图.png'] }, { sessionId: 's1', open: false }),
    'imageRead',
  )
  assert.ok(read.message.includes('network down'))
  assert.equal(readFailure.createdDrafts.length, 0)

  const httpFailure = createFixture({
    image: { fetch: async () => new Response('nope', { status: 500 }) },
  })
  await rejectsWith(
    httpFailure.bridge.addContent({ kind: 'paths', paths: ['附件/图.png'] }, { sessionId: 's1', open: false }),
    'imageRead',
  )

  const typeFailure = createFixture({
    image: {
      fetch: async () => new Response(new Blob(['<svg/>']), {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      }),
      convertToPng: async () => { throw new Error('decode failed') },
    },
  })
  const type = await rejectsWith(
    typeFailure.bridge.addContent({ kind: 'paths', paths: ['附件/图.svg'] }, { sessionId: 's1', open: false }),
    'imageType',
  )
  assert.ok(type.message.includes('decode failed'))

  const sizeFailure = createFixture({ image: { maxBytes: 2 } })
  const size = await rejectsWith(
    sizeFailure.bridge.addContent({ kind: 'paths', paths: ['附件/图.png'] }, { sessionId: 's1', open: false }),
    'imageSize',
  )
  assert.ok(size.message.includes('3 B'))
  assert.ok(size.message.includes('2 B'))

  const countFailure = createFixture({ image: { maxImages: 1 } })
  await rejectsWith(
    countFailure.bridge.addContent({ kind: 'paths', paths: ['a.png', 'b.png'] }, { sessionId: 's1', open: false }),
    'imageCount',
  )
  assert.deepEqual(countFailure.fetchCalls, [])
})

test('without runtime draft methods images fall back to path references with a notice', async () => {
  const fixture = createFixture({ withoutDraftMethods: true })
  const result = await fixture.bridge.addContent(
    { kind: 'paths', paths: ['附件/图.png', '笔记.md'] },
    { sessionId: 's1', open: false },
  )
  assert.equal(result.sessionId, 's1')
  const spy = fixture.inputFor('s1')
  assert.deepEqual(spy.refs.map(ref => ref.ref), ['附件/图.png', '笔记.md'])
  assert.deepEqual(spy.attachments, [])
  assert.equal(spy.refs[0]?.label, '图.png')
  assert.ok(fixture.calls.includes(`notify:info:${createT('zh')('convFallbackImage')}`))
  assert.equal(fixture.createdDrafts.length, 0)
})

test('a canvas asset without a vault path cannot fall back and reports attachmentUnsupported', async () => {
  const fixture = createFixture({ withoutDraftMethods: true })
  const purAsset = await rejectsWith(
    fixture.bridge.addContent({ kind: 'pur-images', images: [{ original: 'pur-asset:abc' }] }, { sessionId: 's1', open: false }),
    'attachmentUnsupported',
  )
  assert.ok(purAsset.message.includes('附件'))
  const inline = await rejectsWith(
    fixture.bridge.addContent(
      { kind: 'pur-images', images: [{ original: '', dataURL: 'data:image/png;base64,AAAA' }] },
      { sessionId: 's1', open: false },
    ),
    'attachmentUnsupported',
  )
  assert.ok(inline.message.length > 0)
  assert.equal(fixture.inputFor('s1').refs.length, 0)

  const vaultPath = createFixture({ withoutDraftMethods: true })
  await vaultPath.bridge.addContent(
    { kind: 'pur-images', images: [{ title: '画布图', original: '附件/图.png' }] },
    { sessionId: 's1', open: false },
  )
  assert.deepEqual(vaultPath.inputFor('s1').refs.map(ref => ref.ref), ['附件/图.png'])
  assert.equal(vaultPath.inputFor('s1').refs[0]?.label, '图.png')
})

test('Session acquisition, creation, and open failures keep their own branches', async () => {
  const retainFailure = createFixture({ retainError: 'session gone' })
  await rejectsWith(
    retainFailure.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'session',
  )
  assert.equal(retainFailure.retained.length, 0)

  const readyFailure = createFixture({ readyError: 'open failed' })
  await rejectsWith(
    readyFailure.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: false }),
    'session',
  )
  assert.equal(readyFailure.retained[0]?.released, true)

  const createFailure = createFixture({ connectWorkspaceError: 'unknown workspace' })
  await rejectsWith(
    createFailure.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { workspaceId: 'w9', open: true }),
    'create',
  )
  assert.equal(createFailure.retained.length, 0)

  const openFailure = createFixture({ openSessionError: 'navigation broke' })
  const error = await rejectsWith(
    openFailure.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: true }),
    'open',
  )
  assert.ok(error.message.includes('navigation broke'))
  assert.equal(openFailure.inputFor('s1').refs.length, 1)
  assert.equal(openFailure.retained[0]?.released, true)
  assert.equal(openFailure.calls.includes('focus'), false)

  const noWorkspaceBridge = createFixture({ withoutUiWorkspace: true })
  const inlineResult = await noWorkspaceBridge.bridge.addContent(
    { kind: 'paths', paths: ['a.md'] },
    { sessionId: 's1', open: false },
  )
  assert.equal(inlineResult.sessionId, 's1')
  await rejectsWith(
    noWorkspaceBridge.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { workspaceId: 'w1', open: true }),
    'create',
  )
  await rejectsWith(
    noWorkspaceBridge.bridge.addContent({ kind: 'paths', paths: ['a.md'] }, { sessionId: 's1', open: true }),
    'open',
  )
})

test('openNote uses a visible workspace, otherwise reveals the main panel and consumes the pending path there', () => {
  const fixture = createFixture()
  const visible: string[] = []
  const disposeVisible = fixture.bridge.registerVault({
    surface: 'main',
    openPath: path => visible.push(path),
    isVisible: () => true,
  })
  assert.equal(fixture.bridge.openNote('a.md'), true)
  assert.deepEqual(visible, ['a.md'])
  assert.deepEqual(fixture.panels, [])
  disposeVisible()

  assert.equal(fixture.bridge.openNote('b.md'), true)
  assert.deepEqual(fixture.panels, ['obsidian'])
  const hidden: string[] = []
  const disposeHidden = fixture.bridge.registerVault({
    surface: 'sidebar',
    openPath: path => hidden.push(path),
    isVisible: () => false,
  })
  assert.deepEqual(hidden, [])
  const main: string[] = []
  const disposeMain = fixture.bridge.registerVault({
    surface: 'main',
    openPath: path => main.push(path),
    isVisible: () => false,
  })
  assert.deepEqual(main, ['b.md'])
  disposeMain()
  disposeHidden()

  const failing = createFixture({ selectPanelError: 'panel not registered' })
  const fallback: string[] = []
  const disposeFallback = failing.bridge.registerVault({
    surface: 'sidebar',
    openPath: path => fallback.push(path),
    isVisible: () => false,
  })
  assert.equal(failing.bridge.openNote('c.md'), true)
  assert.deepEqual(fallback, ['c.md'])
  disposeFallback()

  const bare = createFixture({ withoutLayout: true })
  assert.equal(bare.bridge.openNote('d.md'), false)
})
