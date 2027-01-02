import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { imagePathCandidates, resolvePurImage, type PurFileReader } from '../src/vault/pur-image.ts'
import { readdirSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readPurImage, storePurImage } from '../src/vault/pur-store.ts'
import { externalizeCanvas, type PurDocumentStore, type PurImageMigrator } from '../src/vault/pur-externalize.ts'
import { VaultFiles } from '../src/vault/files.ts'
import { storeVaultBytes } from '../src/vault/pur-attachments.ts'
import { MemFs } from './helpers/memfs.ts'

const ROOT = 'C:/vault'

const DATA_URL = 'data:image/png;base64,cG5nLWJ5dGVz'

function canvasDocument(elements: unknown[]): string {
  return JSON.stringify({ elements, viewState: { offsetX: 0, offsetY: 0, scale: 1 } }, undefined, 2)
}

let fs: MemFs
let reader: PurFileReader

beforeEach(() => {
  fs = new MemFs(ROOT)
  fs.write(`${ROOT}/Pur画布/方案.PurStudio`, canvasDocument([
    {
      id: 'g1',
      type: 'group',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      children: [{ id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/pic.png', dataURL: DATA_URL }],
    },
    { id: 'i2', type: 'image', x: 20, y: 20, w: 10, h: 10, original: '附件/磁盘.png' },
  ]))
  fs.write(`${ROOT}/附件/磁盘.png`, 'disk-bytes')
  const target = (path: string): { targetKey: string; displayPath: string } => ({
    targetKey: `${ROOT}/${path}`,
    displayPath: `${ROOT}/${path}`,
  })
  reader = {
    readText: async (path) => {
      try {
        return await fs.readText(target(path))
      } catch {
        return undefined
      }
    },
    readBytes: async (path) => {
      try {
        return await fs.readBytes(target(path), undefined, 1024 * 1024)
      } catch {
        return undefined
      }
    },
  }
})

test('resolves an inline data URL nested inside a group', async () => {
  const image = await resolvePurImage(reader, '方案', 'pic.png')
  assert.notEqual(image, undefined)
  assert.equal(image?.contentType, 'image/png')
  assert.equal(image?.bytes.toString('utf8'), 'png-bytes')
})

test('resolves an image whose bytes live on disk', async () => {
  const image = await resolvePurImage(reader, '方案.PurStudio', '磁盘.png')
  assert.equal(image?.contentType, 'image/png')
  assert.equal(image?.bytes.toString('utf8'), 'disk-bytes')
})

test('reports a missing canvas and a missing image as undefined', async () => {
  assert.equal(await resolvePurImage(reader, '没有这个', 'pic.png'), undefined)
  assert.equal(await resolvePurImage(reader, '方案', 'missing.png'), undefined)
})

test('finds a canvas by name when it lives in a subfolder', async () => {
  // The exported notes name the bucket, not a path; the canvas that holds those
  // images can sit anywhere (Pur画布/附件图库/附件图管理.PurStudio).
  const nested = 'Pur画布/附件图库/附件图库.PurStudio'
  fs.write(`${ROOT}/${nested}`, JSON.stringify({
    elements: [{ id: 'i9', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/深图.png', dataURL: DATA_URL }],
    viewState: { offsetX: 0, offsetY: 0, scale: 1 },
  }))
  const locating: PurFileReader = {
    ...reader,
    locate: (name) => (name === '附件图库.PurStudio' ? nested : undefined),
  }
  const image = await resolvePurImage(locating, '附件图库', '深图.png')
  assert.equal(image?.contentType, 'image/png')
  assert.equal(image?.bytes.toString('utf8'), 'png-bytes')
})

test('resolves old note references by source name after attachments gain a hash prefix', async () => {
  fs.write(`${ROOT}/附件/01234567-旧图.png`, 'vault-bytes')
  fs.write(`${ROOT}/Pur画布/旧.PurStudio`, canvasDocument([
    { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/01234567-旧图.png' },
  ]))
  const old = await resolvePurImage(reader, '旧', '旧图.png')
  assert.equal(old?.bytes.toString('utf8'), 'vault-bytes')
  const current = await resolvePurImage(reader, '旧', '01234567-旧图.png')
  assert.equal(current?.bytes.toString('utf8'), 'vault-bytes')
})

test('resolves an old .jpeg note reference against a canonicalized .jpg attachment', async () => {
  fs.write(`${ROOT}/附件/abc12345-剧照.jpg`, 'jpeg-bytes')
  fs.write(`${ROOT}/Pur画布/扩展名.PurStudio`, canvasDocument([
    { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/abc12345-剧照.jpg' },
  ]))
  const old = await resolvePurImage(reader, '扩展名', '剧照.jpeg')
  assert.equal(old?.bytes.toString('utf8'), 'jpeg-bytes')
  assert.equal(old?.contentType, 'image/jpeg')
})

test('resolves old pur-asset note references after legacy assets move to 附件/', async () => {
  const legacyId = '0123456789abcdef.png'
  fs.write(`${ROOT}/附件/abcdef01-${legacyId}`, 'legacy-bytes')
  fs.write(`${ROOT}/Pur画布/旧资产.PurStudio`, canvasDocument([
    { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: `附件/abcdef01-${legacyId}` },
  ]))
  const old = await resolvePurImage(reader, '旧资产', `pur-asset:${legacyId}`)
  assert.equal(old?.bytes.toString('utf8'), 'legacy-bytes')
  const current = await resolvePurImage(reader, '旧资产', `abcdef01-${legacyId}`)
  assert.equal(current?.bytes.toString('utf8'), 'legacy-bytes')
})

test('resolves a picture stored in the canvas\' own 附件/<画布名>/ folder', async () => {
  fs.write(`${ROOT}/附件/方案/01234567-图.png`, 'canvas-bytes')
  fs.write(`${ROOT}/Pur画布/方案.PurStudio`, canvasDocument([
    { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/方案/01234567-图.png' },
  ]))
  const byName = await resolvePurImage(reader, '方案', '01234567-图.png')
  assert.equal(byName?.bytes.toString('utf8'), 'canvas-bytes')
  assert.equal(byName?.contentType, 'image/png')
  // A source-name reference from an exported note reaches the same file.
  const bySource = await resolvePurImage(reader, '方案', '图.png')
  assert.equal(bySource?.bytes.toString('utf8'), 'canvas-bytes')
})

test('a legacy 附件/<file> reference resolves inside the canvas folder after a rename', async () => {
  fs.write(`${ROOT}/附件/新名/01234567-旧图.png`, 'renamed-bytes')
  fs.write(`${ROOT}/Pur画布/新名.PurStudio`, canvasDocument([
    { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/01234567-旧图.png' },
  ]))
  const image = await resolvePurImage(reader, '新名', '01234567-旧图.png')
  assert.equal(image?.bytes.toString('utf8'), 'renamed-bytes')
})

test('candidate order tries the canvas folder before the 附件/ root', () => {
  assert.deepEqual(imagePathCandidates('01234567-a.png', '附件/方案'), [
    '01234567-a.png',
    '附件/方案/01234567-a.png',
    'Pur画布/01234567-a.png',
    'Pur画布/附件/01234567-a.png',
    '附件/01234567-a.png',
  ])
  assert.deepEqual(imagePathCandidates('附件/01234567-a.png', '附件/方案'), [
    '附件/01234567-a.png',
    '附件/方案/01234567-a.png',
    'Pur画布/附件/01234567-a.png',
  ])
  assert.equal(imagePathCandidates('附件/方案/01234567-a.png', '附件/方案')[0], '附件/方案/01234567-a.png')
})

test('storing the same bytes twice yields one asset id', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pur-assets-'))
  const first = await storePurImage(folder, 'a b.png', 'data:image/png;base64,cG5nLWJ5dGVz')
  const second = await storePurImage(folder, 'other name.png', 'data:image/png;base64,cG5nLWJ5dGVz')
  assert.equal(first, second)
  assert.match(first ?? '', /^[0-9a-f]{16}\.png$/)
  assert.equal(readdirSync(folder).length, 1)

  const third = await storePurImage(folder, 'a b.png', 'data:image/png;base64,ZGlmZmVyZW50')
  assert.notEqual(third, first)
  assert.equal(readdirSync(folder).length, 2)

  const bytes = await readPurImage(folder, first ?? '')
  assert.equal(bytes?.toString('utf8'), 'png-bytes')
  assert.equal(await readPurImage(folder, '../escape.png'), undefined)
  await rm(folder, { recursive: true, force: true })
})

test('a payload that is not a base64 data URL is rejected', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pur-assets-'))
  assert.equal(await storePurImage(folder, 'x.png', 'https://example.com/x.png'), undefined)
  await rm(folder, { recursive: true, force: true })
})

/** Document access and image migrator over a fresh temporary vault with legacy assets. */
async function migrationFixture(): Promise<{
  root: string
  assets: string
  files: VaultFiles
  store: PurDocumentStore
  migrator: PurImageMigrator
  cleanup: () => Promise<void>
}> {
  const root = await mkdtemp(join(tmpdir(), 'pur-vault-'))
  const assets = await mkdtemp(join(tmpdir(), 'pur-legacy-'))
  const files = new VaultFiles(root)
  return {
    root,
    assets,
    files,
    store: {
      readText: candidate => files.readText(candidate).catch(() => undefined),
      writeText: (candidate, text) => files.writeText(candidate, text),
      exists: candidate => files.exists(candidate),
    },
    migrator: {
      store: (name, bytes) => storeVaultBytes(files, name, bytes),
      readLegacyAsset: id => readPurImage(assets, id),
    },
    cleanup: async () => {
      await rm(root, { recursive: true, force: true })
      await rm(assets, { recursive: true, force: true })
    },
  }
}

/** Base64 data URL for arbitrary image bytes. */
function dataUrlOf(bytes: Uint8Array, mime = 'image/png'): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

/** Store one legacy plugin asset and return its id. */
async function storeLegacyAsset(folder: string, name: string, bytes: Uint8Array): Promise<string> {
  return (await storePurImage(folder, name, dataUrlOf(bytes))) ?? ''
}

test('externalizing a canvas moves inline images and thumbnails into 附件/', async () => {
  const fixture = await migrationFixture()
  const { files, migrator, store, root } = fixture
  const path = 'Pur画布/外部化.PurStudio'
  const payload = `data:image/png;base64,${Buffer.alloc(1680, 7).toString('base64')}`
  const thumbPayload = `data:image/png;base64,${Buffer.alloc(120, 8).toString('base64')}`
  await files.writeBytes(path, Buffer.from(JSON.stringify({
    elements: [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '图.png', dataURL: payload, thumb: thumbPayload },
      { id: 'g1', type: 'group', x: 0, y: 0, w: 10, h: 10, children: [
        { id: 'i2', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '图.png', dataURL: payload },
      ] },
    ],
    viewState: { offsetX: 0, offsetY: 0, scale: 1 },
  }), 'utf8'))
  const result = await externalizeCanvas(migrator, store, path)
  assert.equal(result?.replaced, 2)
  assert.equal(result?.inline, 3)
  assert.equal(result?.assets, 0)
  assert.equal(result?.unresolved, 0)
  assert.equal(result?.backup, `${path}.bak`)
  assert.equal(await files.exists(`${path}.bak`), true)
  const after = JSON.parse(await files.readText(path))
  const images = [after.elements[0], after.elements[1].children[0]]
  for (const image of images) {
    assert.ok(String(image.original).startsWith('附件/'), `not stored in the vault: ${image.original}`)
    assert.equal(image.dataURL, undefined)
  }
  assert.ok(String(images[0].thumb).startsWith('附件/'), 'thumbnail was not stored in the vault')
  assert.equal(readdirSync(join(root, '附件')).length, 2, 'original and thumbnail should each have one file')
  assert.deepEqual(await files.readBytes(images[0].original), Buffer.alloc(1680, 7))
  assert.deepEqual(await files.readBytes(images[0].thumb), Buffer.alloc(120, 8))
  assert.ok((result?.after ?? 0) < (result?.before ?? 0), 'document did not shrink')

  const again = await externalizeCanvas(migrator, store, path)
  assert.equal(again?.replaced, 0, 'second pass rewrote images again')
  assert.equal(again?.backup, '')
  await fixture.cleanup()
})

test('externalizing a canvas migrates legacy pur-asset originals and thumbnails into 附件/', async () => {
  const fixture = await migrationFixture()
  const { assets, files, migrator, store } = fixture
  const originalBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  const thumbBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6])
  const originalId = await storeLegacyAsset(assets, 'old.png', originalBytes)
  const thumbId = await storeLegacyAsset(assets, 'old-thumb.png', thumbBytes)
  const missingId = '0000000000000000.png'
  const path = 'Pur画布/旧资产.PurStudio'
  await files.writeBytes(path, Buffer.from(JSON.stringify({
    elements: [
      {
        id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10,
        original: `pur-asset:${originalId}`, thumb: `pur-asset:${thumbId}`,
      },
      { id: 'g1', type: 'group', x: 0, y: 0, w: 10, h: 10, children: [
        { id: 'i2', type: 'image', x: 0, y: 0, w: 10, h: 10, original: `pur-asset:${originalId}`, title: '参考图' },
        { id: 'i3', type: 'image', x: 0, y: 0, w: 10, h: 10, original: `pur-asset:${missingId}` },
      ] },
    ],
    viewState: { offsetX: 0, offsetY: 0, scale: 1 },
  }), 'utf8'))

  const result = await externalizeCanvas(migrator, store, path)
  assert.equal(result?.replaced, 2)
  assert.equal(result?.assets, 3)
  assert.equal(result?.inline, 0)
  assert.equal(result?.unresolved, 1)
  assert.equal(await files.exists(`${path}.bak`), true)
  const after = JSON.parse(await files.readText(path))
  const first = after.elements[0]
  const [nested, missing] = after.elements[1].children
  assert.match(first.original, /^附件\/[0-9a-f]{8}-/)
  assert.ok(first.original.endsWith(`-${originalId}`), `legacy asset id missing from ${first.original}`)
  assert.match(first.thumb, /^附件\/[0-9a-f]{8}-/)
  assert.ok(first.thumb.endsWith(`-${thumbId}`), `legacy thumb id missing from ${first.thumb}`)
  assert.equal(nested.original, first.original, 'the same legacy asset should share one attachment')
  assert.equal(missing.original, `pur-asset:${missingId}`, 'unresolvable references must stay untouched')
  assert.deepEqual(await files.readBytes(first.original), Buffer.from(originalBytes))
  assert.deepEqual(await files.readBytes(first.thumb), Buffer.from(thumbBytes))

  const again = await externalizeCanvas(migrator, store, path)
  assert.equal(again?.replaced, 0)
  assert.equal(again?.unresolved, 1)
  assert.equal(again?.backup, '')
  await fixture.cleanup()
})

test('externalizing keeps an older backup when one already exists', async () => {
  const fixture = await migrationFixture()
  const { files, migrator, store } = fixture
  const path = 'Pur画布/备份.PurStudio'
  const payload = dataUrlOf(Buffer.alloc(64, 9))
  await files.writeBytes(path, Buffer.from(JSON.stringify({
    elements: [{ id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '图.png', dataURL: payload }],
    viewState: { offsetX: 0, offsetY: 0, scale: 1 },
  }), 'utf8'))
  await writeFile(join(fixture.root, path.replace(/\//g, '/') + '.bak'), 'older backup', 'utf8')
  const result = await externalizeCanvas(migrator, store, path)
  assert.equal(result?.replaced, 1)
  assert.equal(result?.backup, `${path}.bak2`)
  assert.equal(await files.readText(`${path}.bak`), 'older backup')
  assert.notEqual(await files.readText(`${path}.bak2`), 'older backup')
  await fixture.cleanup()
})
