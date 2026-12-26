/**
 * Estimate the canvas card a PureRef note needs once its HTML has been reduced to
 * plain text. PureRef notes auto-size to their document; the canvas card keeps a
 * fixed padding and line height, so the importer sizes the card from the font and
 * text instead of from the source view's transient bounds.
 * @module dsh-obsidian-vault/vault/pur-text-box
 */

/** Padding the canvas text renderer keeps around its content, in world units. */
const CARD_PADDING = 20

/**
 * Approximate advance width of one character in the Open Sans face PureRef notes
 * use. CJK glyphs are full-width; Latin text averages below an em.
 * @param code - Unicode code point of the character.
 * @param fontSize - font size in world units.
 * @returns the approximate advance width.
 */
function advance(code: number, fontSize: number): number {
  if (code >= 0x2e80) return fontSize
  if (code === 32) return fontSize * 0.3
  if (code >= 48 && code <= 57) return fontSize * 0.58
  if (code >= 65 && code <= 90) return fontSize * 0.68
  if (code >= 97 && code <= 122) return fontSize * 0.56
  return fontSize * 0.45
}

/**
 * Size a canvas text card for an imported note. The card wraps at its own width
 * and draws lines at 1.3 times the font size, so the estimate leaves the same
 * padding on every side and takes the widest line as its width.
 * @param text - plain note text, newlines preserved.
 * @param fontSize - font size in canvas world units.
 * @returns width and height in world units.
 */
export function measureNoteBox(text: string, fontSize: number): { readonly width: number; readonly height: number } {
  const lines = text.split('\n')
  let widest = 0
  for (const line of lines) {
    let width = 0
    for (const character of line) width += advance(character.codePointAt(0) ?? 0, fontSize)
    widest = Math.max(widest, width)
  }
  return {
    width: Math.max(fontSize * 2, Math.ceil(widest + CARD_PADDING)),
    height: Math.ceil(lines.length * fontSize * 1.3 + CARD_PADDING),
  }
}
