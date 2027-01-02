/**
 * Reverse lookup for embedded canvas images: which notes reference
 * `https://pur.studio/<canvas>/<file>`. The search index narrows the candidates;
 * only those few notes are read back, so the click stays fast on a large vault.
 * @module dsh-obsidian-vault/vault/pur-embedders
 */
import { attachmentSourceName } from '../pur-kernel/index.ts'
import type { VaultIndex } from './index.ts'
import { PUR_ASSET_SCHEME } from './pur-store.ts'

/**
 * Notes that embed one canvas image.
 * @param vault - index over the active vault.
 * @param canvas - canvas title as written in the reference.
 * @param file - image file name as written in the reference.
 * @returns vault-relative note paths, most recently modified first.
 */
export async function findEmbeddingNotes(
  vault: VaultIndex,
  canvas: string,
  file: string,
): Promise<readonly string[]> {
  const aliases = embeddingAliases(file)
  const needles = aliases.flatMap((alias) => {
    const raw = `/${canvas}/${alias}`
    const encoded = `/${encodeURIComponent(canvas)}/${encodeURIComponent(alias)}`
    return raw === encoded ? [raw] : [raw, encoded]
  })
  const seen = new Set<string>()
  const paths: string[] = []
  for (const term of searchTerms(aliases)) {
    for (const hit of vault.search(term, 40)) {
      if (seen.has(hit.path)) continue
      seen.add(hit.path)
      if (!/\.md$/i.test(hit.path)) continue
      const note = await vault.note(hit.path)
      if (note === undefined) continue
      if (!note.content.includes('pur.studio/')) continue
      const content = note.content.toLowerCase()
      if (!needles.some((needle) => content.includes(needle.toLowerCase()))) continue
      paths.push(hit.path)
    }
  }
  return paths
}

/**
 * Names a reference may use for the same picture: the current file name, the
 * source name behind an attachment hash prefix, and the legacy asset reference.
 * @param file - image file name from the element, or the caller's candidate.
 * @returns candidate names, most specific first, without duplicates.
 */
function embeddingAliases(file: string): readonly string[] {
  const aliases = new Set<string>()
  const add = (value: string): void => {
    if (value !== '') aliases.add(value)
  }
  add(file)
  add(attachmentSourceName(file))
  for (const alias of [...aliases]) {
    for (const variant of extensionVariants(alias)) add(variant)
    if (/^[0-9a-f]{16}\.[a-z0-9]{1,8}$/i.test(alias)) add(`${PUR_ASSET_SCHEME}${alias}`)
  }
  return [...aliases]
}

/**
 * Alternative spellings of one image name for JPEG and TIFF extensions.
 * @param name - file name with an extension.
 * @returns the other spelling, or an empty list when the extension has none.
 */
function extensionVariants(name: string): readonly string[] {
  const match = /^(.*)\.([A-Za-z0-9]{1,8})$/.exec(name)
  if (match === null) return []
  const extension = (match[2] ?? '').toLowerCase()
  const alternative = extension === 'jpg' || extension === 'jpeg' ? (extension === 'jpg' ? 'jpeg' : 'jpg')
    : extension === 'tif' || extension === 'tiff' ? (extension === 'tif' ? 'tiff' : 'tif')
      : undefined
  return alternative === undefined ? [] : [`${match[1] ?? ''}.${alternative}`]
}

/**
 * Search-index queries that may lead to a note holding one of the aliases.
 * @param aliases - candidate file names.
 * @returns query strings without duplicates.
 */
function searchTerms(aliases: readonly string[]): readonly string[] {
  const terms = new Set<string>()
  for (const alias of aliases) {
    terms.add(alias)
    // Exported references may percent-encode non-ASCII names, while hand-written
    // notes keep them raw; the index matches literal content substrings.
    terms.add(encodeURIComponent(alias))
    terms.add(encodeURIComponent(alias).toLowerCase())
    if (alias.startsWith(PUR_ASSET_SCHEME)) terms.add(alias.slice(PUR_ASSET_SCHEME.length))
  }
  return [...terms]
}
