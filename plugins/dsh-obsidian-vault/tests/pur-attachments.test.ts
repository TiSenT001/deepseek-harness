/**
 * Canvas attachments: content-addressed vault paths under `附件/` that Obsidian
 * can open, with readable names and collision handling.
 * @module dsh-obsidian-vault/tests/pur-attachments
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { VaultFiles } from '../src/vault/files.ts'
import { VaultIndex } from '../src/vault/index.ts'
import { relocateCanvasAttachments, trashCanvasAttachments } from '../src/vault/pur-attachment-sync.ts'
import {
  attachmentFolderFor,
  canvasFolderName,
  decodeImageDataUrl,
  imageExtensionOfName,
  imageStemOf,
  PUR_ATTACHMENT_DIR,
  rewriteAttachmentRef,
  storeVaultBytes,
  storeVaultDataUrl,
} from '../src/vault/pur-attachments.ts'

/** PNG signature plus a distinguishing byte, enough for sniffing and hashing. */
function pngBytes(seed: number): Uint8Array {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seed])
}

/** Run one test against a fresh temporary vault and clean it afterwards. */
async function withVault(run: (files: VaultFiles, root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'pur-attachments-'))
  try {
    await run(new VaultFiles(root), root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

/** Leading path component of a stored reference. */
function folderOf(reference: string): string {
  return reference.slice(0, reference.indexOf('/'))
}

test('imageStemOf strips folders, known image extensions and trailing dots', () => {
  assert.equal(imageStemOf('Pinterest/photo.JPG'), 'photo')
  assert.equal(imageStemOf('photo.tar.png'), 'photo.tar')
  assert.equal(imageStemOf('photo.jpeg'), 'photo')
  assert.equal(imageStemOf('photo.'), 'photo')
  assert.equal(imageStemOf('   '), 'image')
  assert.equal(imageStemOf('...'), 'image')
  assert.equal(imageStemOf('C:\\vault\\附件\\图.png'), '图')
  assert.equal(imageExtensionOfName('photo.JPEG'), 'jpg')
  assert.equal(imageExtensionOfName('photo.tif'), 'tiff')
  assert.equal(imageExtensionOfName('photo.unknown'), undefined)
})

test('decodeImageDataUrl accepts base64 image payloads and rejects the rest', () => {
  const png = decodeImageDataUrl('data:image/png;base64,cG5nLWJ5dGVz')
  assert.equal(png?.extension, 'png')
  assert.equal(Buffer.from(png?.bytes ?? []).toString('utf8'), 'png-bytes')

  const jpeg = decodeImageDataUrl('data:image/jpeg;charset=utf-8;base64,/9j/AA==')
  assert.equal(jpeg?.extension, 'jpg')
  assert.deepEqual(Array.from(jpeg?.bytes ?? []), [0xff, 0xd8, 0xff, 0x00])

  assert.equal(decodeImageDataUrl('https://example.com/a.png'), undefined)
  assert.equal(decodeImageDataUrl('data:image/png,raw'), undefined)
  assert.equal(decodeImageDataUrl('data:text/plain;base64,aGVsbG8='), undefined)
  assert.equal(decodeImageDataUrl('data:image/png;base64,not base64!'), undefined)
  assert.equal(decodeImageDataUrl('data:image/png;base64,'), undefined)
})

test('storing bytes writes a 附件/ path whose name reflects the content and source name', async () => {
  await withVault(async (files, root) => {
    const bytes = pngBytes(1)
    const digest = createHash('sha256').update(bytes).digest('hex')
    const reference = await storeVaultBytes(files, 'Pinterest/photo 1.PNG', bytes)
    assert.equal(reference, `${PUR_ATTACHMENT_DIR}/${digest.slice(0, 8)}-photo 1.png`)
    assert.equal(folderOf(reference ?? ''), '附件')
    assert.deepEqual(await files.readBytes(reference ?? ''), Buffer.from(bytes))
    assert.deepEqual(await readdir(join(root, PUR_ATTACHMENT_DIR)), [`${digest.slice(0, 8)}-photo 1.png`])
  })
})

test('storing the same bytes and name twice reuses the attachment', async () => {
  await withVault(async (files, root) => {
    const bytes = pngBytes(2)
    const first = await storeVaultBytes(files, 'photo.png', bytes)
    const second = await storeVaultBytes(files, 'photo.png', bytes)
    assert.equal(first, second)
    assert.equal((await readdir(join(root, PUR_ATTACHMENT_DIR))).length, 1)
  })
})

test('a colliding name holding different bytes gets a numbered suffix', async () => {
  await withVault(async (files, root) => {
    const bytes = pngBytes(4)
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 8)
    const occupied = `附件/${digest}-photo.png`
    await files.writeBytes(occupied, pngBytes(3))
    const second = await storeVaultBytes(files, 'photo.png', bytes)
    const again = await storeVaultBytes(files, 'photo.png', bytes)
    assert.equal(second, `附件/${digest}-photo-2.png`)
    assert.equal(second, again, 'the colliding bytes should reuse the suffixed name')
    const names = await readdir(join(root, PUR_ATTACHMENT_DIR))
    assert.equal(names.length, 2)
    assert.notDeepEqual(await files.readBytes(occupied), await files.readBytes(second ?? ''))
  })
})

test('the sniffed format wins over a misleading file name', async () => {
  await withVault(async (files) => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
    const reference = await storeVaultBytes(files, 'mislabelled.png', jpeg)
    assert.match(reference ?? '', /-mislabelled\.jpg$/)
    assert.deepEqual(await files.readBytes(reference ?? ''), Buffer.from(jpeg))
  })
})

test('the source extension is a fallback when the bytes carry no signature', async () => {
  await withVault(async (files) => {
    const reference = await storeVaultBytes(files, 'diagram.svg', Uint8Array.from([1, 2, 3]))
    assert.match(reference ?? '', /-diagram\.svg$/)
    assert.equal(await storeVaultBytes(files, 'no-extension', Uint8Array.from([1, 2, 3])), undefined)
    assert.equal(await storeVaultBytes(files, 'empty.png', new Uint8Array()), undefined)
  })
})

test('illegal path and file-name characters are sanitized in the attachment name', async () => {
  await withVault(async (files) => {
    const reference = await storeVaultBytes(files, 'a/b:c?d.png', pngBytes(5))
    assert.ok(reference !== undefined)
    assert.equal(folderOf(reference), '附件')
    assert.match(reference, /^附件\/[0-9a-f]{8}-b_c_d\.png$/)
  })
})

test('a data URL lands under 附件/ with bytes that match the payload', async () => {
  await withVault(async (files) => {
    const dataUrl = 'data:image/png;base64,cG5nLWJ5dGVz'
    const reference = await storeVaultDataUrl(files, '图.png', dataUrl)
    assert.ok(reference !== undefined)
    assert.equal(folderOf(reference), '附件')
    assert.match(reference, /^附件\/[0-9a-f]{8}-图\.png$/)
    assert.equal((await files.readBytes(reference)).toString('utf8'), 'png-bytes')
    assert.equal(await storeVaultDataUrl(files, '图.png', 'data:text/plain;base64,aGVsbG8='), undefined)
    assert.equal(await storeVaultDataUrl(files, '图.png', 'https://example.com/a.png'), undefined)
  })
})

test('SVG markup is stored with an svg extension', async () => {
  await withVault(async (files) => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>', 'utf8')
    const reference = await storeVaultBytes(files, 'logo', svg)
    assert.match(reference ?? '', /-logo\.svg$/)
    assert.deepEqual(await files.readBytes(reference ?? ''), svg)
  })
})

test('a canvas folder is the sanitized canvas stem under 附件/', () => {
  assert.equal(attachmentFolderFor('方案.PurStudio'), '附件/方案')
  assert.equal(attachmentFolderFor('Pur画布/Pinterest收藏1.PurStudio'), '附件/Pinterest收藏1')
  assert.equal(attachmentFolderFor('Pinterest收藏1'), '附件/Pinterest收藏1')
  assert.equal(attachmentFolderFor('a:b*c?d.PurStudio'), '附件/a_b_c_d')
  assert.equal(attachmentFolderFor('附件/方案'), '附件/方案')
  assert.equal(attachmentFolderFor(''), '附件')
  assert.equal(attachmentFolderFor('   '), '附件')
  assert.equal(canvasFolderName('...'), '')
})

test('storing bytes for a canvas writes 附件/<画布名>/<hash>-<source>', async () => {
  await withVault(async (files, root) => {
    const bytes = pngBytes(11)
    const digest = createHash('sha256').update(bytes).digest('hex')
    const reference = await storeVaultBytes(files, 'photo.png', bytes, attachmentFolderFor('Pinterest收藏1.PurStudio'))
    assert.equal(reference, `附件/Pinterest收藏1/${digest.slice(0, 8)}-photo.png`)
    assert.deepEqual(await readdir(join(root, '附件', 'Pinterest收藏1')), [`${digest.slice(0, 8)}-photo.png`])
  })
})

test('a canvas data URL store creates the canvas folder on first use', async () => {
  await withVault(async (files, root) => {
    const reference = await storeVaultDataUrl(files, '图.png', 'data:image/png;base64,cG5nLWJ5dGVz', '附件/方案')
    assert.ok(reference !== undefined)
    assert.match(reference, /^附件\/方案\/[0-9a-f]{8}-图\.png$/)
    assert.equal((await readdir(join(root, '附件', '方案'))).length, 1)
  })
})

test('a folder argument cannot escape the vault root and falls back to 附件/', async () => {
  await withVault(async (files, root) => {
    const reference = await storeVaultBytes(files, 'photo.png', pngBytes(12), '../outside')
    assert.ok(reference !== undefined)
    assert.equal(folderOf(reference), '附件')
    assert.equal((await readdir(root)).includes('outside'), false)
  })
})

test('rewriting an attachment reference only touches the old canvas folder', () => {
  const renames = new Map([['b.png', 'b-2.png']])
  assert.deepEqual(rewriteAttachmentRef('附件/旧/a.png', '附件/旧', '附件/新', renames), { value: '附件/新/a.png', changed: true })
  assert.deepEqual(rewriteAttachmentRef('附件/旧/b.png', '附件/旧', '附件/新', renames), { value: '附件/新/b-2.png', changed: true })
  assert.deepEqual(rewriteAttachmentRef('附件/其他/a.png', '附件/旧', '附件/新', renames), { value: '附件/其他/a.png', changed: false })
  assert.deepEqual(rewriteAttachmentRef('附件/a.png', '附件/旧', '附件/新', renames), { value: '附件/a.png', changed: false })
  assert.deepEqual(rewriteAttachmentRef('data:image/png;base64,AA', '附件/旧', '附件/新', renames), { value: 'data:image/png;base64,AA', changed: false })
})

/** Write one canvas document with the given elements. */
async function writeCanvas(files: VaultFiles, path: string, elements: readonly unknown[]): Promise<void> {
  const slash = path.lastIndexOf('/')
  if (slash > 0) await files.mkdir(path.slice(0, slash))
  await files.writeText(path, JSON.stringify({ elements, viewState: { offsetX: 0, offsetY: 0, scale: 1 } }, null, 2))
}

/** Read one canvas document back. */
async function readCanvas(files: VaultFiles, path: string): Promise<{ elements: Array<Record<string, unknown>> }> {
  return JSON.parse(await files.readText(path)) as { elements: Array<Record<string, unknown>> }
}

/** A vault index over a fresh temporary root, refreshed once. */
async function withIndex(run: (vault: VaultIndex, files: VaultFiles, root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'pur-sync-'))
  const files = new VaultFiles(root)
  try {
    const vault = new VaultIndex(new (await import('./helpers/node-fs.ts')).NodeFs(root), {
      ignore: ['.obsidian'], maxFileBytes: 1024 * 1024, maxIndexBytes: 1024 * 1024, maxDepth: 6, root,
    })
    await vault.refresh()
    await run(vault, files, root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('renaming a canvas moves its attachment folder and rewrites original and thumb', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/旧名.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/旧名/01234567-a.png', thumb: '附件/旧名/89abcdef-a-thumb.png' },
      { id: 'g1', type: 'group', x: 0, y: 0, w: 10, h: 10, children: [
        { id: 'i2', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/其他/x.png' },
      ] },
    ])
    await files.writeBytes('附件/旧名/01234567-a.png', pngBytes(31))
    await files.writeBytes('附件/旧名/89abcdef-a-thumb.png', pngBytes(32))
    await vault.refresh()
    await vault.rename('Pur画布/旧名.PurStudio', '新名.PurStudio')
    assert.equal(await files.exists('附件/旧名'), false)
    assert.deepEqual(await readdir(join(root, '附件', '新名')), ['01234567-a.png', '89abcdef-a-thumb.png'])
    const [image, group] = (await readCanvas(files, 'Pur画布/新名.PurStudio')).elements
    assert.equal(image?.original, '附件/新名/01234567-a.png')
    assert.equal(image?.thumb, '附件/新名/89abcdef-a-thumb.png')
    const nested = (group as { children: Array<Record<string, unknown>> } | undefined)?.children[0]
    assert.equal(nested?.original, '附件/其他/x.png', 'a reference outside the old canvas folder stays untouched')
  })
})

test('renaming a canvas to a name whose folder exists merges without overwriting', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/甲.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/甲/01234567-a.png' },
      { id: 'i2', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/甲/11111111-b.png' },
    ])
    await files.writeBytes('附件/甲/01234567-a.png', pngBytes(41))
    await files.writeBytes('附件/甲/11111111-b.png', pngBytes(42))
    await files.writeBytes('附件/乙/01234567-a.png', pngBytes(43))
    await vault.refresh()
    await vault.rename('Pur画布/甲.PurStudio', '乙.PurStudio')
    assert.equal(await files.exists('附件/甲'), false)
    const names = (await readdir(join(root, '附件', '乙'))).sort()
    assert.deepEqual(names, ['01234567-a-2.png', '01234567-a.png', '11111111-b.png'])
    // The existing file is the one that was already there, not the moved one.
    assert.deepEqual(await files.readBytes('附件/乙/01234567-a.png'), Buffer.from(pngBytes(43)))
    assert.deepEqual(await files.readBytes('附件/乙/01234567-a-2.png'), Buffer.from(pngBytes(41)))
    const [first, second] = (await readCanvas(files, 'Pur画布/乙.PurStudio')).elements
    assert.equal(first?.original, '附件/乙/01234567-a-2.png')
    assert.equal(second?.original, '附件/乙/11111111-b.png')
  })
})

test('moving a canvas to another folder keeps its attachment folder named after the canvas', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/移动.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/移动/01234567-a.png' },
    ])
    await files.writeBytes('附件/移动/01234567-a.png', pngBytes(51))
    await vault.makeFolder('归档')
    await vault.refresh()
    await vault.move('Pur画布/移动.PurStudio', '归档/移动.PurStudio')
    assert.equal(await files.exists('附件/移动'), true, 'the folder stays while the stem is unchanged')
    const [image] = (await readCanvas(files, '归档/移动.PurStudio')).elements
    assert.equal(image?.original, '附件/移动/01234567-a.png')
    assert.deepEqual(await readdir(join(root, '附件', '移动')), ['01234567-a.png'])
  })
})

test('moving a canvas under a new stem moves and rewrites its attachment folder', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/旧.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/旧/01234567-a.png' },
    ])
    await files.writeBytes('附件/旧/01234567-a.png', pngBytes(52))
    await vault.makeFolder('归档')
    await vault.refresh()
    await vault.move('Pur画布/旧.PurStudio', '归档/新.PurStudio')
    assert.equal(await files.exists('附件/旧'), false)
    assert.deepEqual(await readdir(join(root, '附件', '新')), ['01234567-a.png'])
    const [image] = (await readCanvas(files, '归档/新.PurStudio')).elements
    assert.equal(image?.original, '附件/新/01234567-a.png')
  })
})

test('deleting a canvas moves its attachment folder into .trash', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/删除.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/删除/01234567-a.png' },
    ])
    await files.writeBytes('附件/删除/01234567-a.png', pngBytes(61))
    await vault.refresh()
    const trashed = await vault.remove('Pur画布/删除.PurStudio')
    assert.match(trashed, /^\.trash\//)
    assert.equal(await files.exists('附件/删除'), false)
    const trash = await readdir(join(root, '.trash'))
    assert.equal(trash.some(name => name.endsWith('-删除')), true, `attachment folder missing from .trash: ${trash.join(', ')}`)
    assert.equal(trash.some(name => name.endsWith('-删除.PurStudio')), true)
  })
})

test('renaming a canvas whose pictures still sit in 附件/ root leaves those references readable', async () => {
  await withIndex(async (vault, files, root) => {
    await writeCanvas(files, 'Pur画布/旧版.PurStudio', [
      { id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, original: '附件/01234567-旧图.png' },
    ])
    await files.writeBytes('附件/01234567-旧图.png', pngBytes(71))
    await vault.refresh()
    await vault.rename('Pur画布/旧版.PurStudio', '新版.PurStudio')
    assert.equal(await files.exists('附件/新版'), true, 'the renamed canvas gets its own attachment folder')
    const [image] = (await readCanvas(files, 'Pur画布/新版.PurStudio')).elements
    assert.equal(image?.original, '附件/01234567-旧图.png', 'root references are not migration targets')
  })
})

test('relocateCanvasAttachments and trashCanvasAttachments ignore non-canvas paths', async () => {
  await withVault(async (files, root) => {
    await files.writeText('笔记.md', 'hello')
    await files.mkdir('附件/笔记')
    assert.deepEqual(await relocateCanvasAttachments(files, '笔记.md', '改名.md'), { changed: false, folder: undefined, rewritten: false })
    assert.equal(await trashCanvasAttachments(files, '笔记.md'), undefined)
    assert.equal(await files.exists('附件/笔记'), true)
    assert.equal(await trashCanvasAttachments(files, 'Pur画布/不存在.PurStudio'), undefined)
    void root
  })
})
