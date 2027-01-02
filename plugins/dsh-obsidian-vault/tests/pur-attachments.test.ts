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
import {
  decodeImageDataUrl,
  imageExtensionOfName,
  imageStemOf,
  PUR_ATTACHMENT_DIR,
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
