/**
 * Pure formatting for the `@笔记` composer references: candidate mapping and the
 * bounded Markdown block a submitted note reference turns into. No plugin API
 * here, so the behaviour is unit-testable without a browser.
 * @module dsh-obsidian-vault/client/composer/note-reference
 */

/** Characters of note Markdown carried into one submitted reference. */
export const MAX_NOTE_CHARS = 8000

/** One search hit from the vault index. */
export interface SearchHit {
  readonly path: string
  readonly title: string
  readonly snippet?: string
}

/** Candidate shape accepted by the conversation input-trigger menu. */
export interface TriggerCandidate {
  readonly name: string
  readonly label?: string
  readonly description?: string
  readonly icon?: 'file' | 'folder' | 'session'
  readonly value?: string
}

/**
 * Map vault search hits to composer candidates.
 * @param hits - search results, already ordered.
 * @returns the candidates, at most twelve.
 */
export function noteCandidates(hits: readonly SearchHit[]): readonly TriggerCandidate[] {
  return hits.slice(0, 12).map(hit => ({
    name: hit.path,
    label: hit.title,
    description: hit.path.includes('/') ? hit.path.slice(0, hit.path.lastIndexOf('/')) : undefined,
    icon: 'file',
    value: hit.path,
  }))
}

/**
 * Format one note as the model text carried by its reference.
 * @param input - path, title, vault root, Markdown, and the char budget.
 * @returns a bounded `<obsidian-note>` block, saying so when truncated.
 */
export function formatNoteReference(input: {
  readonly path: string
  readonly title: string
  readonly vault: string
  readonly text: string
  readonly maxChars?: number
}): string {
  const limit = input.maxChars ?? MAX_NOTE_CHARS
  const text = input.text.trimEnd()
  const body = text.length > limit
    ? `${text.slice(0, limit)}\n…（已截断：共 ${text.length} 字符，完整内容在 ${input.vault}\\${input.path}）`
    : text
  return [
    `<obsidian-note path="${input.path}" title="${input.title}" vault="${input.vault}">`,
    body,
    '</obsidian-note>',
  ].join('\n')
}

/**
 * Whether one vault path names a Markdown note.
 * @param path - vault-relative path.
 * @returns true for `.md`/`.markdown`/`.mdown` names.
 */
export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdown)$/iu.test(path)
}

/** Escape one XML attribute value so a path or title cannot break the tag. */
function escapeXmlAttribute(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/"/gu, '&quot;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
}

/**
 * Format one non-note vault file as a path reference carried into the prompt.
 * Text files (code, canvas documents) include a bounded prefix; images, PDFs,
 * and binaries carry metadata only and close the tag on itself.
 * @param input - path, vault root, file metadata, optional text, and the char budget.
 * @returns an `<obsidian-file>` block, saying so when the text was truncated.
 */
export function formatFileReference(input: {
  readonly path: string
  readonly vault: string
  readonly kind?: string
  readonly mime?: string
  readonly size?: number
  readonly text?: string
  readonly truncated?: boolean
  readonly maxChars?: number
}): string {
  const attributes = [`path="${escapeXmlAttribute(input.path)}"`]
  if (input.kind !== undefined) attributes.push(`kind="${escapeXmlAttribute(input.kind)}"`)
  if (input.mime !== undefined) attributes.push(`mime="${escapeXmlAttribute(input.mime)}"`)
  if (input.size !== undefined) attributes.push(`size="${String(input.size)}"`)
  const open = `<obsidian-file ${attributes.join(' ')}>`
  const limit = input.maxChars ?? MAX_NOTE_CHARS
  const text = (input.text ?? '').replace(/\r\n?/gu, '\n').trimEnd()
  if (text.length === 0) return `<obsidian-file ${attributes.join(' ')} />`
  let clipped = input.truncated === true
  let body = text
  if (body.length > limit) {
    body = body.slice(0, limit)
    clipped = true
  }
  if (clipped) {
    body += `\n…（已截断${input.size === undefined ? '' : `：共 ${String(input.size)} 字节`}，完整内容在 ${input.vault}\\${input.path}）`
  }
  return [open, body, '</obsidian-file>'].join('\n')
}
