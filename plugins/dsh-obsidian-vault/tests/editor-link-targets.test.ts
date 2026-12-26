/**
 * Link and image target resolution: vault assets, Pur image URLs, note index
 * parity with the reading view, and path heuristics without an index.
 * @module dsh-obsidian-vault/tests/editor-link-targets
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeLinkTarget,
  resolveMarkdownHref,
  resolveMarkdownImageUrl,
  resolveWikiImageUrl,
  resolveWikiTarget,
} from '../src/client/ui/editor/live/link-targets.ts'
import type { NoteLinkDto } from '../src/protocol.ts'

const ORIGIN = 'https://gui.test'

test('normalizeLinkTarget trims slashes, backslashes, .md, and case', () => {
  assert.equal(normalizeLinkTarget(' /Folder\\Note.MD '), 'folder/note')
  assert.equal(normalizeLinkTarget('Note'), 'note')
})

test('external and data image URLs pass through', () => {
  assert.equal(resolveMarkdownImageUrl('https://cdn.test/a.png', 'a.md', ORIGIN), 'https://cdn.test/a.png')
  assert.equal(resolveMarkdownImageUrl('data:image/png;base64,AAAA', 'a.md', ORIGIN), 'data:image/png;base64,AAAA')
})

test('pur.studio image references map to the canvas image route', () => {
  assert.equal(
    resolveMarkdownImageUrl('https://pur.studio/Pur%E7%94%BB%E5%B8%83/pic.png', 'a.md', ORIGIN),
    `${ORIGIN}/obsidian/api/pur/image?canvas=Pur%E7%94%BB%E5%B8%83&file=pic.png`,
  )
})

test('vault image paths become asset URLs, resolving ./ and ../ from the note folder', () => {
  assert.equal(
    resolveMarkdownImageUrl('assets/a.png', 'notes/current.md', ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=assets%2Fa.png`,
  )
  assert.equal(
    resolveMarkdownImageUrl('./img.png', 'notes/sub/current.md', ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=notes%2Fsub%2Fimg.png`,
  )
  assert.equal(
    resolveMarkdownImageUrl('../img.png', 'notes/sub/current.md', ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=notes%2Fimg.png`,
  )
  assert.equal(
    resolveMarkdownImageUrl('/root.png', 'notes/current.md', ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=root.png`,
  )
})

test('wikilink image embeds use the resolved note path when the index knows it', () => {
  const links: NoteLinkDto[] = [
    { raw: '![[img.png]]', target: 'img.png', embed: true, line: 1, status: 'resolved', path: '附件/img.png' },
  ]
  assert.equal(
    resolveWikiImageUrl('img.png', { notePath: 'notes/a.md', links }, ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=%E9%99%84%E4%BB%B6%2Fimg.png`,
  )
})

test('wikilink image embeds without an index fall back to note-folder or root paths', () => {
  assert.equal(
    resolveWikiImageUrl('pics/a.png', { notePath: 'notes/a.md' }, ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=pics%2Fa.png`,
  )
  assert.equal(
    resolveWikiImageUrl('a.png', { notePath: 'notes/a.md' }, ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=notes%2Fa.png`,
  )
  assert.equal(
    resolveWikiImageUrl('a.png', { notePath: 'a.md' }, ORIGIN),
    `${ORIGIN}/obsidian/api/asset?path=a.png`,
  )
})

test('resolved and ambiguous wikilinks open the indexed path', () => {
  const links: NoteLinkDto[] = [
    { raw: '[[Known]]', target: 'Known', embed: false, line: 1, status: 'resolved', path: 'folder/known.md' },
    { raw: '[[Either]]', target: 'Either', embed: false, line: 1, status: 'ambiguous', path: 'a/either.md', candidates: ['a/either.md', 'b/either.md'] },
    { raw: '[[Missing]]', target: 'Missing', embed: false, line: 1, status: 'unresolved' },
  ]
  const context = { notePath: 'notes/current.md', links }
  assert.deepEqual(resolveWikiTarget('Known', 'Section', undefined, context), {
    kind: 'open',
    path: 'folder/known.md',
    anchor: 'Section',
  })
  assert.deepEqual(resolveWikiTarget('Either', undefined, undefined, context), {
    kind: 'open',
    path: 'a/either.md',
    ambiguous: true,
  })
  assert.deepEqual(resolveWikiTarget('Missing', undefined, undefined, context), { kind: 'new', target: 'Missing' })
  assert.deepEqual(resolveWikiTarget('BrandNew', undefined, undefined, context), { kind: 'new', target: 'BrandNew' })
  assert.deepEqual(resolveWikiTarget('', 'Here', undefined, context), {
    kind: 'open',
    path: 'notes/current.md',
    anchor: 'Here',
  })
  assert.deepEqual(resolveWikiTarget('', undefined, 'block-1', context), {
    kind: 'open',
    path: 'notes/current.md',
    anchor: '^block-1',
  })
})

test('without an index, path-shaped targets open and bare names create', () => {
  const context = { notePath: 'notes/current.md' }
  assert.deepEqual(resolveWikiTarget('folder/note', undefined, undefined, context), {
    kind: 'open',
    path: 'folder/note.md',
  })
  assert.deepEqual(resolveWikiTarget('note.md', undefined, undefined, context), {
    kind: 'open',
    path: 'note.md',
  })
  assert.deepEqual(resolveWikiTarget('NewNote', undefined, undefined, context), { kind: 'new', target: 'NewNote' })
})

test('markdown link hrefs distinguish external, anchors, notes, and assets', () => {
  const context = { notePath: 'notes/current.md' }
  assert.deepEqual(resolveMarkdownHref('https://x.dev', context), { kind: 'external', href: 'https://x.dev' })
  assert.deepEqual(resolveMarkdownHref('mailto:a@b.test', context), { kind: 'external', href: 'mailto:a@b.test' })
  assert.deepEqual(resolveMarkdownHref('#Heading', context), { kind: 'open', path: 'notes/current.md', anchor: 'Heading' })
  assert.deepEqual(resolveMarkdownHref('other.md#Part', context), { kind: 'open', path: 'other.md', anchor: 'Part' })
  assert.deepEqual(resolveMarkdownHref('./other.md', context), { kind: 'open', path: 'notes/other.md' })
  const asset = resolveMarkdownHref('images/a.png', context)
  assert.equal(asset?.kind, 'external')
  assert.equal(asset?.kind === 'external' ? asset.href : '', '/obsidian/api/asset?path=images%2Fa.png')
  assert.equal(resolveMarkdownHref('', context), undefined)
})
