/**
 * Reverse lookup for notes embedding canvas pictures, including references
 * written before content-addressed attachments and legacy assets moved.
 * @module dsh-obsidian-vault/tests/pur-embedders
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { VaultIndex } from '../src/vault/index.ts'
import { findEmbeddingNotes } from '../src/vault/pur-embedders.ts'
import { NodeFs } from './helpers/node-fs.ts'

let root: string
let vault: VaultIndex

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'pur-embedders-'))
  const notes: Readonly<Record<string, string>> = {
    'old-name.md': '![photo](https://pur.studio/Board/photo.jpg)\n',
    'new-name.md': '![photo](https://pur.studio/Board/0123abcd-photo.jpg)\n',
    'old-jpeg.md': '![photo](https://pur.studio/Board/photo.jpeg)\n',
    'old-asset.md': '![asset](https://pur.studio/Board/pur-asset%3A0123456789abcdef.png)\n',
    'new-asset.md': '![asset](https://pur.studio/Board/abcdef01-0123456789abcdef.png)\n',
    'chinese.md': '![图](https://pur.studio/%E7%94%BB%E6%9D%BF/%E6%97%A7%E5%9B%BE.jpeg)\n',
  }
  for (const [name, content] of Object.entries(notes)) await writeFile(join(root, name), content, 'utf8')
  vault = new VaultIndex(new NodeFs(root), {
    root,
    ignore: ['.obsidian'],
    maxFileBytes: 1024 * 1024,
    maxIndexBytes: 1024 * 1024,
    maxDepth: 6,
  })
  await vault.refresh()
})

after(async () => {
  await rm(root, { recursive: true, force: true })
})

test('finds notes written with the old source name and the hash-prefixed name', async () => {
  const notes = await findEmbeddingNotes(vault, 'Board', '0123abcd-photo.jpg')
  assert.deepEqual([...notes].sort(), ['new-name.md', 'old-jpeg.md', 'old-name.md'])
})

test('finds notes written with a legacy pur-asset reference and its migrated name', async () => {
  const notes = await findEmbeddingNotes(vault, 'Board', 'abcdef01-0123456789abcdef.png')
  assert.deepEqual([...notes].sort(), ['new-asset.md', 'old-asset.md'])
})

test('finds notes with URL-encoded Chinese canvas and image names', async () => {
  const notes = await findEmbeddingNotes(vault, '画板', '0123abcd-旧图.jpeg')
  assert.deepEqual(notes, ['chinese.md'])
})

test('returns nothing when no note embeds the picture', async () => {
  assert.deepEqual(await findEmbeddingNotes(vault, 'Board', '0123abcd-missing.jpg'), [])
})
