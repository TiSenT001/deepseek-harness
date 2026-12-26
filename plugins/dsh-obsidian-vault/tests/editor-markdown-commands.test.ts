/**
 * Toolbar and shortcut formatting operations: wrapped markers toggle, line
 * prefixes convert between list kinds, and selections map through edits.
 * @module dsh-obsidian-vault/tests/editor-markdown-commands
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatDocument,
  headingLevelAt,
  selectedLineSegments,
  setHeadingLevel,
} from '../src/client/ui/editor/live/markdown-commands.ts'

test('bold wraps the selection, inserts an empty pair, and toggles back off', () => {
  const wrapped = formatDocument('hello world', 6, 11, 'bold')
  assert.equal(wrapped.text, 'hello **world**')
  assert.deepEqual([wrapped.start, wrapped.end], [8, 13])

  const empty = formatDocument('hi', 1, 1, 'bold')
  assert.equal(empty.text, 'h****i')
  assert.deepEqual([empty.start, empty.end], [3, 3])

  const unwrapped = formatDocument('hello **world**', 8, 13, 'bold')
  assert.equal(unwrapped.text, 'hello world')
  assert.deepEqual([unwrapped.start, unwrapped.end], [6, 11])

  const selectedWrap = formatDocument('**bold**', 0, 8, 'bold')
  assert.equal(selectedWrap.text, 'bold')
})

test('italic, strikethrough, and inline code use their own markers', () => {
  assert.equal(formatDocument('text', 0, 4, 'italic').text, '*text*')
  assert.equal(formatDocument('text', 0, 4, 'strikethrough').text, '~~text~~')
  assert.equal(formatDocument('text', 0, 4, 'inline-code').text, '`text`')
  assert.equal(formatDocument('*text*', 1, 5, 'italic').text, 'text')
})

test('link and wikilink wrap and unwrap', () => {
  const link = formatDocument('docs', 0, 4, 'link')
  assert.equal(link.text, '[docs]()')
  assert.deepEqual([link.start, link.end], [1, 5])
  assert.equal(formatDocument('see [docs](https://x.dev) here', 5, 9, 'link').text, 'see docs here')

  const wiki = formatDocument('note', 0, 4, 'wikilink')
  assert.equal(wiki.text, '[[note]]')
  assert.deepEqual([wiki.start, wiki.end], [2, 6])
  assert.equal(formatDocument('[[note|alias]]', 0, 14, 'wikilink').text, 'note|alias')
})

test('unordered list adds and removes bullets across lines', () => {
  const on = formatDocument('one\ntwo', 0, 7, 'unordered-list')
  assert.equal(on.text, '- one\n- two')
  assert.equal(on.start, 2)
  const off = formatDocument(on.text, 0, on.text.length, 'unordered-list')
  assert.equal(off.text, 'one\ntwo')

  const converted = formatDocument('- one\n2. two', 0, 12, 'unordered-list')
  assert.equal(converted.text, '- one\n- two')
})

test('ordered list numbers selected lines sequentially', () => {
  const on = formatDocument('a\nb\nc', 0, 5, 'ordered-list')
  assert.equal(on.text, '1. a\n2. b\n3. c')
  const off = formatDocument(on.text, 0, on.text.length, 'ordered-list')
  assert.equal(off.text, 'a\nb\nc')
})

test('task list toggles and converts existing lists', () => {
  const on = formatDocument('todo\nmore', 0, 9, 'task-list')
  assert.equal(on.text, '- [ ] todo\n- [ ] more')
  const off = formatDocument(on.text, 0, on.text.length, 'task-list')
  assert.equal(off.text, 'todo\nmore')
  assert.equal(formatDocument('- item', 0, 6, 'task-list').text, '- [ ] item')
  assert.equal(formatDocument('- [x] done', 0, 10, 'task-list').text, 'done')
})

test('blockquote prefixes and unquotes selected lines', () => {
  const on = formatDocument('a\nb', 0, 3, 'quote')
  assert.equal(on.text, '> a\n> b')
  const off = formatDocument('> a\n> b', 0, 7, 'quote')
  assert.equal(off.text, 'a\nb')
  const nested = formatDocument('> a\nb', 0, 5, 'quote')
  assert.equal(nested.text, '> a\n> b')
})

test('headings set levels, replace levels, and strip when toggled', () => {
  assert.equal(setHeadingLevel('Title', 0, 5, 2).text, '## Title')
  assert.equal(setHeadingLevel('# Title', 0, 7, 3).text, '### Title')
  assert.equal(setHeadingLevel('## Title', 0, 8, 2).text, 'Title')
  assert.equal(setHeadingLevel('## Title', 0, 8, 0).text, 'Title')
  assert.equal(setHeadingLevel('a\nb', 0, 3, 1).text, '# a\n# b')
  assert.equal(setHeadingLevel('  indented', 0, 10, 1).text, '  # indented')
  assert.equal(headingLevelAt('# one\n## two', 0), 1)
  assert.equal(headingLevelAt('# one\n## two', 7), 2)
  assert.equal(headingLevelAt('plain', 0), 0)
})

test('code blocks wrap and unwrap selected lines', () => {
  const wrapped = formatDocument('const a = 1', 0, 11, 'code-block')
  assert.equal(wrapped.text, '```\nconst a = 1\n```')
  assert.deepEqual([wrapped.start, wrapped.end], [4, 15])
  const unwrapped = formatDocument('```\nconst a = 1\n```', 0, 19, 'code-block')
  assert.equal(unwrapped.text, 'const a = 1')
  assert.deepEqual([unwrapped.start, unwrapped.end], [0, 11])
})

test('table insertion puts a GFM template at the caret line', () => {
  const atStart = formatDocument('', 0, 0, 'table')
  assert.equal(atStart.text, '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |')
  assert.equal(atStart.start, 2)
  const afterText = formatDocument('para', 4, 4, 'table')
  assert.equal(afterText.text, 'para\n|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |')
  assert.equal(afterText.start, 7)
  const beforeText = formatDocument('para', 0, 0, 'table')
  assert.equal(beforeText.text, '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\npara')
})

test('selectedLineSegments covers the touched lines and excludes a trailing newline line', () => {
  const text = 'a\nb\nc'
  assert.deepEqual(selectedLineSegments(text, 0, 0).map(segment => segment.text), ['a'])
  assert.deepEqual(selectedLineSegments(text, 2, 4).map(segment => segment.text), ['b'])
  assert.deepEqual(selectedLineSegments(text, 2, 5).map(segment => segment.text), ['b', 'c'])
  assert.deepEqual(selectedLineSegments('a\nb\n', 0, 4).map(segment => segment.text), ['a', 'b'])
  assert.deepEqual(selectedLineSegments('a\nb\n', 4, 4).map(segment => segment.text), [''])
})

test('formatDocument clamps out-of-range selections', () => {
  assert.equal(formatDocument('abc', 99, 120, 'bold').text, 'abc****')
  assert.equal(formatDocument('abc', 0, 100, 'bold').text, '**abc**')
})
