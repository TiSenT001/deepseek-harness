/**
 * Block and inline analysis for the Live Preview editor: ranges must point at
 * the original source and cover the Markdown/Obsidian constructs the preview
 * decorates.
 * @module dsh-obsidian-vault/tests/editor-markdown-blocks
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  analyzeBlocks,
  headingForSelection,
  parseTableDelimiter,
  quotePrefixLength,
  splitTableRow,
  sourceLines,
} from '../src/client/ui/editor/live/markdown-blocks.ts'
import { parseInline } from '../src/client/ui/editor/live/markdown-inline.ts'

/** Compact description of the blocks found in one document. */
function kinds(text: string): string[] {
  return analyzeBlocks(text).blocks.map(block => `${block.kind}@${'line' in block ? block.line : block.fromLine}`)
}

test('sourceLines reports absolute offsets', () => {
  assert.deepEqual(sourceLines('ab\ncde\n'), [
    { index: 0, from: 0, to: 2, text: 'ab' },
    { index: 1, from: 3, to: 6, text: 'cde' },
    { index: 2, from: 7, to: 7, text: '' },
  ])
})

test('analyzes headings, rules, lists, tasks, quotes and paragraphs', () => {
  const text = [
    '# Title',
    '',
    '## Second ##',
    '',
    '- item',
    '- [x] done',
    '1. first',
    '',
    '> quote',
    '',
    '---',
    '',
    'tail **bold**',
  ].join('\n')
  assert.deepEqual(kinds(text), [
    'heading@0', 'heading@2', 'list@4', 'list@5', 'list@6', 'quote@8', 'hr@10',
  ])
  const analysis = analyzeBlocks(text)
  assert.equal(analysis.headings[0]?.level, 1)
  assert.equal(analysis.headings[0]?.markerTo, 2)
  assert.equal(analysis.headings[0]?.contentFrom, 2)
  assert.equal(analysis.headings[1]?.level, 2)
  assert.equal(analysis.lists[1]?.task?.checked, true)
  assert.equal(analysis.lists[2]?.ordered, true)
  assert.equal(text.slice(analysis.lists[1]!.task!.from, analysis.lists[1]!.task!.to), '[x]')
})

test('frontmatter only counts when closed at the top of the file', () => {
  const withFront = '---\ntitle: Hello\ntags:\n  - a\n  - b\n---\n# Body'
  const analysis = analyzeBlocks(withFront)
  assert.equal(analysis.frontmatter?.toLine, 5)
  assert.deepEqual(analysis.frontmatter?.entries, [
    { key: 'title', value: 'Hello', line: 1 },
    { key: 'tags', value: 'a, b', line: 2 },
  ])
  assert.deepEqual(kinds('---\n# Body'), ['hr@0', 'heading@1'])
})

test('fenced code keeps inner Markdown inert until the matching fence', () => {
  const text = '```js\n# not heading\n- not list\n```\n# heading'
  const analysis = analyzeBlocks(text)
  assert.deepEqual(kinds(text), ['fence@0', 'heading@4'])
  const fence = analysis.fences[0]!
  assert.equal(fence.info, 'js')
  assert.equal(fence.closed, true)
  assert.equal(fence.content, '# not heading\n- not list')
  assert.equal(analysis.headings.length, 1)
})

test('an unclosed fence runs to the end of the document', () => {
  const analysis = analyzeBlocks('before\n~~~\ncode\n# heading')
  const fence = analysis.fences[0]!
  assert.equal(fence.closed, false)
  assert.equal(fence.toLine, 3)
  assert.equal(analysis.headings.length, 0)
})

test('parses tables with alignment and trims padded rows', () => {
  const text = '| Name | Count | Note |\n| :--- | ---: | :---: |\n| a | 1 | x \\| y |\n| b |\n\nafter'
  const analysis = analyzeBlocks(text)
  assert.deepEqual(kinds(text), ['table@0'])
  const table = analysis.tables[0]!
  assert.deepEqual(table.header, ['Name', 'Count', 'Note'])
  assert.deepEqual(table.alignments, ['left', 'right', 'center'])
  assert.deepEqual(table.rows, [['a', '1', 'x | y'], ['b', '', '']])
  assert.equal(table.toLine, 3)
})

test('table helpers split escaped pipes and reject plain rows', () => {
  assert.deepEqual(splitTableRow('| a | `x|y` | b \\| c |'), ['a', '`x|y`', 'b | c'])
  assert.deepEqual(parseTableDelimiter('| --- | :---: | ---: |'), ['none', 'center', 'right'])
  assert.equal(parseTableDelimiter('| a | b |'), undefined)
})

test('recognizes callouts and their quoted bodies', () => {
  const text = [
    '> [!warning] Careful',
    '> body **bold**',
    '>',
    'after',
    '',
    '> plain quote',
  ].join('\n')
  const analysis = analyzeBlocks(text)
  assert.deepEqual(kinds(text), ['callout@0', 'quote@5'])
  const callout = analysis.callouts[0]!
  assert.equal(callout.type, 'warning')
  assert.equal(callout.title, 'Careful')
  assert.equal(callout.toLine, 2)
  assert.equal(callout.foldable, false)
  assert.equal(quotePrefixLength('> '), 2)
  assert.equal(quotePrefixLength('  >x'), 3)
  assert.equal(quotePrefixLength('plain'), 0)
})

test('callout fold markers and unknown types are recognized', () => {
  const analysis = analyzeBlocks('> [!tip]- Folded\n> body')
  assert.equal(analysis.callouts[0]?.foldable, true)
  assert.equal(analysis.callouts[0]?.folded, true)
  const unknown = analyzeBlocks('> [!custom] Title\n> body')
  assert.equal(unknown.callouts[0]?.type, 'note')
})

test('standalone multi-line comment is a block; single-line %% stays inline', () => {
  const text = '%%\nhidden\n%%\nvisible %%note%% here'
  const analysis = analyzeBlocks(text)
  assert.deepEqual(kinds(text), ['comment@0'])
  assert.equal(analysis.comments[0]?.toLine, 2)
  const raw = analyzeBlocks('%% note %%\nbody')
  assert.equal(raw.comments.length, 0)
})

test('inline parser covers emphasis, code, links, images, wikilinks and tags', () => {
  const kindsOf = (line: string): string[] => parseInline(line).map(token => token.kind)
  assert.deepEqual(kindsOf('**bold** and *em* and ~~gone~~ and ==hi=='), [
    'strong', 'emphasis', 'strikethrough', 'highlight',
  ])
  assert.deepEqual(kindsOf('`code` and [label](https://x.dev) and #tag'), ['inline-code', 'link', 'tag'])
  assert.deepEqual(kindsOf('![alt](assets/a.png) and ![[img.png|300]]'), ['image', 'embed'])
  assert.deepEqual(kindsOf('[[note|alias]] and ![[other]]'), ['wikilink', 'embed'])
  assert.deepEqual(kindsOf('%%comment%% and \\*not em\\*'), ['comment'])
})

test('inline hides only the markers and keeps visible content ranges', () => {
  const line = 'before **bold** after'
  const [strong] = parseInline(line)
  assert.equal(strong?.kind, 'strong')
  assert.equal(line.slice(strong!.markFrom!, strong!.markTo!), 'bold')
  assert.deepEqual(strong?.hide, [{ from: 7, to: 9 }, { from: 13, to: 15 }])
})

test('wikilink alias hides the target, brackets and alias pipe', () => {
  const line = 'see [[folder/note#head|alias text]] here'
  const [wiki] = parseInline(line)
  assert.equal(wiki?.kind, 'wikilink')
  assert.equal(wiki?.target, 'folder/note')
  assert.equal(wiki?.anchor, 'head')
  assert.equal(wiki?.alias, 'alias text')
  assert.equal(line.slice(wiki!.markFrom!, wiki!.markTo!), 'alias text')
  assert.equal(wiki?.hide?.length, 2)
})

test('markdown link hides brackets and target, and parses label formatting', () => {
  const line = 'go [**bold** label](https://example.com/a(b)) now'
  const tokens = parseInline(line)
  const link = tokens.find(token => token.kind === 'link')
  assert.ok(link !== undefined)
  assert.equal(link?.url, 'https://example.com/a(b)')
  assert.equal(line.slice(link!.markFrom!, link!.markTo!), '**bold** label')
  const strong = tokens.find(token => token.kind === 'strong')
  assert.equal(strong?.kind, 'strong')
})

test('escaped markers are not parsed', () => {
  assert.deepEqual(parseInline('\\*plain\\* and \\[x\\](y)'), [])
})

test('nested strong emphasis keeps both marks', () => {
  const tokens = parseInline('***both***')
  assert.equal(tokens[0]?.kind, 'strong')
  assert.deepEqual(tokens[0]?.marks, ['strong', 'emphasis'])
  assert.deepEqual(tokens[0]?.hide, [{ from: 0, to: 3 }, { from: 7, to: 10 }])
})

test('headingForSelection finds the nearest heading at or before a line', () => {
  const text = 'intro\n# One ##\nbody\n\n## Two\nmore\n### Three\nend'
  const analysis = analyzeBlocks(text)
  assert.equal(headingForSelection(analysis, 0), undefined)
  assert.equal(headingForSelection(analysis, 1), 'One')
  assert.equal(headingForSelection(analysis, 2), 'One')
  assert.equal(headingForSelection(analysis, 5), 'Two')
  assert.equal(headingForSelection(analysis, 7), 'Three')
  assert.equal(headingForSelection(analyzeBlocks('plain text'), 0), undefined)
})
