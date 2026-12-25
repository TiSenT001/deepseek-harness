/**
 * Remote link import: page URLs are reduced to their Open Graph image, and
 * local/private URLs are rejected before any request is made.
 * @module dsh-obsidian-vault/tests/pur-remote-image
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractRemoteImageUrl, fetchRemoteImage, isPublicRemoteUrl, sniffImageType } from '../src/vault/remote-image.ts'

test('public HTTP(S) URLs are allowed and local/private URLs are not', () => {
  assert.equal(isPublicRemoteUrl('https://www.pinterest.com/pin/1027305392828480/'), true)
  assert.equal(isPublicRemoteUrl('https://i.pinimg.com/736x/ab/cd/ef.jpg'), true)
  assert.equal(isPublicRemoteUrl('http://localhost/image.png'), false)
  assert.equal(isPublicRemoteUrl('http://127.0.0.1/image.png'), false)
  assert.equal(isPublicRemoteUrl('http://192.168.1.2/image.png'), false)
  assert.equal(isPublicRemoteUrl('file:///etc/passwd'), false)
})

test('an Open Graph image is extracted and resolved against the page', () => {
  const html = '<html><head><meta property="og:image" content="/images/ref.jpg"></head></html>'
  assert.equal(extractRemoteImageUrl(html, 'https://example.com/pin/1'), 'https://example.com/images/ref.jpg')
})

test('a Twitter image is used when Open Graph is absent', () => {
  const html = '<meta name="twitter:image" content="https://cdn.example.com/ref.png">'
  assert.equal(extractRemoteImageUrl(html, 'https://example.com/pin/1'), 'https://cdn.example.com/ref.png')
})

test('a page without an image yields no URL', () => {
  assert.equal(extractRemoteImageUrl('<html><body>no picture</body></html>', 'https://example.com'), undefined)
})

test('a private Open Graph image is ignored', () => {
  const html = '<meta property="og:image" content="http://127.0.0.1/secret.png">'
  assert.equal(extractRemoteImageUrl(html, 'https://example.com'), undefined)
})

test('a remote URL with credentials is not a public image source', () => {
  assert.equal(isPublicRemoteUrl('https://user:pass@example.com/image.png'), false)
  assert.equal(isPublicRemoteUrl('http://172.16.0.5/image.png'), false)
  assert.equal(isPublicRemoteUrl('http://172.32.0.5/image.png'), true)
  assert.equal(isPublicRemoteUrl('http://169.254.169.254/latest/meta-data'), false)
  assert.equal(isPublicRemoteUrl('http://[::1]/image.png'), false)
  assert.equal(isPublicRemoteUrl('javascript:alert(1)'), false)
})

test('Pinterest-style meta tags with content first are extracted', () => {
  const html = '<head><meta content="https://i.pinimg.com/736x/1f/62/d9/1f62d9030304efb9ee1f530eccf34d01.jpg" data-app="true" name="og:image" property="og:image"/></head>'
  assert.equal(extractRemoteImageUrl(html, 'https://www.pinterest.com/pin/480688960251773589/'), 'https://i.pinimg.com/736x/1f/62/d9/1f62d9030304efb9ee1f530eccf34d01.jpg')
})

test('twitter:image:src, image_src links and itemprop images are used as fallbacks', () => {
  const twitter = '<meta name="twitter:image:src" content="https://cdn.example.com/tw.jpg">'
  assert.equal(extractRemoteImageUrl(twitter, 'https://example.com/pin/1'), 'https://cdn.example.com/tw.jpg')

  const link = '<link rel="image_src" href="//cdn.example.com/link.jpg">'
  assert.equal(extractRemoteImageUrl(link, 'https://example.com/pin/1'), 'https://cdn.example.com/link.jpg')

  const metaItemprop = '<meta itemprop="image" content="/media/item.png">'
  assert.equal(extractRemoteImageUrl(metaItemprop, 'https://example.com/pin/1'), 'https://example.com/media/item.png')

  const imgItemprop = '<img itemprop="image" src="https://cdn.example.com/content.jpg">'
  assert.equal(extractRemoteImageUrl(imgItemprop, 'https://example.com/pin/1'), 'https://cdn.example.com/content.jpg')
})

test('HTML entities in image URLs are decoded before resolution', () => {
  const html = '<meta property="og:image" content="https://cdn.example.com/image.jpg?w=736&amp;h=1104">'
  assert.equal(extractRemoteImageUrl(html, 'https://example.com/pin/1'), 'https://cdn.example.com/image.jpg?w=736&h=1104')
})

test('protocol-relative and relative Open Graph images resolve against the page', () => {
  const protocolRelative = '<meta property="og:image" content="//cdn.example.com/ref.jpg">'
  assert.equal(extractRemoteImageUrl(protocolRelative, 'https://example.com/pin/1'), 'https://cdn.example.com/ref.jpg')
  const relative = '<meta property="og:image" content="../images/ref.jpg">'
  assert.equal(extractRemoteImageUrl(relative, 'https://example.com/pin/1'), 'https://example.com/images/ref.jpg')
})

test('JSON-LD images are unescaped, including arrays and image objects', () => {
  const escaped = '<script type="application/ld+json">{"@type":"SocialMediaPosting","image":"https:\\/\\/cdn.example.com\\/ld.jpg"}</script>'
  assert.equal(extractRemoteImageUrl(escaped, 'https://example.com/pin/1'), 'https://cdn.example.com/ld.jpg')

  const array = '<script type="application/ld+json">{"image":["https://cdn.example.com/first.jpg","https://cdn.example.com/second.jpg"]}</script>'
  assert.equal(extractRemoteImageUrl(array, 'https://example.com/pin/1'), 'https://cdn.example.com/first.jpg')

  const object = '<script type="application/ld+json">{"image":{"@type":"ImageObject","url":"https://cdn.example.com/object.jpg"}}</script>'
  assert.equal(extractRemoteImageUrl(object, 'https://example.com/pin/1'), 'https://cdn.example.com/object.jpg')
})

test('structured data blocks win over inline script text and Og tags win over both', () => {
  const withLd = '<meta content="https://cdn.example.com/og.jpg" property="og:image">'
    + '<script type="application/ld+json">{"image":"https://cdn.example.com/ld.jpg"}</script>'
    + '<script>var config = {"image": "https://evil.example.com/tracker.js"}</script>'
  assert.equal(extractRemoteImageUrl(withLd, 'https://example.com/pin/1'), 'https://cdn.example.com/og.jpg')

  const ldOnly = '<script type="application/ld+json">{"image":"https://cdn.example.com/ld.jpg"}</script>'
    + '<script>var config = {"image": "https://evil.example.com/tracker.js"}</script>'
  assert.equal(extractRemoteImageUrl(ldOnly, 'https://example.com/pin/1'), 'https://cdn.example.com/ld.jpg')
})

test('inline data and non-public image candidates are skipped', () => {
  const inline = '<meta property="og:image" content="data:image/png;base64,AAAA"><meta name="twitter:image" content="https://cdn.example.com/real.jpg">'
  assert.equal(extractRemoteImageUrl(inline, 'https://example.com/pin/1'), 'https://cdn.example.com/real.jpg')
  assert.equal(extractRemoteImageUrl('<meta property="og:image" content="javascript:alert(1)">', 'https://example.com'), undefined)
})

test('image bytes are recognized from their magic numbers', () => {
  assert.equal(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
  assert.equal(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(sniffImageType(new TextEncoder().encode('GIF89a....')), 'image/gif')
  assert.equal(sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp')
  assert.equal(sniffImageType(new Uint8Array([0x42, 0x4d, 0x36, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x36, 0x00, 0x00, 0x00, 0x28, 0x00])), 'image/bmp')
  assert.equal(sniffImageType(new TextEncoder().encode('\0\0\0\x18ftypavif')), 'image/avif')
  assert.equal(sniffImageType(new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x01, 0x00])), 'image/x-icon')
  assert.equal(sniffImageType(new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml')
  assert.equal(sniffImageType(new TextEncoder().encode('<!doctype html><html></html>')), undefined)
  assert.equal(sniffImageType(new Uint8Array(0)), undefined)
})

test('non-public inputs are rejected before any request', async () => {
  assert.equal(await fetchRemoteImage('http://127.0.0.1/image.png'), undefined)
  assert.equal(await fetchRemoteImage('file:///etc/passwd'), undefined)
})
