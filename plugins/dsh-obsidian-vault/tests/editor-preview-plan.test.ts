/**
 * Live Preview plan: active lines expose raw markers, inactive lines hide them
 * and render styled marks/widgets, and no plan range ever leaves the source.
 * @module dsh-obsidian-vault/tests/editor-preview-plan
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPreviewPlan, type PreviewOptions, type PreviewPlan } from '../src/client/ui/editor/live/preview-plan.ts'
import type { NoteLinkDto } from '../src/protocol.ts'

const ORIGIN = 'https://gui.test'

function plan(text: string, active: number[] = [], extra: Partial<PreviewOptions> = {}): PreviewPlan {
  return buildPreviewPlan(text, { notePath: 'notes/current.md', origin: ORIGIN, activeLines: new Set(active), ...extra })
}

function lineOf(planner: PreviewPlan, line: number) {
  return planner.lines.find(entry => entry.line === line)
}

function link(target: string, status: NoteLinkDto['status'], path?: string): NoteLinkDto {
  return { raw: `[[${target}]]`, target, embed: false, line: 1, status, ...(path === undefined ? {} : { path }) }
}

test('headings hide their marker only away from the cursor', () => {
  const text = '## Title'
  const idle = plan(text)
  assert.match(lineOf(idle, 0)!.className, /ov-lp-h2/)
  assert.deepEqual(idle.replaces.filter(entry => entry.widget === undefined), [{ from: 0, to: 3 }])
  assert.deepEqual(idle.marks, [])

  const active = plan(text, [0])
  assert.match(lineOf(active, 0)!.className, /ov-lp-cursor-line/)
  assert.deepEqual(active.replaces, [])
})

test('emphasis hides delimiters and marks content on inactive lines only', () => {
  const text = 'a **bold** and *em* and `code`'
  const idle = plan(text)
  const classes = idle.marks.map(mark => `${mark.className}:${text.slice(mark.from, mark.to)}`)
  assert.deepEqual(classes, [
    'ov-lp-strong:bold',
    'ov-lp-em:em',
    'ov-lp-inline-code:code',
  ])
  assert.equal(idle.replaces.every(entry => entry.widget === undefined), true)
  const hidden = idle.replaces.map(entry => text.slice(entry.from, entry.to)).join('|')
  assert.equal(hidden, '**|**|*|*|`|`')

  const active = plan(text, [0])
  assert.deepEqual(active.marks, [])
  assert.deepEqual(active.replaces, [])
})

test('tasks always render a clickable checkbox; only the bullet hides', () => {
  const text = '- [x] done'
  const idle = plan(text)
  assert.match(lineOf(idle, 0)!.className, /ov-lp-task/)
  assert.deepEqual(idle.replaces.find(entry => entry.widget?.kind === 'checkbox'), {
    from: 2,
    to: 5,
    widget: { kind: 'checkbox', from: 2, to: 5, checked: true },
  })
  assert.deepEqual(idle.replaces.filter(entry => entry.widget === undefined), [{ from: 0, to: 2 }])

  const active = plan(text, [0])
  assert.ok(active.replaces.some(entry => entry.widget?.kind === 'checkbox'))
  assert.deepEqual(active.replaces.filter(entry => entry.widget === undefined), [])
})

test('unordered lists swap their marker for a bullet widget; ordered markers stay styled', () => {
  const text = '- one\n1. first\n  - nested'
  const idle = plan(text)
  assert.deepEqual(idle.replaces.find(entry => entry.widget?.kind === 'bullet'), {
    from: 0,
    to: 2,
    widget: { kind: 'bullet' },
  })
  assert.deepEqual(idle.replaces.filter(entry => entry.widget === undefined), [])
  const ordered = idle.marks.find(mark => mark.className === 'ov-lp-list-num')
  assert.deepEqual(ordered, { from: 6, to: 9, className: 'ov-lp-list-num' })
  const nested = idle.replaces.find(entry => entry.from === 17)
  assert.deepEqual(nested, { from: 17, to: 19, widget: { kind: 'bullet' } })
  assert.match(lineOf(idle, 2)!.className, /ov-lp-list/)
  assert.match(lineOf(idle, 2)!.className, /ov-lp-unordered/)
})

test('blockquotes hide their prefix and keep inline styling inside', () => {
  const text = '> quoted **strong**'
  const idle = plan(text)
  assert.match(lineOf(idle, 0)!.className, /ov-lp-quote/)
  assert.deepEqual(idle.replaces, [{ from: 0, to: 2 }, { from: 9, to: 11 }, { from: 17, to: 19 }])
  assert.deepEqual(idle.marks.map(mark => `${mark.className}:${text.slice(mark.from, mark.to)}`), [
    'ov-lp-strong:strong',
  ])
})

test('callouts render a header widget and hide body quote markers', () => {
  const text = '> [!warning] Careful\n> body **bold**\n> end'
  const idle = plan(text)
  for (const line of [0, 1, 2]) {
    assert.equal(lineOf(idle, line)!.attributes?.['data-callout'], 'warning')
    assert.match(lineOf(idle, line)!.className, /ov-lp-callout/)
  }
  const header = idle.replaces.find(entry => entry.widget?.kind === 'callout-header')
  assert.deepEqual(header, {
    from: 0,
    to: 20,
    widget: { kind: 'callout-header', type: 'warning', title: 'Careful', line: 0 },
  })
  assert.deepEqual(idle.replaces.filter(entry => entry.widget === undefined), [
    { from: 21, to: 23 },
    { from: 28, to: 30 },
    { from: 34, to: 36 },
    { from: 37, to: 39 },
  ])
  assert.deepEqual(idle.marks.map(mark => `${mark.className}:${text.slice(mark.from, mark.to)}`), [
    'ov-lp-strong:bold',
  ])

  const active = plan(text, [0])
  assert.equal(active.replaces.some(entry => entry.widget?.kind === 'callout-header'), false)
  assert.ok(active.replaces.some(entry => entry.from === 21 && entry.widget === undefined))
})

test('frontmatter collapses to a properties widget unless the cursor is inside', () => {
  const text = '---\ntitle: Note\ntags:\n  - a\n---\nbody'
  const idle = plan(text)
  const front = idle.replaces.find(entry => entry.widget?.kind === 'frontmatter')
  assert.ok(front !== undefined)
  assert.equal(front?.block, true)
  assert.deepEqual([front?.from, front?.to], [0, text.indexOf('\nbody')])
  assert.deepEqual((front?.widget as { entries: unknown }).entries, [
    { key: 'title', value: 'Note', line: 1 },
    { key: 'tags', value: 'a', line: 2 },
  ])

  const active = plan(text, [1])
  assert.equal(active.replaces.some(entry => entry.widget?.kind === 'frontmatter'), false)
  for (const line of [0, 1, 2, 3, 4]) assert.match(lineOf(active, line)!.className, /ov-lp-frontmatter/)
})

test('tables collapse to a table widget and expose source lines when active', () => {
  const text = '| A | B |\n| --- | ---: |\n| 1 | 2 |\nafter'
  const idle = plan(text)
  const table = idle.replaces.find(entry => entry.widget?.kind === 'table')
  assert.ok(table !== undefined)
  assert.equal(table?.block, true)
  assert.equal(text.slice(table!.from, table!.to), '| A | B |\n| --- | ---: |\n| 1 | 2 |')
  assert.deepEqual(table?.widget, {
    kind: 'table',
    header: ['A', 'B'],
    alignments: ['none', 'right'],
    rows: [['1', '2']],
    line: 0,
  })

  const active = plan(text, [2])
  assert.equal(active.replaces.length, 0)
  assert.match(lineOf(active, 0)!.className, /ov-lp-table-head/)
  assert.match(lineOf(active, 1)!.className, /ov-lp-table-delim/)
  assert.match(lineOf(active, 2)!.className, /ov-lp-table-row/)
})

test('fenced code blocks render a code widget unless a cursor line is inside', () => {
  const text = '```ts\nconst a = 1\n**not bold**\n```\nend'
  const idle = plan(text)
  const code = idle.replaces.find(entry => entry.widget?.kind === 'code')
  assert.deepEqual(code, {
    from: 0,
    to: 34,
    block: true,
    widget: { kind: 'code', info: 'ts', content: 'const a = 1\n**not bold**', line: 0 },
  })
  assert.deepEqual(idle.marks, [])

  const active = plan(text, [1])
  assert.equal(active.replaces.some(entry => entry.widget?.kind === 'code'), false)
  assert.match(lineOf(active, 0)!.className, /ov-lp-code-fence/)
  assert.match(lineOf(active, 1)!.className, /ov-lp-code-line/)
  assert.deepEqual(active.marks, [])
})

test('horizontal rules swap for a widget unless active', () => {
  const text = 'a\n\n---\n\nb'
  const idle = plan(text)
  assert.deepEqual(idle.replaces, [{ from: 3, to: 6, widget: { kind: 'hr' } }])
  const active = plan(text, [2])
  assert.deepEqual(active.replaces, [])
  assert.match(lineOf(active, 2)!.className, /ov-lp-hr/)
})

test('images resolve through vault assets, pur references, and the note index', () => {
  const links: NoteLinkDto[] = [
    { raw: '![[img.png]]', target: 'img.png', embed: true, line: 1, status: 'resolved', path: 'assets/img.png' },
  ]
  const text = '![alt](assets/a.png) ![[img.png]] ![p](https://pur.studio/Canvas/pic.png)'
  const idle = plan(text, [], { links })
  const images = idle.replaces.filter(entry => entry.widget?.kind === 'image').map(entry => entry.widget)
  assert.deepEqual(images, [
    { kind: 'image', src: `${ORIGIN}/obsidian/api/asset?path=assets%2Fa.png`, alt: 'alt', title: 'alt' },
    { kind: 'image', src: `${ORIGIN}/obsidian/api/asset?path=assets%2Fimg.png`, alt: 'img.png', title: 'img.png' },
    { kind: 'image', src: `${ORIGIN}/obsidian/api/pur/image?canvas=Canvas&file=pic.png`, alt: 'p', title: 'p' },
  ])
  const active = plan(text, [0], { links })
  assert.equal(active.replaces.some(entry => entry.widget?.kind === 'image'), false)
})

test('wikilinks resolve to open/create actions and paint link attributes', () => {
  const links: NoteLinkDto[] = [
    link('Known', 'resolved', 'folder/known.md'),
    link('Either', 'ambiguous', 'a/either.md'),
    link('Missing', 'unresolved'),
  ]
  const text = '[[Known#H|alias]] [[Either]] [[Missing]] [[NewNote]] #topic [ext](https://x.dev)'
  const idle = plan(text, [], { links })
  const byText = new Map<string, { className: string; attributes?: Record<string, string> }>()
  for (const mark of idle.marks) byText.set(text.slice(mark.from, mark.to), { className: mark.className, ...(mark.attributes === undefined ? {} : { attributes: { ...mark.attributes } }) })
  assert.deepEqual(byText.get('alias'), {
    className: 'ov-lp-link',
    attributes: { 'data-ov-link': 'wiki', 'data-ov-kind': 'open', 'data-ov-path': 'folder/known.md', 'data-ov-anchor': 'H' },
  })
  assert.equal(byText.get('Either')?.attributes?.['data-ov-ambiguous'], '1')
  assert.match(byText.get('Either')?.className ?? '', /ov-ambiguous/)
  assert.equal(byText.get('Missing')?.attributes?.['data-ov-kind'], 'new')
  assert.equal(byText.get('Missing')?.attributes?.['data-ov-target'], 'Missing')
  assert.match(byText.get('Missing')?.className ?? '', /ov-unresolved/)
  assert.deepEqual(byText.get('#topic'), {
    className: 'ov-lp-tag',
    attributes: { 'data-ov-link': 'tag', 'data-ov-tag': 'topic' },
  })
  assert.deepEqual(byText.get('ext'), {
    className: 'ov-lp-link',
    attributes: { 'data-ov-link': 'markdown', 'data-ov-href': 'https://x.dev' },
  })
})

test('an empty wikilink target opens the current note with its anchor', () => {
  const text = '[[#Section]]'
  const idle = plan(text)
  const mark = idle.marks.find(entry => entry.className === 'ov-lp-link')
  assert.equal(mark?.attributes?.['data-ov-path'], 'notes/current.md')
  assert.equal(mark?.attributes?.['data-ov-anchor'], 'Section')
})

test('a multi-line selection keeps markers visible on every touched line', () => {
  const text = '**one**\n**two**\n**three**'
  const active = plan(text, [0, 1])
  assert.deepEqual(active.marks.map(mark => text.slice(mark.from, mark.to)), ['three'])
  assert.equal(active.replaces.length, 2)
})

test('plan ranges always stay inside the source and never overlap hidden markers', () => {
  const text = [
    '---',
    'title: x',
    '---',
    '# **Heading** with `code` and [[note]]',
    '',
    '> [!tip] Tip',
    '> - not a list in callout',
    '',
    '```js',
    'const x = "[[not link]]"',
    '```',
    '',
    '| a | b |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '- [ ] task **bold**',
    '1. ordered [link](https://x.dev)',
    '',
    '%% comment %%',
    '',
    '---',
  ].join('\n')
  for (const active of [[], [3], [6], [15], [3, 9, 15]]) {
    const built = plan(text, active)
    for (const entry of [...built.marks, ...built.replaces]) {
      assert.ok(entry.from >= 0 && entry.to <= text.length, `range outside text: ${entry.from}-${entry.to}`)
      assert.ok(entry.to > entry.from, `empty range: ${entry.from}-${entry.to}`)
    }
    for (let index = 1; index < built.replaces.length; index += 1) {
      assert.ok(built.replaces[index]!.from >= built.replaces[index - 1]!.to, `overlapping replaces at ${built.replaces[index]!.from}`)
    }
  }
})
