/**
 * Markdown import tests: name cleanup, case-insensitive collision suffixes,
 * encoding fallback and line-ending normalization, batch write/cleanup/retry
 * ordering, stale-tree and post-create race guards, folder listing, size
 * formatting, the explorer request bus, and the folder-menu /
 * command-palette entries that open the dialog.
 * @module dsh-obsidian-vault/tests/markdown-import
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TreeNodeDto } from '../src/protocol.ts'
import { createT } from '../src/client/i18n.ts'
import { buildCommands } from '../src/client/ui/commands.ts'
import { buildMenu } from '../src/client/ui/menu/registry.ts'
import type { MenuActions } from '../src/client/ui/menu/types.ts'
import {
  MarkdownDecodeError,
  decodeMarkdownBytes,
  formatImportFileSize,
  importMarkdownFiles,
  isMarkdownImportName,
  listMarkdownTargetFolders,
  requestMarkdownImport,
  sanitizeMarkdownFileName,
  subscribeMarkdownImport,
  uniqueMarkdownPath,
  type MarkdownImportDeps,
  type MarkdownImportFile,
  type MarkdownPathState,
} from '../src/client/ui/markdown-import.ts'

const encoder = new TextEncoder()

function file(name: string, content: string | Uint8Array): MarkdownImportFile {
  return { name, bytes: typeof content === 'string' ? encoder.encode(content) : content }
}

class FakeApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`HTTP ${status}`)
    this.name = 'FakeApiError'
    this.status = status
  }
}

/** Tiny on-disk state behind the fake vault calls, keyed by lowercase path. */
interface FakeDisk {
  readonly files: Map<string, string>
  readonly mtimes: Map<string, number>
}

interface DepsOptions {
  /** Files already on disk before the import starts, keyed by path as written. */
  readonly disk?: Readonly<Record<string, string>>
  /** Return an error to fail the save; may mutate `disk` to mimic an external writer. */
  readonly saveError?: (path: string, disk: FakeDisk) => unknown
  readonly deleteError?: boolean
  /** Return an error to fail create; may mutate `disk` to mimic an external writer. */
  readonly createResult?: (path: string, attempt: number, disk: FakeDisk) => boolean | Error
  /** Return an error to fail the Nth probe (1-based) of one path. */
  readonly probeError?: (path: string, count: number) => unknown
  readonly maxBytes?: number
  readonly maxCreateAttempts?: number
  readonly fallbackName?: string
  readonly onProgress?: (done: number, total: number) => void
}

/** Fake vault API that records every call and keeps a small on-disk state. */
function makeDeps(existing: readonly string[] = [], options: DepsOptions = {}) {
  const disk: FakeDisk = { files: new Map(), mtimes: new Map() }
  let clock = 1000
  const nextMtime = (): number => {
    clock += 1
    return clock
  }
  for (const [path, content] of Object.entries(options.disk ?? {})) {
    disk.files.set(path.toLowerCase(), content)
    disk.mtimes.set(path.toLowerCase(), nextMtime())
  }
  const creates: string[] = []
  const saves: Array<{ readonly path: string; readonly content: string }> = []
  const saveBaseMtimes: Array<number | undefined> = []
  const deletes: string[] = []
  const probes: string[] = []
  const probeCounts = new Map<string, number>()
  let attempts = 0
  const probePath = async (path: string): Promise<MarkdownPathState> => {
    probes.push(path)
    const key = path.toLowerCase()
    const count = (probeCounts.get(key) ?? 0) + 1
    probeCounts.set(key, count)
    const error = options.probeError?.(path, count)
    if (error !== undefined) throw error
    const content = disk.files.get(key)
    if (content === undefined) return { kind: 'absent' }
    const mtime = disk.mtimes.get(key)
    if (content.length === 0) return mtime === undefined ? { kind: 'empty' } : { kind: 'empty', mtime }
    return mtime === undefined ? { kind: 'content' } : { kind: 'content', mtime }
  }
  const deps: MarkdownImportDeps = {
    existingPaths: existing,
    probePath,
    createNote: async (path) => {
      creates.push(path)
      attempts += 1
      const result = options.createResult?.(path, attempts, disk)
      if (result instanceof Error) throw result
      if (result === false) return false
      const key = path.toLowerCase()
      if (!disk.files.has(key)) {
        disk.files.set(key, '')
        disk.mtimes.set(key, nextMtime())
      }
      return true
    },
    saveNote: async (path, content, baseMtime) => {
      saves.push({ path, content })
      saveBaseMtimes.push(baseMtime)
      const error = options.saveError?.(path, disk)
      if (error !== undefined) throw error
      const key = path.toLowerCase()
      disk.files.set(key, content)
      disk.mtimes.set(key, nextMtime())
      return nextMtime()
    },
    deleteEntry: async (path) => {
      deletes.push(path)
      if (options.deleteError === true) throw new Error('delete failed')
      const key = path.toLowerCase()
      disk.files.delete(key)
      disk.mtimes.delete(key)
    },
    ...(options.maxBytes === undefined ? {} : { maxBytes: options.maxBytes }),
    ...(options.maxCreateAttempts === undefined ? {} : { maxCreateAttempts: options.maxCreateAttempts }),
    ...(options.fallbackName === undefined ? {} : { fallbackName: options.fallbackName }),
    ...(options.onProgress === undefined ? {} : { onProgress: options.onProgress }),
  }
  return { deps, creates, saves, saveBaseMtimes, deletes, probes, disk }
}

test('only .md and .markdown names are importable', () => {
  for (const name of ['note.md', 'Note.MD', 'note.markdown', 'Note.MarkDown']) {
    assert.equal(isMarkdownImportName(name), true, name)
  }
  for (const name of ['note.mdx', 'note.txt', 'note', 'note.md.txt', 'markdown']) {
    assert.equal(isMarkdownImportName(name), false, name)
  }
})

test('file names are sanitized into safe .md names', () => {
  assert.equal(sanitizeMarkdownFileName('note.md'), 'note.md')
  assert.equal(sanitizeMarkdownFileName('我的笔记.markdown'), '我的笔记.md')
  assert.equal(sanitizeMarkdownFileName('My Note.MD'), 'My Note.md')
  assert.equal(sanitizeMarkdownFileName('a:b*c?d"e<f>g|h.md'), 'a-b-c-d-e-f-g-h.md')
  assert.equal(sanitizeMarkdownFileName('a\u0000b\u001fc.md'), 'a-b-c.md')
  assert.equal(sanitizeMarkdownFileName('a??b.md'), 'a-b.md')
  assert.equal(sanitizeMarkdownFileName('dir/sub/note.md'), 'note.md')
  assert.equal(sanitizeMarkdownFileName('..\\evil.md'), 'evil.md')
  assert.equal(sanitizeMarkdownFileName('../outside.md'), 'outside.md')
  assert.equal(sanitizeMarkdownFileName('  spaced  .md'), 'spaced.md')
  assert.equal(sanitizeMarkdownFileName('.hidden.md'), 'hidden.md')
  assert.equal(sanitizeMarkdownFileName('trailing. .md'), 'trailing.md')
})

test('empty, dotted, reserved, and overlong stems get safe names', () => {
  assert.equal(sanitizeMarkdownFileName('.md'), '未命名笔记.md')
  assert.equal(sanitizeMarkdownFileName('...md'), '未命名笔记.md')
  assert.equal(sanitizeMarkdownFileName('', 'Untitled'), 'Untitled.md')
  assert.equal(sanitizeMarkdownFileName('???', 'Untitled'), 'Untitled.md')
  assert.equal(sanitizeMarkdownFileName('con.md'), '_con.md')
  assert.equal(sanitizeMarkdownFileName('CON.notes.md'), '_CON.notes.md')
  assert.equal(sanitizeMarkdownFileName('lpt1.md'), '_lpt1.md')
  assert.equal(sanitizeMarkdownFileName('com0.md'), 'com0.md')
  assert.equal(sanitizeMarkdownFileName(`${'a'.repeat(120)}.md`), `${'a'.repeat(80)}.md`)
})

test('collision suffixes are case-insensitive and skip taken numbers', () => {
  assert.equal(uniqueMarkdownPath('', 'Note.md', []), 'Note.md')
  assert.equal(uniqueMarkdownPath('notes', 'Note.md', []), 'notes/Note.md')
  assert.equal(uniqueMarkdownPath('', 'note.md', ['Note.md']), 'note (2).md')
  assert.equal(uniqueMarkdownPath('', 'note.md', ['note.md', 'note (2).md']), 'note (3).md')
  assert.equal(uniqueMarkdownPath('notes', 'note.md', ['NOTES/NOTE.MD', 'notes/note (2).md']), 'notes/note (3).md')
  assert.equal(uniqueMarkdownPath('notes', 'note.md', ['note.md']), 'notes/note.md')
  assert.equal(uniqueMarkdownPath('', 'foo (2).md', ['foo (2).md']), 'foo (3).md')
  assert.equal(uniqueMarkdownPath('', 'foo (2).md', []), 'foo (2).md')
  assert.equal(uniqueMarkdownPath('', 'a/b.md', []), 'b.md')
  assert.equal(uniqueMarkdownPath('', 'bad:name.md', []), 'bad-name.md')
  assert.equal(uniqueMarkdownPath('/notes/', 'a.md', []), 'notes/a.md')
  assert.equal(uniqueMarkdownPath('notes/../x', 'a.md', []), 'notes/x/a.md')
})

test('target folders include every directory, never the root or files', () => {
  const tree: readonly TreeNodeDto[] = [
    {
      name: 'A', path: 'A', kind: 'dir', children: [
        {
          name: 'A2', path: 'A/A2', kind: 'dir', children: [
            { name: 'n.md', path: 'A/A2/n.md', kind: 'file' },
          ],
        },
        { name: 'note.md', path: 'A/note.md', kind: 'file' },
      ],
    },
    { name: 'B', path: 'B', kind: 'dir', children: [] },
    { name: 'root.md', path: 'root.md', kind: 'file' },
  ]
  assert.deepEqual(listMarkdownTargetFolders(tree), ['A', 'A/A2', 'B'])
  assert.deepEqual(listMarkdownTargetFolders([]), [])
})

test('file sizes render in binary units', () => {
  assert.equal(formatImportFileSize(0), '0 B')
  assert.equal(formatImportFileSize(512), '512 B')
  assert.equal(formatImportFileSize(1024), '1 KB')
  assert.equal(formatImportFileSize(1536), '1.5 KB')
  assert.equal(formatImportFileSize(2 * 1024 * 1024), '2 MB')
  assert.equal(formatImportFileSize(Number.NaN), '0 B')
})

test('UTF-8 text keeps frontmatter and normalizes line endings', () => {
  const source = '---\ntitle: 测试\n---\n\n# 标题\n\n正文\n'
  const decoded = decodeMarkdownBytes(encoder.encode(source))
  assert.equal(decoded.text, source)
  assert.equal(decoded.encoding, 'utf-8')
  assert.equal(decoded.hadBom, false)

  const mixed = decodeMarkdownBytes(encoder.encode('a\r\nb\rc\nd\r\n'))
  assert.equal(mixed.text, 'a\nb\nc\nd\n')
})

test('a UTF-8 BOM is stripped and reported', () => {
  const body = encoder.encode('---\r\ntitle: x\r\n---\r\nBody\r\n')
  const bytes = new Uint8Array(3 + body.length)
  bytes.set([0xef, 0xbb, 0xbf], 0)
  bytes.set(body, 3)
  const decoded = decodeMarkdownBytes(bytes)
  assert.equal(decoded.text, '---\ntitle: x\n---\nBody\n')
  assert.equal(decoded.encoding, 'utf-8')
  assert.equal(decoded.hadBom, true)
})

test('GBK bytes fall back to gb18030 and normalize CRLF', () => {
  const decoded = decodeMarkdownBytes(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4, 0x0d, 0x0a]))
  assert.equal(decoded.text, '中文\n')
  assert.equal(decoded.encoding, 'gb18030')
  assert.equal(decoded.hadBom, false)
})

test('bytes invalid in every encoding raise MarkdownDecodeError', () => {
  assert.throws(() => decodeMarkdownBytes(new Uint8Array([0xff])), MarkdownDecodeError)
  assert.throws(() => decodeMarkdownBytes(new Uint8Array([0xff, 0xff])), MarkdownDecodeError)
})

test('empty files decode as empty UTF-8 text', () => {
  const decoded = decodeMarkdownBytes(new Uint8Array(0))
  assert.equal(decoded.text, '')
  assert.equal(decoded.encoding, 'utf-8')
  assert.equal(decoded.hadBom, false)
})

test('an import batch writes files in order and reports each outcome', async () => {
  const { deps, creates, saves, deletes } = makeDeps(['其他/已有.md'])
  const result = await importMarkdownFiles(
    [file('A.md', '# A\r\n'), file('B.markdown', '---\ntitle: B\n---\n')],
    '导入测试',
    deps,
  )
  assert.deepEqual(creates, ['导入测试/A.md', '导入测试/B.md'])
  assert.deepEqual(saves, [
    { path: '导入测试/A.md', content: '# A\n' },
    { path: '导入测试/B.md', content: '---\ntitle: B\n---\n' },
  ])
  assert.deepEqual(deletes, [])
  assert.deepEqual(result.failed, [])
  assert.equal(result.succeeded.length, 2)
  assert.deepEqual(result.succeeded[0], {
    sourceIndex: 0,
    sourceName: 'A.md',
    path: '导入测试/A.md',
    size: 5,
    empty: false,
    encoding: 'utf-8',
    renamed: false,
  })
  assert.equal(result.succeeded[1]?.path, '导入测试/B.md')
  assert.equal(result.succeeded[1]?.renamed, false)
})

test('existing and in-batch collisions get numbered suffixes', async () => {
  const { deps, creates, saves } = makeDeps(['导入测试/已有.md', '导入测试/a.md'])
  const result = await importMarkdownFiles(
    [file('已有.md', '1'), file('a.md', '2'), file('A.md', '3'), file('A.MD', '4')],
    '导入测试',
    deps,
  )
  assert.deepEqual(creates, [
    '导入测试/已有 (2).md',
    '导入测试/a (2).md',
    '导入测试/A (3).md',
    '导入测试/A (4).md',
  ])
  assert.deepEqual(saves.map(save => save.path), creates)
  assert.deepEqual(result.succeeded.map(item => item.renamed), [true, true, true, true])
})

test('a refused createNote retries the next suffix and never saves the refused path', async () => {
  const { deps, creates, saves, deletes } = makeDeps([], {
    createResult: (_path, attempt) => attempt !== 1,
  })
  const result = await importMarkdownFiles([file('note.md', 'body')], '', deps)
  assert.deepEqual(creates, ['note.md', 'note (2).md'])
  assert.deepEqual(saves, [{ path: 'note (2).md', content: 'body' }])
  assert.deepEqual(deletes, [])
  assert.equal(result.failed.length, 0)
  assert.equal(result.succeeded[0]?.path, 'note (2).md')
  assert.equal(result.succeeded[0]?.renamed, true)
})

test('a 400/409 create conflict retries; other create failures stop immediately', async () => {
  const retry = makeDeps([], {
    createResult: (_path, attempt) => (attempt === 1 ? new FakeApiError(400) : true),
  })
  const retried = await importMarkdownFiles([file('note.md', 'body')], '', retry.deps)
  assert.deepEqual(retry.creates, ['note.md', 'note (2).md'])
  assert.deepEqual(retried.failed, [])

  const stopped = makeDeps([], { createResult: () => new FakeApiError(500) })
  const failed = await importMarkdownFiles([file('note.md', 'body')], '', stopped.deps)
  assert.deepEqual(stopped.creates, ['note.md'])
  assert.deepEqual(stopped.saves, [])
  assert.deepEqual(failed.failed, [
    { sourceIndex: 0, sourceName: 'note.md', code: 'create', detail: 'HTTP 500' },
  ])
})

test('exhausted create attempts fail without saving', async () => {
  const { deps, creates, saves } = makeDeps([], { createResult: () => false, maxCreateAttempts: 3 })
  const result = await importMarkdownFiles([file('note.md', 'body')], '', deps)
  assert.deepEqual(creates, ['note.md', 'note (2).md', 'note (3).md'])
  assert.deepEqual(saves, [])
  assert.deepEqual(result.failed, [{ sourceIndex: 0, sourceName: 'note.md', code: 'create' }])
})

test('a failed save deletes the created note and lets the batch continue', async () => {
  const { deps, creates, saves, deletes } = makeDeps([], {
    saveError: path => (path === 'fail.md' ? new Error('disk full') : undefined),
  })
  const result = await importMarkdownFiles([file('fail.md', 'x'), file('ok.md', 'y')], '', deps)
  assert.deepEqual(creates, ['fail.md', 'ok.md'])
  assert.deepEqual(saves.map(save => save.path), ['fail.md', 'ok.md'])
  assert.deepEqual(deletes, ['fail.md'])
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'fail.md', code: 'save', detail: 'disk full' },
  ])
  assert.equal('cleanupFailed' in (result.failed[0] ?? {}), false)
  assert.deepEqual(result.succeeded.map(item => item.path), ['ok.md'])
})

test('a failed cleanup is reported on the save failure', async () => {
  const { deps, deletes } = makeDeps([], {
    saveError: () => new Error('nope'),
    deleteError: true,
  })
  const result = await importMarkdownFiles([file('note.md', 'x')], '', deps)
  assert.deepEqual(deletes, ['note.md'])
  assert.deepEqual(result.succeeded, [])
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'note.md', code: 'save', detail: 'nope', cleanupFailed: true },
  ])
})

test('a note created after the tree snapshot is skipped before create', async () => {
  // The tree snapshot is stale: the external note exists only on disk. The
  // case-insensitive match mirrors Windows, where note.md and Note.md collide.
  const { deps, creates, saves, deletes, probes, disk } = makeDeps([], {
    disk: { 'Note.md': 'ORIGINAL\n' },
  })
  const result = await importMarkdownFiles([file('note.md', 'IMPORTED\n')], '', deps)
  assert.deepEqual(creates, ['note (2).md'])
  assert.deepEqual(saves, [{ path: 'note (2).md', content: 'IMPORTED\n' }])
  assert.deepEqual(deletes, [])
  assert.equal(disk.files.get('note.md'), 'ORIGINAL\n')
  assert.equal(disk.files.get('note (2).md'), 'IMPORTED\n')
  assert.ok(probes.includes('note.md'), `probes: ${probes.join(' | ')}`)
  assert.deepEqual(result.failed, [])
  assert.equal(result.succeeded[0]?.path, 'note (2).md')
  assert.equal(result.succeeded[0]?.renamed, true)
})

test('an existing empty note on disk is also skipped before create', async () => {
  const { deps, creates, saves, disk } = makeDeps([], { disk: { 'note.md': '' } })
  const result = await importMarkdownFiles([file('note.md', 'IMPORTED\n')], '', deps)
  assert.deepEqual(creates, ['note (2).md'])
  assert.deepEqual(saves, [{ path: 'note (2).md', content: 'IMPORTED\n' }])
  assert.equal(disk.files.get('note.md'), '')
  assert.deepEqual(result.failed, [])
})

test('a file that becomes non-empty right after create is kept and the next suffix is used', async () => {
  const { deps, creates, saves, deletes, disk, probes } = makeDeps([], {
    createResult: (path, _attempt, disk) => {
      if (path === 'race.md') {
        // An external writer filled the path between the preflight probe and create.
        disk.files.set('race.md', 'EXTERNAL\n')
        disk.mtimes.set('race.md', 5000)
      }
      return true
    },
  })
  const result = await importMarkdownFiles([file('race.md', 'IMPORTED\n')], '', deps)
  assert.deepEqual(creates, ['race.md', 'race (2).md'])
  assert.deepEqual(saves, [{ path: 'race (2).md', content: 'IMPORTED\n' }])
  assert.deepEqual(deletes, [])
  assert.equal(disk.files.get('race.md'), 'EXTERNAL\n')
  assert.equal(disk.files.get('race (2).md'), 'IMPORTED\n')
  assert.equal(probes.filter(path => path === 'race.md').length, 2, `probes: ${probes.join(' | ')}`)
  assert.deepEqual(result.failed, [])
  assert.equal(result.succeeded[0]?.path, 'race (2).md')
  assert.equal(result.succeeded[0]?.renamed, true)
})

test('saveNote receives the empty file mtime as its base precondition', async () => {
  const { deps, saveBaseMtimes, disk } = makeDeps()
  const result = await importMarkdownFiles([file('note.md', 'body')], '', deps)
  assert.deepEqual(result.failed, [])
  assert.equal(saveBaseMtimes.length, 1)
  assert.equal(typeof saveBaseMtimes[0], 'number')
  // Saving assigns a fresh mtime after the base mtime captured from the empty file.
  assert.ok((saveBaseMtimes[0] ?? 0) < (disk.mtimes.get('note.md') ?? 0))
})

test('a failed save keeps a file that changed externally instead of deleting it', async () => {
  const { deps, creates, deletes, disk } = makeDeps([], {
    saveError: (path, disk) => {
      if (path === 'keep.md') {
        disk.files.set('keep.md', 'EXTERNAL\n')
        disk.mtimes.set('keep.md', 6000)
        return new Error('note changed on disk')
      }
      return undefined
    },
  })
  const result = await importMarkdownFiles([file('keep.md', 'IMPORTED\n')], '', deps)
  assert.deepEqual(creates, ['keep.md'])
  assert.deepEqual(deletes, [])
  assert.equal(disk.files.get('keep.md'), 'EXTERNAL\n')
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'keep.md', code: 'save', detail: 'note changed on disk', cleanupFailed: true },
  ])
})

test('a failed save keeps the file when its state cannot be confirmed', async () => {
  const { deps, deletes } = makeDeps([], {
    saveError: () => new Error('disk full'),
    probeError: (_path, count) => (count === 3 ? new Error('probe unavailable') : undefined),
  })
  const result = await importMarkdownFiles([file('note.md', 'x')], '', deps)
  assert.deepEqual(deletes, [])
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'note.md', code: 'save', detail: 'disk full', cleanupFailed: true },
  ])
})

test('a read failure before create fails the file without writing', async () => {
  const { deps, creates, saves, deletes } = makeDeps([], {
    probeError: (_path, count) => (count === 1 ? new Error('probe unavailable') : undefined),
  })
  const result = await importMarkdownFiles([file('note.md', 'x')], '', deps)
  assert.deepEqual(creates, [])
  assert.deepEqual(saves, [])
  assert.deepEqual(deletes, [])
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'note.md', code: 'create', detail: 'probe unavailable' },
  ])
})

test('an unconfirmed file state after create fails without writing or deleting', async () => {
  const { deps, creates, saves, deletes, disk } = makeDeps([], {
    probeError: (_path, count) => (count === 2 ? new Error('probe unavailable') : undefined),
  })
  const result = await importMarkdownFiles([file('note.md', 'x')], '', deps)
  assert.deepEqual(creates, ['note.md'])
  assert.deepEqual(saves, [])
  assert.deepEqual(deletes, [])
  assert.equal(disk.files.get('note.md'), '')
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'note.md', code: 'save', detail: 'probe unavailable', cleanupFailed: true },
  ])
})

test('oversized, unsupported, and undecodable files fail before create', async () => {
  const { deps, creates, saves } = makeDeps([], { maxBytes: 4 })
  const result = await importMarkdownFiles(
    [file('big.md', '12345'), file('pic.png', 'x'), { name: 'bad.md', bytes: new Uint8Array([0xff]) }],
    '',
    deps,
  )
  assert.deepEqual(creates, [])
  assert.deepEqual(saves, [])
  assert.deepEqual(result.failed, [
    { sourceIndex: 0, sourceName: 'big.md', code: 'too-large', detail: '4' },
    { sourceIndex: 1, sourceName: 'pic.png', code: 'unsupported' },
    { sourceIndex: 2, sourceName: 'bad.md', code: 'decode' },
  ])
})

test('empty files import normally and fallback names apply', async () => {
  const { deps, saves } = makeDeps()
  const result = await importMarkdownFiles(
    [file('empty.md', ''), file('...md', 'x'), file('a:b.md', 'y')],
    '',
    deps,
  )
  assert.deepEqual(saves, [
    { path: 'empty.md', content: '' },
    { path: '未命名笔记.md', content: 'x' },
    { path: 'a-b.md', content: 'y' },
  ])
  assert.equal(result.succeeded[0]?.empty, true)
  assert.equal(result.succeeded[0]?.size, 0)
  assert.equal(result.succeeded[1]?.path, '未命名笔记.md')
  assert.equal(result.failed.length, 0)
})

test('progress reports the completed count after every file', async () => {
  const progress: Array<readonly [number, number]> = []
  const { deps } = makeDeps([], { onProgress: (done, total) => progress.push([done, total]) })
  await importMarkdownFiles([file('a.md', '1'), file('b.png', '2'), file('c.md', '3')], '', deps)
  assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]])
})

test('import requests prefer a visible target and fall back to the latest one', () => {
  const calls: string[] = []
  const unsubscribeHidden = subscribeMarkdownImport({
    open: folder => calls.push(`hidden:${folder}`),
    visible: () => false,
  })
  try {
    assert.equal(requestMarkdownImport('A'), true)
    assert.deepEqual(calls, ['hidden:A'])

    const unsubscribeVisible = subscribeMarkdownImport({
      open: folder => calls.push(`visible:${folder}`),
      visible: () => true,
    })
    try {
      assert.equal(requestMarkdownImport(''), true)
      assert.deepEqual(calls.slice(1), ['visible:'])

      const unsubscribeNewest = subscribeMarkdownImport({
        open: folder => calls.push(`newest:${folder}`),
        visible: () => true,
      })
      try {
        assert.equal(requestMarkdownImport('B'), true)
        assert.deepEqual(calls.slice(2), ['newest:B'])
      } finally {
        unsubscribeNewest()
      }
    } finally {
      unsubscribeVisible()
    }
  } finally {
    unsubscribeHidden()
  }
  assert.equal(requestMarkdownImport('none'), false)
})

/** Menu actions recording the import target; everything else is a no-op. */
function menuActions(log: string[]): MenuActions {
  const noop = (): void => undefined
  return {
    open: noop,
    openGraph: noop,
    createNote: noop,
    createFolder: noop,
    importMarkdown: folder => log.push(`importMarkdown:${folder}`),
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
    addToConversation: noop,
    addToOtherConversation: noop,
  }
}

test('folder menus import into the clicked folder', () => {
  const log: string[] = []
  const t = createT('zh')
  const context = {
    t,
    actions: menuActions(log),
    folders: ['笔记', '笔记/子目录'],
    bookmarks: [],
    tabs: 0,
    panes: 1,
  }
  const dirGroups = buildMenu({ kind: 'tree-dir', path: '笔记/子目录' }, context)
  const dirItem = dirGroups.flat().find(item => item.id === 'import-markdown')
  assert.equal(dirItem?.label, '导入 Markdown 文件…')
  dirItem?.onSelect?.()
  assert.deepEqual(log, ['importMarkdown:笔记/子目录'])

  const emptyGroups = buildMenu({ kind: 'tree-empty', folder: '笔记' }, context)
  const emptyItem = emptyGroups.flat().find(item => item.id === 'import-markdown')
  assert.equal(emptyItem?.label, '导入 Markdown 文件…')
  emptyItem?.onSelect?.()
  assert.deepEqual(log, ['importMarkdown:笔记/子目录', 'importMarkdown:笔记'])
})

test('the palette imports into the active note folder, or the root without one', () => {
  const log: string[] = []
  const t = createT('zh')
  const context = (notePath: string | undefined) => ({
    t,
    actions: menuActions(log),
    openSearch: () => undefined,
    openEdit: () => undefined,
    openReading: () => undefined,
    openSettings: () => undefined,
    openVaults: () => undefined,
    openPurStudio: () => undefined,
    closeCurrentTab: () => undefined,
    openBookmarks: () => undefined,
    notePath,
    bookmarked: false,
    toggleBookmark: () => undefined,
    editable: notePath !== undefined,
    extra: [],
  })
  const withNote = buildCommands(context('笔记/子目录/活动.md'))
  const entry = withNote.find(command => command.id === 'markdown.import')
  assert.equal(entry?.label, '导入 Markdown 文件…')
  const ids = withNote.map(command => command.id)
  assert.ok(ids.indexOf('markdown.import') > ids.indexOf('folder.new'), 'import sits beside the create entries')
  entry?.run()
  assert.deepEqual(log, ['importMarkdown:笔记/子目录'])

  const withoutNote = buildCommands(context(undefined))
  withoutNote.find(command => command.id === 'markdown.import')?.run()
  assert.deepEqual(log, ['importMarkdown:笔记/子目录', 'importMarkdown:'])
})
