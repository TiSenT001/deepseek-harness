/**
 * Explorer tree helpers: the notes-only switch keeps Markdown notes and Pur
 * canvas documents while hiding other attachments.
 * @module dsh-obsidian-vault/tests/explorer-model
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pruneToNotes } from '../src/client/ui/explorer/model.ts'
import type { TreeNodeDto } from '../src/protocol.ts'

/** Tree mixing notes, canvas files, attachments and folders that become empty. */
const TREE: readonly TreeNodeDto[] = [
  {
    name: 'notes',
    path: 'notes',
    kind: 'dir',
    children: [
      { name: 'a.md', path: 'notes/a.md', kind: 'file' },
      { name: 'b.markdown', path: 'notes/b.markdown', kind: 'file' },
      { name: 'c.mdown', path: 'notes/c.mdown', kind: 'file' },
      { name: 'Board.PurStudio', path: 'notes/Board.PurStudio', kind: 'file' },
      { name: 'Sketch.CANVAS', path: 'notes/Sketch.CANVAS', kind: 'file' },
      { name: 'picture.png', path: 'notes/picture.png', kind: 'file' },
      { name: 'script.ts', path: 'notes/script.ts', kind: 'file' },
      {
        name: 'sub',
        path: 'notes/sub',
        kind: 'dir',
        children: [
          { name: 'nested.purstudio', path: 'notes/sub/nested.purstudio', kind: 'file' },
          { name: 'data.json', path: 'notes/sub/data.json', kind: 'file' },
        ],
      },
      {
        name: 'attachments',
        path: 'notes/attachments',
        kind: 'dir',
        children: [{ name: 'only.png', path: 'notes/attachments/only.png', kind: 'file' }],
      },
    ],
  },
  { name: 'root.PurStudio', path: 'root.PurStudio', kind: 'file' },
  { name: 'README.MD', path: 'README.MD', kind: 'file' },
  { name: 'root.png', path: 'root.png', kind: 'file' },
]

test('pruneToNotes keeps Markdown notes and Pur canvases only', () => {
  const pruned = pruneToNotes(TREE)
  assert.deepEqual(pruned.map(node => node.name), ['notes', 'root.PurStudio', 'README.MD'])
  const notes = pruned[0]
  assert.ok(notes?.children !== undefined)
  assert.deepEqual(notes.children.map(node => node.name), ['a.md', 'b.markdown', 'c.mdown', 'Board.PurStudio', 'Sketch.CANVAS', 'sub'])
  const sub = notes.children.find(node => node.name === 'sub')
  assert.deepEqual(sub?.children?.map(node => node.name), ['nested.purstudio'])
  // A folder left with only attachments disappears from the pruned tree.
  assert.equal(notes.children.some(node => node.name === 'attachments'), false)
})

test('pruneToNotes leaves the input tree untouched', () => {
  const before = JSON.stringify(TREE)
  pruneToNotes(TREE)
  assert.equal(JSON.stringify(TREE), before)
})
