/**
 * Link import flows: drop/paste/URL-dialog classification and insertion. Remote
 * pages and image URLs are captured through the host asset route; a URL that
 * yields no image becomes a web-link card and a raw remote image is never
 * inserted. Kernel classification stays pure and the existing note, path,
 * wiki, video and text precedence is unchanged.
 * @module dsh-obsidian-vault/tests/pur-link-drop
 */
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { PurController, classifyDropText, imageUrlFromHtml } from '../src/pur-kernel/index.ts'
import type { PurControllerEffect, PurElement } from '../src/pur-kernel/index.ts'
import {
  dropIntoCanvas,
  insertUrlInput,
  isVideoUrl,
  pasteIntoCanvas,
} from '../src/client/pur/paste-drop.ts'
import type {
  PurDropEvent,
  PurInsertDeps,
  PurPasteEvent,
} from '../src/client/pur/paste-drop.ts'
import { imageCardSize } from '../src/client/pur/image-layout.ts'
import { LABELS, envOf } from './helpers/pur-adapter-fixtures.ts'

const PAGE_URL = 'https://www.pinterest.com/pin/480688960251773589/'
const IMAGE_URL = 'https://i.pinimg.com/736x/1f/62/d9/1f62d9030304efb9ee1f530eccf34d01.jpg'
const DATA_IMAGE = 'data:image/png;base64,AAAA'

/** Result the fake host route returns for one `pur/fetch-image` request. */
interface RemoteResult {
  readonly ok: boolean
  readonly ref?: string
  readonly width?: number
  readonly height?: number
}

/** Requests the client made, by URL. */
let fetchCalls: string[] = []
/** Remote URLs posted to `pur/fetch-image`, in order. */
let imageRequests: string[] = []
/** Per-test answer for `pur/fetch-image`. */
let behavior: (url: string) => RemoteResult = () => ({ ok: true, ref: 'pur-asset:test', width: 1000, height: 750 })

const originalFetch = globalThis.fetch

beforeEach(() => {
  fetchCalls = []
  imageRequests = []
  behavior = () => ({ ok: true, ref: 'pur-asset:test', width: 1000, height: 750 })
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    fetchCalls.push(url)
    let source = ''
    if (typeof init?.body === 'string') {
      const parsed: unknown = JSON.parse(init.body)
      if (typeof parsed === 'object' && parsed !== null && 'url' in parsed) {
        source = typeof parsed.url === 'string' ? parsed.url : ''
      }
    }
    if (url.endsWith('/pur/fetch-image')) {
      imageRequests.push(source)
      const result = behavior(source)
      if (result.ok) {
        return new Response(JSON.stringify({
          ref: result.ref ?? 'pur-asset:test',
          ...(result.width === undefined ? {} : { width: result.width }),
          ...(result.height === undefined ? {} : { height: result.height }),
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({ error: 'no image found at the URL' }), { status: 502, headers: { 'content-type': 'application/json' } })
    }
    return new Response(JSON.stringify({ error: `unexpected route ${url}` }), { status: 404, headers: { 'content-type': 'application/json' } })
  }
})

after(() => {
  globalThis.fetch = originalFetch
})

/** A drop event with the three string payloads. */
function dropEvent(payload: { uriList?: string; html?: string; plainText?: string }): PurDropEvent {
  return {
    clientX: 120,
    clientY: 80,
    currentTarget: null,
    dataTransfer: {
      files: [],
      getData: (format: string) => {
        if (format === 'text/uri-list') return payload.uriList ?? ''
        if (format === 'text/html') return payload.html ?? ''
        if (format === 'text/plain') return payload.plainText ?? ''
        return ''
      },
    },
    preventDefault: () => undefined,
  }
}

/** A paste event with text/HTML and optional clipboard items. */
function pasteEvent(payload: { text?: string; html?: string }): PurPasteEvent {
  return {
    clipboardData: {
      getData: (format: string) => {
        if (format === 'text/plain') return payload.text ?? ''
        if (format === 'text/html') return payload.html ?? ''
        return ''
      },
      items: [],
    },
    preventDefault: () => undefined,
  }
}

/** Fresh controller, recorded effects and insert deps. */
function setup(): { controller: PurController; effects: PurControllerEffect[]; deps: PurInsertDeps } {
  const controller = new PurController(envOf(), LABELS)
  const effects: PurControllerEffect[] = []
  const deps: PurInsertDeps = {
    webLinkCard: 'Web Link',
    resolveNote: async () => null,
    run: (batch) => {
      effects.push(...batch)
    },
  }
  return { controller, effects, deps }
}

/** Wait until at least `count` elements are on the canvas. */
async function waitForElements(controller: PurController, count: number): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (controller.state.elements.length >= count) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.fail(`expected ${count} element(s), saw ${controller.state.elements.length}`)
}

/** Let pending asynchronous insertions settle when none should insert. */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 40))
}

/** The single element on the canvas. */
function onlyElement(controller: PurController): PurElement {
  assert.equal(controller.state.elements.length, 1, 'exactly one card expected')
  const element = controller.state.elements[0]
  assert.ok(element !== undefined)
  return element
}

const FAIL: RemoteResult = { ok: false }

test('kernel: a dropped page URL is a web link', () => {
  assert.deepEqual(
    classifyDropText({ uriList: PAGE_URL, html: '', plainText: PAGE_URL }, isVideoUrl),
    { kind: 'web-url', url: PAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: '<a href="https://www.pinterest.com/pin/1/">pin</a>', plainText: PAGE_URL }, isVideoUrl),
    { kind: 'web-url', url: PAGE_URL },
  )
})

test('kernel: a dropped HTML image keeps the page URL as fallback and OG source', () => {
  assert.deepEqual(
    classifyDropText({ uriList: PAGE_URL, html: `<img src="${IMAGE_URL}">`, plainText: PAGE_URL }, isVideoUrl),
    { kind: 'image-url', url: IMAGE_URL, pageUrl: PAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: `<img src="${IMAGE_URL}">`, plainText: PAGE_URL }, isVideoUrl),
    { kind: 'image-url', url: IMAGE_URL, pageUrl: PAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: `<img src="${IMAGE_URL}">`, plainText: '' }, isVideoUrl),
    { kind: 'image-url', url: IMAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: `<img src="${DATA_IMAGE}">`, plainText: '' }, isVideoUrl),
    { kind: 'image-url', url: DATA_IMAGE },
  )
})

test('kernel: HTML images decode entities and ignore data-src placeholders', () => {
  const html = `<img data-src="https://cdn.example.test/placeholder.jpg" src="https://cdn.example.test/real.jpg?w=736&amp;h=1104">`
  assert.equal(imageUrlFromHtml(html), 'https://cdn.example.test/real.jpg?w=736&h=1104')
  assert.deepEqual(
    classifyDropText({ uriList: '', html, plainText: '' }, isVideoUrl),
    { kind: 'image-url', url: 'https://cdn.example.test/real.jpg?w=736&h=1104' },
  )
})

test('kernel: relative and inline HTML images give way to the page URL', () => {
  assert.deepEqual(
    classifyDropText({ uriList: PAGE_URL, html: '<img src="/static/thumb.jpg">', plainText: '' }, isVideoUrl),
    { kind: 'web-url', url: PAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: PAGE_URL, html: `<img src="${DATA_IMAGE}">`, plainText: '' }, isVideoUrl),
    { kind: 'web-url', url: PAGE_URL },
  )
})

test('kernel: a dropped image URL and a separate page URL keep both', () => {
  assert.deepEqual(
    classifyDropText({ uriList: IMAGE_URL, html: '', plainText: PAGE_URL }, isVideoUrl),
    { kind: 'image-url', url: IMAGE_URL, pageUrl: PAGE_URL },
  )
  assert.deepEqual(
    classifyDropText({ uriList: IMAGE_URL, html: '', plainText: '' }, isVideoUrl),
    { kind: 'image-url', url: IMAGE_URL },
  )
})

test('kernel: video, note, path, wiki and text drops keep their precedence', () => {
  assert.deepEqual(
    classifyDropText({ uriList: 'https://www.youtube.com/watch?v=abc', html: '', plainText: '' }, isVideoUrl),
    { kind: 'video-url', url: 'https://www.youtube.com/watch?v=abc' },
  )
  assert.deepEqual(
    classifyDropText({ uriList: 'obsidian://open?file=Note', html: '', plainText: '' }, isVideoUrl),
    { kind: 'obsidian-note', fileParam: 'Note' },
  )
  assert.deepEqual(
    classifyDropText({ uriList: 'Notes/My%20Note.md', html: '', plainText: '' }, isVideoUrl),
    { kind: 'path-note', fileName: 'My Note' },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: '', plainText: '[[Another Note]]' }, isVideoUrl),
    { kind: 'wiki-note', linkText: 'Another Note' },
  )
  assert.deepEqual(
    classifyDropText({ uriList: '', html: '', plainText: 'hello world' }, isVideoUrl),
    { kind: 'text', text: 'hello world', w: 200, h: 60, bgColor: 'rgba(45,45,45,0.8)' },
  )
})

test('dropping a page URL stores the host image as an asset', async () => {
  const { controller, effects, deps } = setup()
  behavior = () => ({ ok: true, ref: 'pur-asset:pin', width: 1000, height: 750 })
  dropIntoCanvas(controller, dropEvent({ uriList: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'image')
  assert.equal(element.original, 'pur-asset:pin')
  const expected = imageCardSize({ w: 1000, h: 750 })
  assert.equal(element.w, expected.w)
  assert.equal(element.h, expected.h)
  assert.deepEqual(imageRequests, [PAGE_URL])
  assert.equal(fetchCalls.length, 1, 'one host request, no raw URL retry')
  assert.ok(effects.some((effect) => effect.type === 'render'))
})

test('dropping a page URL without an image falls back to a link card', async () => {
  const { controller, deps } = setup()
  behavior = () => FAIL
  dropIntoCanvas(controller, dropEvent({ uriList: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'note-link')
  assert.equal(element.type === 'note-link' ? element.link : '', PAGE_URL)
  assert.equal(element.type === 'note-link' ? element.content : '', 'Web Link')
  assert.deepEqual(imageRequests, [PAGE_URL])
  assert.equal(fetchCalls.length, 1, 'a failed capture must not be retried as a raw image')
})

test('dropping HTML with an image tries the image, then the page OG image', async () => {
  const { controller, deps } = setup()
  behavior = (url) => url === PAGE_URL
    ? { ok: true, ref: 'pur-asset:page', width: 800, height: 600 }
    : FAIL
  dropIntoCanvas(controller, dropEvent({ uriList: PAGE_URL, html: `<img src="${IMAGE_URL}">`, plainText: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'image')
  assert.equal(element.original, 'pur-asset:page')
  assert.deepEqual(imageRequests, [IMAGE_URL, PAGE_URL])
})

test('dropping HTML with an image falls back to the page link card when both fail', async () => {
  const { controller, deps } = setup()
  behavior = () => FAIL
  dropIntoCanvas(controller, dropEvent({ uriList: PAGE_URL, html: `<img src="${IMAGE_URL}">`, plainText: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'note-link')
  assert.equal(element.type === 'note-link' ? element.link : '', PAGE_URL)
  assert.deepEqual(imageRequests, [IMAGE_URL, PAGE_URL])
  assert.equal(controller.state.elements.filter((candidate) => candidate.type === 'image').length, 0, 'no raw remote image card')
})

test('dropping an HTML image without a page URL links the image URL, never a raw image', async () => {
  const { controller, deps } = setup()
  behavior = () => FAIL
  dropIntoCanvas(controller, dropEvent({ html: `<img src="${IMAGE_URL}">` }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'note-link')
  assert.equal(element.type === 'note-link' ? element.link : '', IMAGE_URL)
  assert.deepEqual(imageRequests, [IMAGE_URL])
})

test('dropping a direct image URL stores it or links it, never a raw image', async () => {
  const success = setup()
  behavior = (url) => ({ ok: true, ref: 'pur-asset:direct', width: 640, height: 480 })
  dropIntoCanvas(success.controller, dropEvent({ uriList: IMAGE_URL }), success.deps)
  await waitForElements(success.controller, 1)
  const stored = onlyElement(success.controller)
  assert.equal(stored.type, 'image')
  assert.equal(stored.original, 'pur-asset:direct')
  assert.deepEqual(imageRequests, [IMAGE_URL])

  imageRequests = []
  const failure = setup()
  behavior = () => FAIL
  dropIntoCanvas(failure.controller, dropEvent({ uriList: IMAGE_URL }), failure.deps)
  await waitForElements(failure.controller, 1)
  const linked = onlyElement(failure.controller)
  assert.equal(linked.type, 'note-link')
  assert.equal(linked.type === 'note-link' ? linked.link : '', IMAGE_URL)
  assert.deepEqual(imageRequests, [IMAGE_URL])
})

test('pasting a page URL captures the host image or becomes a link card', async () => {
  const success = setup()
  behavior = () => ({ ok: true, ref: 'pur-asset:pasted', width: 1000, height: 750 })
  pasteIntoCanvas(success.controller, pasteEvent({ text: PAGE_URL }), success.deps)
  await waitForElements(success.controller, 1)
  const image = onlyElement(success.controller)
  assert.equal(image.type, 'image')
  assert.equal(image.original, 'pur-asset:pasted')
  assert.deepEqual(imageRequests, [PAGE_URL])

  imageRequests = []
  const failure = setup()
  behavior = () => FAIL
  pasteIntoCanvas(failure.controller, pasteEvent({ text: PAGE_URL }), failure.deps)
  await waitForElements(failure.controller, 1)
  const linked = onlyElement(failure.controller)
  assert.equal(linked.type, 'note-link')
  assert.equal(linked.type === 'note-link' ? linked.link : '', PAGE_URL)
  assert.deepEqual(imageRequests, [PAGE_URL])
})

test('pasting an image URL stores it or links it, never a raw image', async () => {
  const failure = setup()
  behavior = () => FAIL
  pasteIntoCanvas(failure.controller, pasteEvent({ text: IMAGE_URL }), failure.deps)
  await waitForElements(failure.controller, 1)
  const linked = onlyElement(failure.controller)
  assert.equal(linked.type, 'note-link')
  assert.equal(linked.type === 'note-link' ? linked.link : '', IMAGE_URL)

  imageRequests = []
  const success = setup()
  behavior = () => ({ ok: true, ref: 'pur-asset:pasted-image', width: 500, height: 500 })
  pasteIntoCanvas(success.controller, pasteEvent({ text: IMAGE_URL }), success.deps)
  await waitForElements(success.controller, 1)
  const image = onlyElement(success.controller)
  assert.equal(image.type, 'image')
  assert.equal(image.original, 'pur-asset:pasted-image')
})

test('pasting HTML with an image tries the image, then the page OG image', async () => {
  const { controller, deps } = setup()
  behavior = (url) => url === PAGE_URL ? { ok: true, ref: 'pur-asset:page', width: 800, height: 600 } : FAIL
  pasteIntoCanvas(controller, pasteEvent({ html: `<img src="${IMAGE_URL}">`, text: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const element = onlyElement(controller)
  assert.equal(element.type, 'image')
  assert.equal(element.original, 'pur-asset:page')
  assert.deepEqual(imageRequests, [IMAGE_URL, PAGE_URL])
})

test('pasting an inline snapshot uses the page URL or inserts the snapshot locally', async () => {
  const { controller, deps } = setup()
  behavior = (url) => url === PAGE_URL ? { ok: true, ref: 'pur-asset:page', width: 800, height: 600 } : FAIL
  pasteIntoCanvas(controller, pasteEvent({ html: `<img src="${DATA_IMAGE}">`, text: PAGE_URL }), deps)
  await waitForElements(controller, 1)
  const fromPage = onlyElement(controller)
  assert.equal(fromPage.type, 'image')
  assert.equal(fromPage.original, 'pur-asset:page')
  assert.deepEqual(imageRequests, [PAGE_URL], 'an inline snapshot yields to the page OG image')

  imageRequests = []
  fetchCalls = []
  const inline = setup()
  pasteIntoCanvas(inline.controller, pasteEvent({ html: `<img src="${DATA_IMAGE}">` }), inline.deps)
  await waitForElements(inline.controller, 1)
  const snapshot = onlyElement(inline.controller)
  assert.equal(snapshot.type, 'image')
  assert.equal(snapshot.original, DATA_IMAGE)
  assert.equal(fetchCalls.length, 0, 'an inline snapshot is inserted without a host request')
})

test('pasting HTML with a relative image and no text inserts nothing', async () => {
  const { controller, deps } = setup()
  pasteIntoCanvas(controller, pasteEvent({ html: '<img src="/static/thumb.jpg">' }), deps)
  await flush()
  assert.equal(controller.state.elements.length, 0)
  assert.equal(fetchCalls.length, 0)
})

test('the URL dialog captures pages and images and falls back to link cards', async () => {
  const success = setup()
  behavior = (url) => url === PAGE_URL ? { ok: true, ref: 'pur-asset:dialog', width: 900, height: 600 } : FAIL
  insertUrlInput(success.controller, { x: 10, y: 20 }, PAGE_URL, success.deps)
  await waitForElements(success.controller, 1)
  const image = onlyElement(success.controller)
  assert.equal(image.type, 'image')
  assert.equal(image.original, 'pur-asset:dialog')
  assert.deepEqual(imageRequests, [PAGE_URL])

  imageRequests = []
  const pageFailure = setup()
  behavior = () => FAIL
  insertUrlInput(pageFailure.controller, { x: 10, y: 20 }, PAGE_URL, pageFailure.deps)
  await waitForElements(pageFailure.controller, 1)
  const pageLink = onlyElement(pageFailure.controller)
  assert.equal(pageLink.type, 'note-link')
  assert.equal(pageLink.type === 'note-link' ? pageLink.link : '', PAGE_URL)

  imageRequests = []
  const imageFailure = setup()
  behavior = () => FAIL
  insertUrlInput(imageFailure.controller, { x: 10, y: 20 }, IMAGE_URL, imageFailure.deps)
  await waitForElements(imageFailure.controller, 1)
  const imageLink = onlyElement(imageFailure.controller)
  assert.equal(imageLink.type, 'note-link')
  assert.equal(imageLink.type === 'note-link' ? imageLink.link : '', IMAGE_URL)
  assert.equal(imageRequests.length, 1, 'a failed image-URL capture must not retry as a raw image')

  const textOnly = setup()
  fetchCalls = []
  insertUrlInput(textOnly.controller, { x: 10, y: 20 }, 'just some text', textOnly.deps)
  const text = onlyElement(textOnly.controller)
  assert.equal(text.type, 'text')
  assert.equal(text.type === 'text' ? text.content : '', 'just some text')
  assert.equal(fetchCalls.length, 0)
})

test('video, note, wiki and plain text drops stay local', async () => {
  const video = setup()
  dropIntoCanvas(video.controller, dropEvent({ uriList: 'https://www.youtube.com/watch?v=abc' }), video.deps)
  await waitForElements(video.controller, 1)
  const videoCard = onlyElement(video.controller)
  assert.equal(videoCard.type, 'note-link')
  assert.equal(videoCard.type === 'note-link' ? videoCard.link : '', 'https://www.youtube.com/watch?v=abc')
  assert.equal(fetchCalls.length, 0)

  const note = setup()
  dropIntoCanvas(note.controller, dropEvent({ uriList: 'obsidian://open?file=Note' }), note.deps)
  await waitForElements(note.controller, 1)
  const noteCard = onlyElement(note.controller)
  assert.equal(noteCard.type, 'note-link')
  assert.equal(noteCard.type === 'note-link' ? noteCard.link : '', 'Note')

  const wiki = setup()
  dropIntoCanvas(wiki.controller, dropEvent({ plainText: '[[Another Note]]' }), wiki.deps)
  await waitForElements(wiki.controller, 1)
  const wikiCard = onlyElement(wiki.controller)
  assert.equal(wikiCard.type, 'note-link')
  assert.equal(wikiCard.type === 'note-link' ? wikiCard.link : '', 'Another Note')

  const text = setup()
  dropIntoCanvas(text.controller, dropEvent({ plainText: 'hello world' }), text.deps)
  const textCard = onlyElement(text.controller)
  assert.equal(textCard.type, 'text')
  assert.equal(textCard.type === 'text' ? textCard.content : '', 'hello world')
  assert.equal(fetchCalls.length, 0)
})
