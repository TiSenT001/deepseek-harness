/**
 * Remote image capture for the canvas link importer. A pasted page URL is not
 * itself an image, so the page is read for its Open Graph image before the
 * bytes are stored as a canvas asset. This also bypasses browser hotlink and
 * CORS failures that make a direct `<img src>` stay blank.
 * @module dsh-obsidian-vault/vault/remote-image
 */

/** Longest image accepted from a remote URL. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024

/** Longest HTML document read while looking for an image URL. */
const MAX_HTML_BYTES = 2 * 1024 * 1024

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
 * Find the best image URL in an HTML document.
 * @param html - page markup.
 * @param baseUrl - page URL used to resolve relative image URLs.
 * @returns the resolved URL, or undefined when the page advertises no image.
 */
export function extractRemoteImageUrl(html: string, baseUrl: string): string | undefined {
  const meta = /<meta\b[^>]*>/gi
  const candidates: string[] = []
  for (const tag of html.match(meta) ?? []) {
    const property = attributeOf(tag, 'property') ?? attributeOf(tag, 'name')
    const content = attributeOf(tag, 'content')
    if (content === undefined) continue
    const key = property?.toLowerCase()
    if (key === 'og:image' || key === 'og:image:url' || key === 'og:image:secure_url' || key === 'twitter:image') {
      candidates.push(content)
    }
  }
  // Fall back to the first JSON-LD image when the page has no Open Graph tag.
  const jsonLd = /"image"\s*:\s*(?:\[\s*"([^"]+)"|"([^"]+)")/i.exec(html)
  if (jsonLd !== null) candidates.push(jsonLd[1] ?? jsonLd[2] ?? '')
  for (const candidate of candidates) {
    try {
      const resolved = new URL(candidate, baseUrl)
      if (isPublicRemoteUrl(resolved.href)) return resolved.href
    } catch {
      // A malformed candidate is not an image; try the next one.
    }
  }
  return undefined
}

/**
 * Fetch an image URL, or the Open Graph image of an HTML page.
 * @param input - public HTTP(S) page or image URL.
 * @returns the image, or undefined when the URL yields no usable image.
 */
export async function fetchRemoteImage(input: string): Promise<RemoteImage | undefined> {
  if (!isPublicRemoteUrl(input)) return undefined
  const first = await fetchLimited(input, MAX_HTML_BYTES * 16)
  if (first === undefined) return undefined
  if (!isPublicRemoteUrl(first.url)) return undefined
  if (first.contentType.startsWith('image/')) return imageOf(first)
  if (first.contentType.includes('html') || first.contentType.includes('text/plain') || first.contentType === '') {
    const imageUrl = extractRemoteImageUrl(new TextDecoder().decode(first.bytes.subarray(0, MAX_HTML_BYTES)), first.url)
    if (imageUrl === undefined) return undefined
    const second = await fetchLimited(imageUrl, MAX_IMAGE_BYTES)
    if (second === undefined || !isPublicRemoteUrl(second.url) || !second.contentType.startsWith('image/')) return undefined
    return imageOf(second)
  }
  return undefined
}

interface FetchedBytes {
  readonly bytes: Uint8Array
  readonly contentType: string
  readonly url: string
}

/**
 * Fetch one URL with a size ceiling.
 * @param url - absolute URL.
 * @param limit - largest accepted body.
 * @returns the bytes, or undefined for a non-success or oversized response.
 */
async function fetchLimited(url: string, limit: number): Promise<FetchedBytes | undefined> {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    })
    if (!response.ok) return undefined
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    const length = Number(response.headers.get('content-length') ?? '')
    if (Number.isFinite(length) && length > limit) return undefined
    const buffer = new Uint8Array(await response.arrayBuffer())
    if (buffer.length === 0 || buffer.length > limit) return undefined
    return { bytes: buffer, contentType, url: response.url || url }
  } catch {
    return undefined
  }
}

/**
 * Build a stored image from a fetched response, deriving its extension from the
 * media type or the URL.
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
  const type = contentType.replace('image/', '').replace('jpg', 'jpeg')
  if (type === 'jpeg' || type === 'png' || type === 'gif' || type === 'webp' || type === 'bmp' || type === 'avif') return type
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
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = pattern.exec(tag)
  return match?.[1] ?? match?.[2] ?? match?.[3]
}
