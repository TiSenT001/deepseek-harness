/**
 * Link and image target resolution for the Live Preview editor. It mirrors the
 * reading view's rules (vault asset routes, Pur Studio image references, and
 * note-link resolution from the note index) without touching the reading view.
 * @module dsh-obsidian-vault/client/ui/editor/live/link-targets
 */
import { API_BASE, type NoteLinkDto } from '../../../../protocol.ts'

/** What a Ctrl/Cmd+click on a link should do. */
export type LinkAction =
  | { readonly kind: 'open'; readonly path: string; readonly anchor?: string; readonly ambiguous?: boolean }
  | { readonly kind: 'new'; readonly target: string }
  | { readonly kind: 'external'; readonly href: string }

/** Actions a wikilink can produce: open a note, or create an unresolved one. */
export type WikiLinkAction = Exclude<LinkAction, { readonly kind: 'external' }>

/** Optional note index used to resolve `[[wikilinks]]` exactly like reading view. */
export interface LinkContext {
  readonly notePath: string
  readonly links?: readonly NoteLinkDto[]
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const PUR_IMAGE = /^https?:\/\/pur\.studio\/([^/?#]+)\/([^?#]+)/

/** Origin used to build absolute asset URLs; empty in non-browser tests. */
export function currentOrigin(): string {
  return typeof location === 'undefined' ? '' : location.origin
}

/** Vault folder part of a note path, or an empty string at the root. */
export function noteFolderOf(notePath: string): string {
  const slash = notePath.lastIndexOf('/')
  return slash <= 0 ? '' : notePath.slice(0, slash)
}

/**
 * Normalise a wikilink target the way the note index does before matching.
 * @param target - authored target without brackets or alias.
 * @returns lower-cased path without leading slashes or `.md`.
 */
export function normalizeLinkTarget(target: string): string {
  return target.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.md$/i, '').toLowerCase()
}

/** Decode one percent-escaped path segment, leaving a malformed escape as authored. */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Build the vault asset URL for one stored path. */
function assetUrl(path: string, origin: string): string {
  return `${origin}${API_BASE}/asset?path=${encodeURIComponent(path)}`
}

/** Build the Pur Studio image URL for one `pur.studio` reference. */
function purImageUrl(canvas: string, file: string, origin: string): string {
  return `${origin}${API_BASE}/pur/image?canvas=${encodeURIComponent(safeDecode(canvas))}&file=${encodeURIComponent(safeDecode(file))}`
}

/** Join `base` with a root-relative path, handling `.` and `..` segments. */
function joinVaultPath(base: string, relative: string): string {
  const segments = base.length === 0 ? [] : base.split('/')
  for (const segment of relative.split('/')) {
    if (segment.length === 0 || segment === '.') continue
    if (segment === '..') segments.pop()
    else segments.push(segment)
  }
  return segments.join('/')
}

/**
 * Resolve one Markdown image URL (`![alt](url)`) to what an `<img>` should load.
 * External URLs and `data:` URLs pass through; `pur.studio` references map to
 * the canvas image route; other URLs become vault asset paths.
 * @param raw - the authored URL between parentheses.
 * @param notePath - note being edited, for `./` and `../` paths.
 * @param origin - page origin; defaults to `location.origin` when available.
 * @returns an absolute or origin-relative image URL.
 */
export function resolveMarkdownImageUrl(raw: string, notePath: string, origin: string = currentOrigin()): string {
  const value = raw.trim().replace(/^<|>$/g, '')
  if (value.length === 0) return value
  if (value.startsWith('data:') || value.startsWith('blob:')) return value
  if (value.startsWith('//')) return `https:${value}`
  const pur = PUR_IMAGE.exec(value)
  if (pur !== null) return purImageUrl(pur[1]!, pur[2]!, origin)
  if (/^https?:/i.test(value)) return value
  const pathPart = value.split(/[?#]/)[0] ?? ''
  if (pathPart.length === 0) return value
  const decoded = safeDecode(pathPart)
  const path = decoded.startsWith('./') || decoded.startsWith('../')
    ? joinVaultPath(noteFolderOf(notePath), decoded)
    : decoded.replace(/^\/+/, '')
  return assetUrl(path, origin)
}

/**
 * Find the resolved vault path for a wikilink image embed.
 * @param target - authored embed target (`![[target]]`).
 * @param context - note path and optional index links.
 * @returns the resolved vault path.
 */
export function resolveWikiAssetPath(target: string, context: LinkContext): string {
  const clean = target.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/[?#].*$/, '')
  const needle = normalizeLinkTarget(clean)
  const link = context.links?.find(candidate => normalizeLinkTarget(candidate.target) === needle)
  if (link?.path !== undefined && link.path.length > 0) return link.path
  const decoded = safeDecode(clean)
  if (decoded.includes('/')) return decoded
  const folder = noteFolderOf(context.notePath)
  return folder.length === 0 ? decoded : `${folder}/${decoded}`
}

/**
 * Resolve one `![[image]]` embed to an `<img>` URL.
 * @param target - authored embed target.
 * @param context - note path and optional index links.
 * @param origin - page origin; defaults to `location.origin` when available.
 * @returns an image URL for the asset route, or the authored URL when external.
 */
export function resolveWikiImageUrl(target: string, context: LinkContext, origin: string = currentOrigin()): string {
  if (/^https?:/i.test(target) || target.startsWith('data:')) return resolveMarkdownImageUrl(target, context.notePath, origin)
  return assetUrl(resolveWikiAssetPath(target, context), origin)
}

/**
 * Resolve one `[[wikilink]]` activation target.
 * @param target - authored target without brackets, alias, or anchor.
 * @param anchor - heading anchor or block reference, when present.
 * @param block - block id after `^`, when present.
 * @param context - note path and optional index links.
 * @returns which note to open, or which note to create for an unresolved target.
 */
export function resolveWikiTarget(
  target: string,
  anchor: string | undefined,
  block: string | undefined,
  context: LinkContext,
): WikiLinkAction {
  const resolvedAnchor = anchor ?? (block === undefined ? undefined : `^${block}`)
  if (target.length === 0) {
    return {
      kind: 'open',
      path: context.notePath,
      ...(resolvedAnchor === undefined ? {} : { anchor: resolvedAnchor }),
    }
  }
  const needle = normalizeLinkTarget(target)
  const links = context.links
  if (links !== undefined) {
    const link = links.find(candidate => normalizeLinkTarget(candidate.target) === needle)
    if (link !== undefined) {
      const path = link.path ?? link.candidates?.[0]
      if (path !== undefined && link.status !== 'unresolved') {
        const nextAnchor = resolvedAnchor ?? link.anchor ?? (link.block === undefined ? undefined : `^${link.block}`)
        return {
          kind: 'open',
          path,
          ...(nextAnchor === undefined ? {} : { anchor: nextAnchor }),
          ...(link.status === 'ambiguous' ? { ambiguous: true } : {}),
        }
      }
      return { kind: 'new', target: target.trim() }
    }
    return { kind: 'new', target: target.trim() }
  }
  // Without an index, a path-shaped target can only be opened by path.
  const clean = target.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (clean.includes('/') || /\.md$/i.test(clean)) {
    const path = /\.md$/i.test(clean) ? clean : `${clean}.md`
    return { kind: 'open', path, ...(resolvedAnchor === undefined ? {} : { anchor: resolvedAnchor }) }
  }
  return { kind: 'new', target: target.trim() }
}

/**
 * Resolve a Markdown link's `href` for Ctrl/Cmd+click activation.
 * External schemes open in a new tab; `#heading` stays in the note; relative
 * `.md` paths resolve through the note index; other relative links map to vault
 * assets.
 * @param raw - authored URL inside `(...)`.
 * @param context - note path and optional index links.
 * @returns the action to run, or undefined when the link has no destination.
 */
export function resolveMarkdownHref(raw: string, context: LinkContext): LinkAction | undefined {
  const value = raw.trim().replace(/^<|>$/g, '')
  if (value.length === 0) return undefined
  if (value.startsWith('#')) {
    const anchor = value.slice(1)
    return { kind: 'open', path: context.notePath, ...(anchor.length === 0 ? {} : { anchor }) }
  }
  if (SCHEME.test(value) && !/^[a-z]:[\\/]/i.test(value)) return { kind: 'external', href: value }
  const [pathPart, anchorPart] = value.split('#', 2)
  const path = pathPart ?? ''
  if (path.length === 0) return undefined
  if (IMAGE_EXT.test(path)) return { kind: 'external', href: resolveMarkdownImageUrl(path, context.notePath) }
  const decoded = safeDecode(path)
  const notePath = decoded.startsWith('./') || decoded.startsWith('../')
    ? joinVaultPath(noteFolderOf(context.notePath), decoded)
    : decoded.replace(/^\/+/, '')
  if (/\.md$/i.test(notePath)) {
    const action = resolveWikiTarget(notePath.replace(/\.md$/i, ''), anchorPart, undefined, context)
    return action.kind === 'new' ? { kind: 'open', path: notePath, ...(anchorPart === undefined ? {} : { anchor: anchorPart }) } : action
  }
  return undefined
}
