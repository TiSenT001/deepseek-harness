/**
 * Browser E2E for dropped remote links on the Pur canvas: a Pinterest HTML or
 * page link becomes a stored image card (the host fetches the page's Open Graph
 * image through the system proxy), while a page without an image falls back to
 * a clean web-link card instead of a broken/loading image. Requires the fixture
 * canvas `Pur画布/zz-e2e-探针.PurStudio`; skips cleanly when it is absent.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-link-drop.mjs
 *
 * No user settings or view memory are written. Screenshots go to `.artifacts/e2e/`.
 * @module dsh-obsidian-vault/scripts/e2e-link-drop
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-link-drop: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const FIXTURE = 'Pur画布/zz-e2e-探针.PurStudio'
const PIN_PAGE = 'https://www.pinterest.com/pin/480688960251773589/'
const PIN_IMAGE = 'https://i.pinimg.com/736x/1f/62/d9/1f62d9030304efb9ee1f530eccf34d01.jpg'
const NO_IMAGE_PAGE = 'https://example.com/'
const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error.stack ?? error)))
const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'GET') {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
})
let mockSettings
await page.route('**/obsidian/api/pur/settings*', async (route) => {
  if (route.request().method() === 'GET') {
    if (mockSettings === undefined) {
      const response = await route.fetch()
      mockSettings = { ...(await response.json()), showInSidebar: false }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSettings) })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSettings ?? {}) })
})

/** Recursively collect image, note-link and link values from a document. */
function elementsOf(document) {
  const images = []
  const noteLinks = []
  const visit = (elements) => {
    for (const element of elements ?? []) {
      if (element.type === 'image') images.push(element)
      if (element.type === 'note-link') noteLinks.push(element)
      if (element.type === 'group') visit(element.children)
    }
  }
  visit(document.elements)
  return { images, noteLinks }
}

/** Open the fixture through the main workspace explorer; false when absent. */
async function openFixture() {
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(900)
  const refresh = page.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await page.waitForTimeout(900)
  }
  if (await page.locator(`.ov-explorer [title="${FIXTURE}"]`).count() === 0) {
    await page.locator('.ov-explorer [title="Pur画布"]').first().click({ force: true })
    await page.waitForTimeout(600)
  }
  if (await page.locator(`.ov-explorer [title="${FIXTURE}"]`).count() === 0) return false
  await page.locator(`.ov-explorer [title="${FIXTURE}"]`).first().click({ force: true })
  await page.locator('[data-ov-pur-rail][data-ov-pur-ready="true"]').waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(400)
  return true
}

/** Dispatch a native drop with string payloads at a canvas point. */
async function dropAt(payload, point) {
  await page.evaluate(({ data, x, y }) => {
    const canvas = document.querySelector('.ov-main-column canvas[role="application"]')
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('pur canvas is missing')
    const rect = canvas.getBoundingClientRect()
    const transfer = new DataTransfer()
    if (data.uriList !== undefined) transfer.setData('text/uri-list', data.uriList)
    if (data.html !== undefined) transfer.setData('text/html', data.html)
    if (data.plainText !== undefined) transfer.setData('text/plain', data.plainText)
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + x,
      clientY: rect.top + y,
    }
    let event
    try {
      event = new DragEvent('drop', { ...init, dataTransfer: transfer })
    } catch {
      event = new Event('drop', init)
    }
    if (event.dataTransfer !== transfer) {
      Object.defineProperty(event, 'clientX', { value: init.clientX })
      Object.defineProperty(event, 'clientY', { value: init.clientY })
      Object.defineProperty(event, 'dataTransfer', { value: transfer })
    }
    canvas.dispatchEvent(event)
  }, { data: payload, x: point.x, y: point.y })
}

/** Wait for the rail image list to show the expected count. */
async function railImages(expected, label, timeout = 20000) {
  await page.waitForFunction(
    (count) => document.querySelectorAll('[data-ov-pur-image-item]').length === count,
    expected,
    { timeout },
  ).catch(() => undefined)
  const count = await page.locator('[data-ov-pur-image-item]').count()
  assert.equal(count, expected, `${label}: main rail shows ${count} images, expected ${expected}`)
}

/** Save the canvas and return the parsed document; wait until it matches. */
async function saveAndWait(predicate, label) {
  await page.bringToFront()
  const canvas = page.locator('.ov-main-column canvas[role="application"]').first()
  await canvas.click({ position: { x: 24, y: 24 }, force: true })
  await page.keyboard.press('Control+s')
  const deadline = Date.now() + 10000
  let last
  while (Date.now() < deadline) {
    try {
      last = JSON.parse(readFileSync(filePath, 'utf8'))
      if (predicate(last)) return last
    } catch {
      // The write may be between temporary file and rename; retry.
    }
    await new Promise(resolve => setTimeout(resolve, 120))
  }
  const summary = last === undefined ? 'unreadable' : `elements=${last.elements.length} images=${elementsOf(last).images.length}`
  throw new Error(`${label}: saved document never matched (${summary})`)
}

let filePath
try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  if (!(await openFixture())) {
    console.log('e2e-link-drop: skipped (fixture canvas is not in the active vault)')
    await browser.close()
    process.exit(0)
  }
  const vaultRoot = await page.evaluate(async () => (await (await fetch('/obsidian/api/status')).json()).root)
  filePath = join(vaultRoot, FIXTURE)
  const initial = JSON.parse(readFileSync(filePath, 'utf8'))
  const initialImages = elementsOf(initial).images
  assert.equal(initialImages.length, 3, 'fixture canvas should start with three images')
  await page.locator('[data-ov-pur-tab="images"]').click()
  await railImages(3, 'fixture baseline')

  // 1. Drag a Pinterest link as HTML: the img URL is tried first (through the
  //    host's system-proxy fetch) and stored as a canvas asset.
  await dropAt({
    uriList: PIN_PAGE,
    html: `<a href="${PIN_PAGE}"><img src="${PIN_IMAGE}"></a>`,
    plainText: PIN_PAGE,
  }, { x: 80, y: 660 })
  await railImages(4, 'dropped Pinterest HTML link', 25000)
  const afterHtml = await saveAndWait((doc) => elementsOf(doc).images.length === 4, 'Pinterest HTML drop')
  const htmlImages = elementsOf(afterHtml)
  const addedHtml = htmlImages.images.find(image => !initialImages.some(previous => previous.id === image.id))
  assert.ok(addedHtml !== undefined, 'Pinterest HTML drop did not add an image')
  assert.match(addedHtml.original, /^pur-asset:/, `Pinterest HTML drop stored a raw remote image: ${addedHtml.original}`)
  assert.equal(htmlImages.noteLinks.some(link => link.link.includes('pinterest.com')), false, 'Pinterest HTML drop fell back to a link card despite a fetchable image')
  assert.equal(htmlImages.images.some(image => /^https?:/i.test(image.original)), false, 'a remote URL image card was inserted')

  // The stored asset is served by the host and decodes as an image.
  const assetId = addedHtml.original.slice('pur-asset:'.length)
  const asset = await page.evaluate(async (id) => {
    const response = await fetch(`/obsidian/api/pur/asset?id=${encodeURIComponent(id)}`)
    return { ok: response.ok, type: response.headers.get('content-type'), length: (await response.arrayBuffer()).byteLength }
  }, assetId)
  assert.ok(asset.ok && asset.type?.startsWith('image/') && asset.length > 1000, `stored Pinterest asset is unreadable: ${JSON.stringify(asset)}`)

  // 2. Drag the bare Pinterest page URL: the host extracts the Open Graph image.
  await dropAt({
    uriList: PIN_PAGE,
    html: '',
    plainText: PIN_PAGE,
  }, { x: 300, y: 660 })
  await railImages(5, 'dropped Pinterest page URL', 25000)
  const afterPage = await saveAndWait((doc) => elementsOf(doc).images.length === 5, 'Pinterest page drop')
  const pageImages = elementsOf(afterPage)
  const addedPage = pageImages.images.find(image => !initialImages.some(previous => previous.id === image.id) && image.id !== addedHtml.id)
  assert.ok(addedPage !== undefined && addedPage.original.startsWith('pur-asset:'), 'Pinterest page URL did not become a stored image')
  assert.equal(pageImages.noteLinks.some(link => link.link.includes('pinterest.com')), false, 'Pinterest page drop fell back to a link card')

  // 3. Drag a direct image URL: it is stored as an asset instead of a raw URL card.
  await dropAt({
    uriList: PIN_IMAGE,
    html: '',
    plainText: PIN_IMAGE,
  }, { x: 500, y: 660 })
  await railImages(6, 'dropped Pinterest image URL', 25000)
  const afterImage = await saveAndWait((doc) => elementsOf(doc).images.length === 6, 'Pinterest image URL drop')
  const imageImages = elementsOf(afterImage)
  assert.equal(imageImages.images.some(image => /^https?:/i.test(image.original)), false, 'direct image URL stayed a raw remote image')
  assert.equal(imageImages.noteLinks.some(link => link.link === PIN_IMAGE), false, 'direct image URL degraded to a link card despite a fetchable image')

  // 4. A page without an Open Graph image (or an unreachable image) falls back
  //    to a clean web-link card; no broken image card is inserted and loading
  //    state is never left behind.
  await dropAt({
    uriList: NO_IMAGE_PAGE,
    html: `<a href="${NO_IMAGE_PAGE}"><img src="${NO_IMAGE_PAGE}missing.png"></a>`,
    plainText: NO_IMAGE_PAGE,
  }, { x: 80, y: 740 })
  await page.waitForTimeout(2500)
  await railImages(6, 'no-image page kept the image list unchanged')
  const afterFallback = await saveAndWait(
    (doc) => elementsOf(doc).noteLinks.some(link => link.link === NO_IMAGE_PAGE),
    'no-image page fallback',
  )
  const fallback = elementsOf(afterFallback)
  assert.equal(fallback.images.length, 6, 'no-image page still added an image card')
  assert.equal(fallback.images.some(image => /^https?:/i.test(image.original)), false, 'no-image page added a raw remote image card')
  assert.equal(fallback.noteLinks.some(link => link.link === NO_IMAGE_PAGE), true, 'no-image page did not fall back to a web link card')

  await shot('link-drop')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({
    ok: true,
    pinterest: { htmlImage: addedHtml.original, asset: { type: asset.type, bytes: asset.length }, pageImage: addedPage.original },
    fallback: { link: NO_IMAGE_PAGE, images: fallback.images.length },
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('failure-link-drop')
  console.error('e2e-link-drop: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
