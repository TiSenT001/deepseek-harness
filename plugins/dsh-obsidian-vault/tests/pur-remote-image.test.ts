/**
 * Remote link import: page URLs are reduced to their Open Graph image, and
 * local/private URLs are rejected before any request is made.
 * @module dsh-obsidian-vault/tests/pur-remote-image
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractRemoteImageUrl, isPublicRemoteUrl } from '../src/vault/remote-image.ts'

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
