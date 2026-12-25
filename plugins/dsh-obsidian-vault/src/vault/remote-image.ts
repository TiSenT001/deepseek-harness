/**
 * Remote image capture for the canvas link importer. A pasted page URL is not
 * itself an image, so the page is read for its Open Graph image before the
 * bytes are stored as a canvas asset. This also bypasses browser hotlink and
 * CORS failures that make a direct `<img src>` stay blank.
 * @module dsh-obsidian-vault/vault/remote-image
 */
import { fetchRemote } from './proxy-fetch.ts'
import type { ProxyRuntime } from './proxy-fetch.ts'

/** Longest image accepted from a remote URL. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024

/** Longest HTML document read while looking for an image URL. */
const MAX_HTML_BYTES = 2 * 1024 * 1024

/** Wall-clock ceiling for one page or image request. */
const REMOTE_TIMEOUT_MS = 15_000

/** Redirect hops followed per request. */
const MAX_REDIRECTS = 4

/** Browser user agent; some image hosts refuse non-browser clients. */
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/** Accept header for the first request, which may be a page or an image. */
const PAGE_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'

/** Accept header for the image request after a page advertises one. */
const IMAGE_ACCEPT = 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'

/** Open Graph, Twitter and microdata keys that name a page's representative image. */
const IMAGE_META_KEYS: ReadonlySet<string> = new Set([
  'og:image',
  'og:image:url',
  'og:image:secure_url',
  'twitter:image',
  'twitter:image:src',
  'twitter:image:url',
])

/** JSON-LD `image` value: a string, the first item of an array, or an object's URL. */
const JSON_LD_IMAGE = /"image"\s*:\s*(?:\[\s*)?(?:"((?:[^"\\]|\\.)*)"|\{[^{}]*?"(?:url|contentUrl)"\s*:\s*"((?:[^"\\]|\\.)*)")/gi

/** A fetched image ready to be stored as a canvas asset. */
export interface RemoteImage {
  /** Image bytes. */
  readonly bytes: Uint8Array
  /** Image media type. */
  readonly contentType: string
  /** File name derived from the image URL. */
  readonly name: string
  /** Final URL after redirects. */
  readonly sourceUrl: string
}

/** Proxy and TLS overrides for remote capture; production callers omit them. */
export interface RemoteImageOptions {
  /** Proxy discovery override; defaults to the environment and the Windows system proxy. */
  readonly runtime?: ProxyRuntime
  /** Extra TLS trust anchors for CONNECT tunnels. */
  readonly tlsCa?: string | Buffer
}

/**
 * Reject URLs that point at the local machine or a private network.
 * @param value - candidate URL.
 * @returns true for public HTTP(S) URLs.
 */
export function isPublicRemoteUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (url.username !== '' || url.password !== '') return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
  if (host === '::1' || host === '0.0.0.0') return false
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4 !== null) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254)) return false
    if (a === 192 && b === 168) return false
    if (a === 172 && b >= 16 && b <= 31) return false
  }
  return true
}

/**
 * Recognize an image media type from its leading bytes. A mislabelled
 * `application/octet-stream` image still passes, and a page body sent as
 * `image/*` does not.
 * @param bytes - response bytes.
 * @returns the media type, or undefined when the bytes are not an image.
 */
export function sniffImageType(bytes: Uint8Array): string | undefined {
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  const gif = asciiAt(bytes, 0, 6)
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif'
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') return 'image/webp'
  if (asciiAt(bytes, 0, 2) === 'BM' && bytes.length > 14 && bytes[6] === 0 && bytes[7] === 0 && bytes[8] === 0 && bytes[9] === 0) return 'image/bmp'
  if (asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4)
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
  }
  if (startsWithBytes(bytes, [0x00, 0x00, 0x01, 0x00])) return 'image/x-icon'
  if (looksLikeSvg(bytes)) return 'image/svg+xml'
  return undefined
}

/**
 * Find the best image URL in an HTML document.
 * @param html - page markup.
 * @param baseUrl - page URL used to resolve relative image URLs.
 * @returns the resolved URL, or undefined when the page advertises no image.
 */
export function extractRemoteImageUrl(html: string, baseUrl: string): string | undefined {
  const candidates: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const content = attributeOf(tag, 'content')
    if (content === undefined || content.trim() === '') continue
    const key = (attributeOf(tag, 'property') || attributeOf(tag, 'name'))?.trim().toLowerCase()
    const itemprop = attributeOf(tag, 'itemprop')?.trim().toLowerCase()
    if ((key !== undefined && IMAGE_META_KEYS.has(key)) || itemprop === 'image') candidates.push(content)
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = attributeOf(tag, 'rel')?.trim().toLowerCase().split(/\s+/) ?? []
    const itemprop = attributeOf(tag, 'itemprop')?.trim().toLowerCase()
    if (!rel.includes('image_src') && itemprop !== 'image') continue
    const href = attributeOf(tag, 'href')
    if (href !== undefined && href.trim() !== '') candidates.push(href)
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const itemprop = attributeOf(tag, 'itemprop')?.trim().toLowerCase()
    const key = (attributeOf(tag, 'property') || attributeOf(tag, 'name'))?.trim().toLowerCase()
    if (itemprop !== 'image' && (key === undefined || !IMAGE_META_KEYS.has(key))) continue
    const src = attributeOf(tag, 'src')
    if (src !== undefined && src.trim() !== '') candidates.push(src)
  }
  // JSON-LD is the fallback when the page has no Open Graph tag. Restrict the
  // scan to JSON-LD blocks when the page has them, so inline scripts are not
  // mistaken for structured data.
  const ldBlocks = [...html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1] ?? '')
  for (const source of ldBlocks.length > 0 ? ldBlocks : [html]) {
    for (const match of source.matchAll(JSON_LD_IMAGE)) {
      const raw = match[1] ?? match[2]
      if (raw !== undefined && raw !== '') candidates.push(decodeJsonString(raw))
    }
  }
  const seen = new Set<string>()
  for (const raw of candidates) {
    const candidate = decodeHtmlEntities(raw).trim()
    if (candidate === '' || /^data:/i.test(candidate)) continue
    let resolved: URL
    try {
      resolved = new URL(candidate, baseUrl)
    } catch {
      // A malformed candidate is not an image; try the next one.
      continue
    }
    if (!isPublicRemoteUrl(resolved.href) || seen.has(resolved.href)) continue
    seen.add(resolved.href)
    return resolved.href
  }
  return undefined
}

/**
 * Fetch an image URL, or the Open Graph image of an HTML page.
 * @param input - public HTTP(S) page or image URL.
 * @param options - proxy and TLS overrides for tests and private networks.
 * @returns the image, or undefined when the URL yields no usable image.
 */
export async function fetchRemoteImage(input: string, options: RemoteImageOptions = {}): Promise<RemoteImage | undefined> {
  if (!isPublicRemoteUrl(input)) return undefined
  const first = await fetchLimited(input, MAX_IMAGE_BYTES, PAGE_ACCEPT, options)
  if (first === undefined) return undefined
  if (!isPublicRemoteUrl(first.url)) return undefined
  const firstType = imageTypeFor(first.contentType, first.bytes)
  if (firstType !== undefined) return imageOf({ ...first, contentType: firstType })
  if (!isPageResponse(first)) return undefined
  const imageUrl = extractRemoteImageUrl(new TextDecoder().decode(first.bytes.subarray(0, MAX_HTML_BYTES)), first.url)
  if (imageUrl === undefined) return undefined
  const second = await fetchLimited(imageUrl, MAX_IMAGE_BYTES, IMAGE_ACCEPT, options)
  if (second === undefined || !isPublicRemoteUrl(second.url)) return undefined
  const secondType = imageTypeFor(second.contentType, second.bytes)
  if (secondType === undefined) return undefined
  return imageOf({ ...second, contentType: secondType })
}

interface FetchedBytes {
  readonly bytes: Uint8Array
  readonly contentType: string
  readonly url: string
}

/**
 * Fetch one URL with a size ceiling and proxy awareness.
 * @param url - absolute URL.
 * @param limit - largest accepted body.
 * @param accept - `Accept` header for this request.
 * @param options - proxy and TLS overrides.
 * @returns the bytes, or undefined for a non-success or oversized response.
 */
async function fetchLimited(url: string, limit: number, accept: string, options: RemoteImageOptions): Promise<FetchedBytes | undefined> {
  const response = await fetchRemote(url, {
    acceptUrl: isPublicRemoteUrl,
    maxBytes: limit,
    timeoutMs: REMOTE_TIMEOUT_MS,
    maxRedirects: MAX_REDIRECTS,
    headers: {
      'user-agent': USER_AGENT,
      accept,
      'accept-encoding': 'identity',
    },
    ...(options.runtime === undefined ? {} : { runtime: options.runtime }),
    ...(options.tlsCa === undefined ? {} : { tlsCa: options.tlsCa }),
  })
  if (response === undefined) return undefined
  return { bytes: response.bytes, contentType: response.contentType, url: response.url }
}

/**
 * Resolve the media type of a response, trusting known image bytes over the
 * header and refusing page markup that claims to be an image.
 * @param contentType - lower-case response media type.
 * @param bytes - response bytes.
 * @returns the image media type, or undefined.
 */
function imageTypeFor(contentType: string, bytes: Uint8Array): string | undefined {
  const sniffed = sniffImageType(bytes)
  if (sniffed !== undefined) return sniffed
  if (looksLikeMarkup(bytes)) return undefined
  return contentType.startsWith('image/') ? contentType : undefined
}

/**
 * Tell whether a non-image response is an HTML page whose metadata can be read.
 * @param fetched - response bytes and media type.
 * @returns true for HTML, plain text and untyped HTML-looking bodies.
 */
function isPageResponse(fetched: FetchedBytes): boolean {
  const type = fetched.contentType
  if (type.includes('html') || type.includes('text/plain')) return true
  if (type === '' || type === 'application/octet-stream') return looksLikeHtml(fetched.bytes)
  return false
}

/**
 * Tell whether the first bytes open an HTML document.
 * @param bytes - response bytes.
 * @returns true when the body starts like HTML markup.
 */
function looksLikeHtml(bytes: Uint8Array): boolean {
  const head = leadingText(bytes, 512).replace(/^\uFEFF/, '').trimStart().toLowerCase()
  for (const prefix of ['<!doctype', '<html', '<head', '<body', '<meta', '<link', '<script', '<title', '<!--']) {
    if (head.startsWith(prefix)) return true
  }
  return false
}

/**
 * Tell whether the first bytes open markup or JSON rather than an image the
 * browser could decode; such a body cannot be a picture even when the header
 * claims one.
 * @param bytes - response bytes.
 * @returns true for HTML, XML-free markup and JSON-looking bodies.
 */
function looksLikeMarkup(bytes: Uint8Array): boolean {
  const head = leadingText(bytes, 256).trimStart().toLowerCase()
  for (const prefix of ['<!doctype', '<html', '<head', '<body', '<meta', '<link', '<script', '<title', '<!--', '{', '[']) {
    if (head.startsWith(prefix)) return true
  }
  return false
}

/**
 * Tell whether the body opens an SVG document.
 * @param bytes - response bytes.
 * @returns true when the text starts with `<svg` or an XML prolog followed by it.
 */
function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = leadingText(bytes, 1024).replace(/^\uFEFF/, '').trimStart().toLowerCase()
  if (head.startsWith('<svg')) return true
  return (head.startsWith('<?xml') || head.startsWith('<!doctype svg')) && head.includes('<svg')
}

/**
 * Decode the leading bytes of a body as UTF-8 text.
 * @param bytes - response bytes.
 * @param limit - largest prefix to decode.
 * @returns the decoded prefix.
 */
function leadingText(bytes: Uint8Array, limit: number): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, limit))
}

/**
 * Build a stored image from a fetched response, deriving its extension from
 * the media type or the URL.
 * @param fetched - response bytes and URL.
 * @returns the remote image.
 */
function imageOf(fetched: FetchedBytes): RemoteImage {
  const extension = extensionFor(fetched.contentType, fetched.url)
  const stem = safeStem(fetched.url)
  return {
    bytes: fetched.bytes,
    contentType: fetched.contentType,
    name: `${stem}.${extension}`,
    sourceUrl: fetched.url,
  }
}

/**
 * Pick a file extension from the media type, then the URL.
 * @param contentType - response media type.
 * @param url - source URL.
 * @returns a lower-case extension without the dot.
 */
function extensionFor(contentType: string, url: string): string {
  const type = contentType.replace('image/', '')
  if (type === 'jpeg' || type === 'jpg' || type === 'png' || type === 'gif' || type === 'webp' || type === 'bmp' || type === 'avif' || type === 'svg+xml') {
    return type === 'svg+xml' ? 'svg' : type === 'jpg' ? 'jpeg' : type
  }
  const match = /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(url)
  return match?.[1]?.toLowerCase() ?? 'jpg'
}

/**
 * A conservative file stem from the source URL.
 * @param url - source URL.
 * @returns the stem.
 */
function safeStem(url: string): string {
  try {
    const name = new URL(url).pathname.split('/').pop() ?? ''
    const stem = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^a-z0-9_-]+/gi, '-')
    return stem.length === 0 ? 'remote-image' : stem.slice(0, 64)
  } catch {
    return 'remote-image'
  }
}

/**
 * Read one attribute from an HTML tag.
 * @param tag - tag markup.
 * @param name - attribute name.
 * @returns the attribute value, unquoted.
 */
function attributeOf(tag: string, name: string): string | undefined {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = pattern.exec(tag)
  return match?.[1] ?? match?.[2] ?? match?.[3]
}

/**
 * Decode the HTML entities that appear in attribute values and URL query
 * strings: `&amp;` and friends plus numeric references.
 * @param value - raw attribute text.
 * @returns the decoded text.
 */
function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (entity, body: string) => {
    const name = body.toLowerCase()
    if (name === 'amp') return '&'
    if (name === 'quot') return '"'
    if (name === 'apos') return "'"
    if (name === 'lt') return '<'
    if (name === 'gt') return '>'
    const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10)
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return entity
    try {
      return String.fromCodePoint(code)
    } catch {
      return entity
    }
  })
}

/**
 * Decode a JSON string literal captured without its outer quotes, including
 * `\/` escapes common in JSON-LD image URLs.
 * @param value - captured literal text.
 * @returns the decoded string.
 */
function decodeJsonString(value: string): string {
  let parsed: unknown = undefined
  try {
    parsed = JSON.parse(`"${value}"`)
  } catch {
    // Not valid JSON escaping; fall back to the common `\/` form.
  }
  if (typeof parsed === 'string') return parsed
  return value.replace(/\\\//g, '/')
}

/**
 * Compare the first bytes of a body with a signature.
 * @param bytes - response bytes.
 * @param signature - expected leading byte values.
 * @returns true when every byte matches.
 */
function startsWithBytes(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[index] !== signature[index]) return false
  }
  return true
}

/**
 * Read ASCII bytes as a string at an offset, for format signatures.
 * @param bytes - response bytes.
 * @param offset - first byte index.
 * @param length - number of bytes.
 * @returns the ASCII text, or an empty string when out of range.
 */
function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return ''
  let text = ''
  for (let index = offset; index < offset + length; index += 1) {
    const byte = bytes[index]
    if (byte === undefined || byte > 0x7f) return ''
    text += String.fromCharCode(byte)
  }
  return text
}
