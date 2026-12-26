/**
 * Inline Markdown/ Obsidian tokenizer for the Live Preview decorator: emphasis,
 * strikethrough, highlight, inline code, Markdown links and images, wikilinks
 * and embeds, `#tags`, and `%%comments%%`. Offsets are relative to the one
 * source line handed in, so the caller can add the line's absolute start.
 * @module dsh-obsidian-vault/client/ui/editor/live/markdown-inline
 */
import { parseWikiTarget } from '../../../../vault/syntax.ts'

/** Inline emphasis-like styles the preview can paint over content. */
export type InlineMarkKind = 'strong' | 'emphasis' | 'strikethrough' | 'inline-code' | 'highlight'

/** Every inline construct the preview recognizes. */
export type InlineKind = InlineMarkKind | 'link' | 'image' | 'wikilink' | 'embed' | 'tag' | 'comment'

/** One source range to hide while the cursor is on another line. */
export interface InlineHide {
  readonly from: number
  readonly to: number
}

/** One inline construct with relative ranges and parsed metadata. */
export interface InlineToken {
  readonly kind: InlineKind
  readonly from: number
  readonly to: number
  /** Visible content range to style; absent for images, links, and tags that need no mark. */
  readonly markFrom?: number
  readonly markTo?: number
  /** Styles to paint; defaults to `[kind]` for mark kinds. */
  readonly marks?: readonly InlineMarkKind[]
  /** Marker ranges that disappear when the line is not active. */
  readonly hide?: readonly InlineHide[]
  /** Visible label (`text`) or link URL. */
  readonly text?: string
  readonly alt?: string
  readonly url?: string
  readonly target?: string
  readonly anchor?: string
  readonly block?: string
  readonly alias?: string
  readonly tag?: string
  /** True for `![[...]]` embeds. */
  readonly embed?: boolean
  /** True when an embed target is an image file. */
  readonly image?: boolean
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i
const TAG_CHAR = /[\p{L}\p{N}_]/u
const TAG_NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_/-]*/u
const WORD_CHAR = /[\p{L}\p{N}]/u
const EMPHASIS_CHARS = new Set(['*', '_', '~', '='])
const BOUNDARY_BEFORE = /[\p{L}\p{N}_/\\#]/u

/**
 * Parse one source line into inline tokens.
 * @param line - one source line, without its newline.
 * @returns tokens sorted by start offset; never overlapping replace ranges.
 */
export function parseInline(line: string): InlineToken[] {
  const out: InlineToken[] = []
  scan(line, 0, line.length, out)
  out.sort((left, right) => left.from - right.from || right.to - left.to)
  return out
}

/** Scan `[start, end)` of one line, recursing into emphasis/link labels. */
function scan(line: string, start: number, end: number, out: InlineToken[]): void {
  let index = start
  while (index < end) {
    const char = line[index]!
    if (char === '\\' && index + 1 < end) {
      index += 2
      continue
    }
    if (char === '`') {
      const run = runLength(line, index, end, '`')
      const close = findCodeClose(line, index + run, end, run)
      if (close !== -1) {
        out.push({
          kind: 'inline-code',
          from: index,
          to: close + run,
          markFrom: index + run,
          markTo: close,
          hide: [{ from: index, to: index + run }, { from: close, to: close + run }],
          text: line.slice(index + run, close),
        })
        index = close + run
        continue
      }
      index += run
      continue
    }
    if (char === '%' && line[index + 1] === '%' && index + 1 < end) {
      const close = line.indexOf('%%', index + 2)
      const to = close === -1 || close + 2 > end ? end : close + 2
      out.push({ kind: 'comment', from: index, to, markFrom: index, markTo: to })
      index = to
      continue
    }
    if (char === '!' && line[index + 1] === '[' && index + 1 < end) {
      if (line[index + 2] === '[') {
        const consumed = tryWiki(line, index, index + 1, end, true, out)
        if (consumed !== undefined) {
          index = consumed
          continue
        }
      } else {
        const image = tryLink(line, index, end, true)
        if (image !== undefined) {
          out.push({
            kind: 'image',
            from: image.from,
            to: image.to,
            url: image.url,
            text: image.label,
            alt: image.label,
          })
          index = image.to
          continue
        }
      }
      index += 1
      continue
    }
    if (char === '[') {
      if (line[index + 1] === '[') {
        const consumed = tryWiki(line, index, index, end, false, out)
        if (consumed !== undefined) {
          index = consumed
          continue
        }
      } else {
        const link = tryLink(line, index, end, false)
        if (link !== undefined) {
          out.push({
            kind: 'link',
            from: link.from,
            to: link.to,
            markFrom: link.labelFrom,
            markTo: link.labelTo,
            hide: [
              { from: link.from, to: link.labelFrom },
              { from: link.labelTo, to: link.to },
            ],
            url: link.url,
            text: link.label,
          })
          scan(line, link.labelFrom, link.labelTo, out)
          index = link.to
          continue
        }
      }
      index += 1
      continue
    }
    if (EMPHASIS_CHARS.has(char)) {
      const consumed = tryEmphasis(line, index, end, out)
      if (consumed !== undefined) {
        index = consumed
        continue
      }
      index += 1
      continue
    }
    if (char === '#') {
      const tag = tryTag(line, index, end)
      if (tag !== undefined) {
        out.push(tag)
        index = tag.to
        continue
      }
    }
    index += 1
  }
}

/** Count a repeated character run starting at `start`, clamped to `end`. */
function runLength(line: string, start: number, end: number, char: string): number {
  let length = 0
  while (start + length < end && line[start + length] === char) length += 1
  return length
}

/** Find a closing backtick run of exactly `run` characters. */
function findCodeClose(line: string, start: number, end: number, run: number): number {
  let index = start
  while (index < end) {
    if (line[index] !== '`') {
      index += 1
      continue
    }
    const length = runLength(line, index, end, '`')
    if (length === run) return index
    index += length
  }
  return -1
}

/** Parse `[[...]]` or `![[...]]` at `open`; returns the offset just past it. */
function tryWiki(
  line: string,
  tokenStart: number,
  bracketStart: number,
  end: number,
  embed: boolean,
  out: InlineToken[],
): number | undefined {
  const close = line.indexOf(']]', bracketStart + 2)
  if (close === -1 || close + 2 > end) return undefined
  const raw = line.slice(tokenStart, close + 2)
  const parsed = parseWikiTarget(line.slice(bracketStart + 2, close), { raw, embed, line: 1 })
  if (parsed === undefined) return undefined
  const tokenEnd = close + 2
  if (embed && IMAGE_EXT.test(parsed.target)) {
    out.push({
      kind: 'embed',
      from: tokenStart,
      to: tokenEnd,
      embed: true,
      image: true,
      target: parsed.target,
      text: parsed.alias,
      ...(parsed.alias === undefined ? {} : { alias: parsed.alias }),
      ...(parsed.anchor === undefined ? {} : { anchor: parsed.anchor }),
      ...(parsed.block === undefined ? {} : { block: parsed.block }),
    })
    return tokenEnd
  }
  const innerStart = bracketStart + 2
  const inner = line.slice(innerStart, close)
  let visibleFrom = innerStart
  let visibleTo = close
  if (parsed.alias !== undefined) {
    const pipe = inner.indexOf('|')
    const afterPipe = pipe === -1 ? inner : inner.slice(pipe + 1)
    const leading = afterPipe.length - afterPipe.trimStart().length
    visibleFrom = innerStart + (pipe === -1 ? 0 : pipe + 1) + leading
    visibleTo = visibleFrom + parsed.alias.length
  } else {
    const core = inner.trim()
    const leading = inner.length - inner.trimStart().length
    visibleFrom = innerStart + leading
    visibleTo = visibleFrom + core.length
    if (core.length === 0) {
      visibleFrom = innerStart
      visibleTo = close
    }
  }
  out.push({
    kind: parsed.embed ? 'embed' : 'wikilink',
    from: tokenStart,
    to: tokenEnd,
    markFrom: visibleFrom,
    markTo: visibleTo,
    hide: [
      { from: tokenStart, to: visibleFrom },
      { from: visibleTo, to: tokenEnd },
    ],
    target: parsed.target,
    text: line.slice(visibleFrom, visibleTo),
    ...(parsed.alias === undefined ? {} : { alias: parsed.alias }),
    ...(parsed.anchor === undefined ? {} : { anchor: parsed.anchor }),
    ...(parsed.block === undefined ? {} : { block: parsed.block }),
    ...(parsed.embed ? { embed: true, image: false } : {}),
  })
  return tokenEnd
}

/** Label/URL parts of a Markdown link or image. */
interface ParsedLink {
  readonly from: number
  readonly to: number
  readonly labelFrom: number
  readonly labelTo: number
  readonly label: string
  readonly url: string
}

/** Parse `[label](url)` or `![alt](url)` starting at `start` (`[` or `!`). */
function tryLink(line: string, start: number, end: number, image: boolean): ParsedLink | undefined {
  const bracket = image ? start + 1 : start
  if (line[bracket] !== '[') return undefined
  const labelFrom = bracket + 1
  let labelEnd = -1
  for (let index = labelFrom; index < end; index += 1) {
    if (line[index] === '\\') {
      index += 1
      continue
    }
    if (line[index] === ']') {
      labelEnd = index
      break
    }
  }
  if (labelEnd === -1 || line[labelEnd + 1] !== '(') return undefined
  const closeParen = matchingParen(line, labelEnd + 2, end)
  if (closeParen === -1) return undefined
  const inner = line.slice(labelEnd + 2, closeParen).trim()
  if (inner.length === 0) return undefined
  let url: string
  if (inner.startsWith('<')) {
    const close = inner.indexOf('>')
    if (close === -1) return undefined
    url = inner.slice(1, close)
  } else {
    url = inner.split(/[ \t]+/)[0] ?? ''
  }
  if (url.length === 0) return undefined
  return {
    from: start,
    to: closeParen + 1,
    labelFrom,
    labelTo: labelEnd,
    label: line.slice(labelFrom, labelEnd),
    url,
  }
}

/** Find the `)` matching the `(` just before `start`, honoring escapes/nesting. */
function matchingParen(line: string, start: number, end: number): number {
  let depth = 1
  for (let index = start; index < end; index += 1) {
    const char = line[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === '(') depth += 1
    if (char === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

/** Parse emphasis-like constructs starting at `start`; returns the end offset. */
function tryEmphasis(line: string, start: number, end: number, out: InlineToken[]): number | undefined {
  const char = line[start]!
  const run = runLength(line, start, end, char)
  if (char === '~' || char === '=') {
    if (run < 2) return undefined
    const marker = char + char
    const close = findClosing(line, start + 2, end, char, 2)
    if (close === -1) return undefined
    if (line[start + 2] === undefined || /\s/.test(line[start + 2]!) || /\s/.test(line[close - 1] ?? '')) return undefined
    const kind: InlineMarkKind = char === '~' ? 'strikethrough' : 'highlight'
    out.push({
      kind,
      from: start,
      to: close + 2,
      markFrom: start + 2,
      markTo: close,
      hide: [{ from: start, to: start + 2 }, { from: close, to: close + 2 }],
    })
    scan(line, start + 2, close, out)
    return close + 2
  }

  if (char !== '*' && char !== '_') return undefined
  if (char === '_' && start > 0 && WORD_CHAR.test(line[start - 1] ?? '')) return undefined

  if (run >= 3) {
    const close = findClosing(line, start + 3, end, char, 3)
    if (close !== -1 && close > start + 3) {
      const contentFrom = start + 3
      const contentTo = close
      if (contentTo > contentFrom && !/\s/.test(line[contentFrom]!) && !/\s/.test(line[contentTo - 1]!)
        && (char !== '_' || !WORD_CHAR.test(line[contentTo + 3] ?? ''))) {
        out.push({
          kind: 'strong',
          from: start,
          to: close + 3,
          markFrom: contentFrom,
          markTo: contentTo,
          marks: ['strong', 'emphasis'],
          hide: [{ from: start, to: start + 3 }, { from: close, to: close + 3 }],
        })
        scan(line, contentFrom, contentTo, out)
        return close + 3
      }
    }
  }

  if (run >= 2) {
    const close = findClosing(line, start + 2, end, char, 2)
    if (close !== -1) {
      const contentFrom = start + 2
      const contentTo = close
      if (contentTo > contentFrom && !/\s/.test(line[contentFrom]!) && !/\s/.test(line[contentTo - 1]!)
        && (char !== '_' || !WORD_CHAR.test(line[contentTo + 2] ?? ''))) {
        out.push({
          kind: 'strong',
          from: start,
          to: close + 2,
          markFrom: contentFrom,
          markTo: contentTo,
          hide: [{ from: start, to: start + 2 }, { from: close, to: close + 2 }],
        })
        scan(line, contentFrom, contentTo, out)
        return close + 2
      }
    }
  }

  const close = findClosing(line, start + 1, end, char, 1)
  if (close !== -1) {
    const contentFrom = start + 1
    const contentTo = close
    if (contentTo > contentFrom && !/\s/.test(line[contentFrom]!) && !/\s/.test(line[contentTo - 1]!)
      && (char !== '_' || !WORD_CHAR.test(line[contentTo + 1] ?? ''))) {
      out.push({
        kind: 'emphasis',
        from: start,
        to: close + 1,
        markFrom: contentFrom,
        markTo: contentTo,
        hide: [{ from: start, to: start + 1 }, { from: close, to: close + 1 }],
      })
      scan(line, contentFrom, contentTo, out)
      return close + 1
    }
  }
  return undefined
}

/**
 * Find the closing delimiter run for emphasis-like constructs.
 * Longer runs pick the trailing characters so the rest can still close a nested
 * construct (`**bold *italic***`).
 */
function findClosing(line: string, start: number, end: number, char: string, length: 1 | 2 | 3): number {
  let index = start
  while (index < end) {
    if (line[index] === '\\') {
      index += 2
      continue
    }
    if (line[index] !== char) {
      index += 1
      continue
    }
    const run = runLength(line, index, end, char)
    if (length === 1) {
      if (run === 1) return index
      if (run >= 3) return index + run - 1
      index += run
      continue
    }
    if (length === 2) {
      if (run === 2) return index
      if (run >= 3) return index + run - 2
      index += run
      continue
    }
    if (run >= 3) return index + run - 3
    index += run
  }
  return -1
}

/** Parse one `#tag` at `start`, honoring the preceding boundary character. */
function tryTag(line: string, start: number, end: number): InlineToken | undefined {
  if (start > 0 && BOUNDARY_BEFORE.test(line[start - 1] ?? '')) return undefined
  if (start + 1 >= end || !TAG_CHAR.test(line[start + 1] ?? '')) return undefined
  const match = TAG_NAME.exec(line.slice(start + 1))
  if (match === null) return undefined
  const name = match[0].replace(/\/+$/, '')
  if (name.length === 0) return undefined
  const to = start + 1 + name.length
  return { kind: 'tag', from: start, to, markFrom: start, markTo: to, tag: name }
}
