/**
 * Browser E2E for live document sync between the workspace canvas and its
 * popped-out window. It uses the fixture canvas `Pur画布/zz-e2e-探针.PurStudio`;
 * when the fixture is absent the suite skips cleanly. Settings and view memory
 * are mocked, so user preferences are never written.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-popout-sync.mjs
 *
 * Requires `Pur画布/zz-e2e-探针.PurStudio` in the active vault (see
 * `scripts/fixtures/pur-e2e-canvas.json`). Screenshots go to `.artifacts/e2e/`.
 * @module dsh-obsidian-vault/scripts/e2e-popout-sync
 */
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-popout-sync: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const FIXTURE = 'Pur画布/zz-e2e-探针.PurStudio'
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

/** CRC32 for the tiny generated PNG fixtures. */
function crc32(buffer) {
  let crc = ~0
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1))
  }
  return ~crc >>> 0
}

/** One PNG chunk. */
function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** Build a small deterministic PNG as a data URL, unique per seed. */
function pngDataUrl(width, height, seed) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0
    for (let x = 0; x < width; x += 1) {
      const offset = y * (width * 3 + 1) + 1 + x * 3
      raw[offset] = (x * 7 + seed * 31) % 256
      raw[offset + 1] = (y * 5 + seed * 17) % 256
      raw[offset + 2] = ((x + y) * 3 + seed * 53) % 256
    }
  }
  const bytes = Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${bytes.toString('base64')}`
}

/** Recursively collect image elements from a parsed canvas document. */
function imageElements(document) {
  const images = []
  const visit = (elements) => {
    for (const element of elements ?? []) {
      if (element.type === 'image') images.push(element)
      if (element.type === 'group') visit(element.children)
    }
  }
  visit(document.elements)
  return images
}

/** Open the fixture through the main workspace explorer; false when absent. */
async function openFixture(target, fixturePath) {
  await target.locator('button[aria-label="知识库"]').first().click({ force: true })
  await target.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
  await target.waitForTimeout(900)
  const refresh = target.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await target.waitForTimeout(900)
  }
  if (await target.locator(`.ov-explorer [title="${FIXTURE}"]`).count() === 0) {
    await target.locator('.ov-explorer [title="Pur画布"]').first().click({ force: true })
    await target.waitForTimeout(600)
  }
  if (await target.locator(`.ov-explorer [title="${FIXTURE}"]`).count() === 0) return false
  await target.locator(`.ov-explorer [title="${FIXTURE}"]`).first().click({ force: true })
  await target.locator('[data-ov-pur-rail][data-ov-pur-ready="true"]').waitFor({ state: 'visible', timeout: 10000 })
  await target.waitForTimeout(400)
  return true
}

/** Right-click a blank canvas point and follow a context-menu path. */
async function canvasMenu(target, labels, point = { x: 24, y: 24 }) {
  await target.bringToFront()
  const canvas = target.locator('.ov-main-column canvas[role="application"], canvas[role="application"]').first()
  await canvas.click({ button: 'right', position: point, force: true })
  await target.locator('[role="menu"]:visible').first().waitFor({ state: 'visible', timeout: 5000 })
  for (let index = 0; index < labels.length; index += 1) {
    const item = target.locator('[data-pur-menu-item]:visible').filter({ hasText: labels[index] }).first()
    await item.waitFor({ state: 'visible', timeout: 5000 })
    if (index === labels.length - 1) await item.click({ force: true })
    else {
      await item.hover()
      await target.waitForTimeout(250)
    }
  }
}

/** Open a blank-canvas menu and return its visible root entries. */
async function blankMenu(target, point = { x: 24, y: 24 }) {
  await target.bringToFront()
  const canvas = target.locator('canvas[role="application"]').first()
  await canvas.click({ button: 'right', position: point, force: true })
  await target.locator('[role="menu"]:visible').first().waitFor({ state: 'visible', timeout: 5000 })
  return target.locator('[data-pur-menu-item]:visible')
}

/** Poll a plain condition with a bounded wait. */
async function waitForCondition(predicate, label, timeout = 5000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`${label}: condition did not hold within ${timeout}ms`)
}

/**
 * Insert one inline image through the canvas URL prompt at a blank point. The
 * menu inserts at the clicked world point, so each step uses a point that is
 * still empty in both windows.
 */
async function insertImage(target, dataUrl, point) {
  await canvasMenu(target, ['导入', '导入网络数据/链接'], point)
  const dialog = target.locator('[role="dialog"]').first()
  await dialog.waitFor({ state: 'visible', timeout: 5000 })
  const input = dialog.locator('input').first()
  await input.fill(dataUrl)
  await input.press('Enter')
  await dialog.waitFor({ state: 'hidden', timeout: 5000 })
  await target.waitForTimeout(450)
}

/** Focus a canvas and press Ctrl+S. */
async function saveCanvas(target) {
  await target.bringToFront()
  const canvas = target.locator('canvas[role="application"]').first()
  await canvas.click({ position: { x: 24, y: 24 }, force: true })
  await target.keyboard.press('Control+s')
}

/** Select every element and delete it from a focused canvas. */
async function clearCanvas(target) {
  await target.bringToFront()
  const canvas = target.locator('canvas[role="application"]').first()
  await canvas.click({ position: { x: 24, y: 24 }, force: true })
  await canvas.press('Control+a')
  await canvas.press('Delete')
  await target.waitForTimeout(500)
}

try {
  let filePath
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  const opened = await openFixture(page, FIXTURE)
  if (!opened) {
    console.log('e2e-popout-sync: skipped (fixture canvas is not in the active vault)')
    await browser.close()
    process.exit(0)
  }
  const vaultRoot = await page.evaluate(async () => (await (await fetch('/obsidian/api/status')).json()).root)
  filePath = join(vaultRoot, FIXTURE)

  // Keep the main rail on the images tab so every sync step is observable in
  // the UI before any window writes the file.
  await page.locator('[data-ov-pur-tab="images"]').click()
  const railImages = async (expected, label) => {
    await page.waitForFunction(
      (count) => document.querySelectorAll('[data-ov-pur-image-item]').length === count,
      expected,
      { timeout: 10000 },
    ).catch(() => undefined)
    const count = await page.locator('[data-ov-pur-image-item]').count()
    assert.equal(count, expected, `${label}: main rail shows ${count} images, expected ${expected}`)
  }
  const waitForDisk = async (predicate, label) => {
    const deadline = Date.now() + 10000
    let last
    while (Date.now() < deadline) {
      try {
        last = JSON.parse(readFileSync(filePath, 'utf8'))
        if (predicate(last)) return last
      } catch {
        // The writer may be between rename steps; retry until the deadline.
      }
      await new Promise(resolve => setTimeout(resolve, 120))
    }
    const summary = last === undefined ? 'unreadable' : `elements=${last.elements.length} images=${imageElements(last).length}`
    throw new Error(`${label}: file never matched (${summary})`)
  }

  await railImages(3, 'fixture baseline')
  const initialDisk = JSON.parse(readFileSync(filePath, 'utf8'))
  assert.equal(imageElements(initialDisk).length, 3, 'fixture canvas should start with three images')

  // 1. Add an image in the main canvas; it is local and unsaved, yet the new
  //    popout must receive it through the handshake.
  const imageA = pngDataUrl(64, 48, 3)
  await insertImage(page, imageA, { x: 24, y: 24 })
  await railImages(4, 'main added image A')
  assert.equal(imageElements(JSON.parse(readFileSync(filePath, 'utf8'))).length, 3, 'main unexpectedly wrote image A to disk before saving')
  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 10000 }),
    canvasMenu(page, ['弹出为独立窗口'], { x: 24, y: 650 }),
  ])
  popup.on('pageerror', (error) => pageErrors.push(`popout: ${String(error.stack ?? error)}`))
  await popup.waitForLoadState('domcontentloaded')
  await popup.locator('canvas[role="application"]').first().waitFor({ state: 'visible', timeout: 15000 })
  await popup.waitForTimeout(1000)
  await popup.screenshot({ path: join(outDir, 'popout-sync-window.png') })

  // Save from the popout: the file now holds the state the main window had
  // only in memory, proving the handshake carried that state across.
  await saveCanvas(popup)
  const afterA = await waitForDisk(doc => imageElements(doc).some(element => element.original === imageA), 'popout saved image A')
  assert.equal(imageElements(afterA).length, 4, 'popout save lost or duplicated images')

  // 2. Add a second image in the popout: the main rail updates in real time,
  //    and a save from the main window persists both additions.
  const imageB = pngDataUrl(48, 64, 7)
  await insertImage(popup, imageB, { x: 24, y: 650 })
  await railImages(5, 'popout added image B')
  await saveCanvas(page)
  const afterB = await waitForDisk(doc => imageElements(doc).some(element => element.original === imageB), 'main saved image B')
  assert.equal(imageElements(afterB).length, 5, 'main save lost or duplicated images')

  // 3. Delete every element in the main canvas: the popout receives the empty
  //    tree and a save from it persists the deletion.
  await clearCanvas(page)
  await railImages(0, 'main cleared the canvas')
  await saveCanvas(popup)
  const afterMainClear = await waitForDisk(doc => doc.elements.length === 0, 'popout saved the main deletion')
  assert.equal(imageElements(afterMainClear).length, 0, 'deletion did not reach the file')

  // 4. The reverse direction: add in the popout, clear again in the popout,
  //    and have the main window save each state.
  const imageC = pngDataUrl(40, 40, 11)
  await insertImage(popup, imageC, { x: 24, y: 100 })
  await railImages(1, 'popout added image C')
  await saveCanvas(page)
  const afterC = await waitForDisk(doc => imageElements(doc).some(element => element.original === imageC), 'main saved image C')
  assert.equal(imageElements(afterC).length, 1, 'main save lost or duplicated image C after deletion')
  await clearCanvas(popup)
  await railImages(0, 'popout cleared the canvas')
  await saveCanvas(page)
  await waitForDisk(doc => doc.elements.length === 0, 'main saved the popout deletion')

  // The popout menu replaces "pop out" with merge and offers the OS pin action
  // on Windows. The pin route is mocked so a headless run never changes a real
  // window; the request body still proves the title sent for foreground checks.
  const popupTitle = await popup.title()
  const pinRequests = []
  await popup.route('**/obsidian/api/pur/window-topmost', async (route) => {
    const body = route.request().postDataJSON()
    pinRequests.push(body)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pinned: body.pinned === true }),
    })
  })
  let items = await blankMenu(popup)
  let labels = await items.allTextContents()
  assert.ok(labels.includes('合并到主窗口'), `popout menu has no merge entry: ${labels.join(' | ')}`)
  assert.equal(labels.includes('弹出为独立窗口'), false, 'popout menu still offers another popout')
  if (process.platform === 'win32') {
    assert.ok(labels.includes('启动系统置顶'), `popout menu has no pin entry: ${labels.join(' | ')}`)
    await items.filter({ hasText: '启动系统置顶' }).first().click({ force: true })
    await waitForCondition(() => pinRequests.length === 1, 'pin request')
    assert.deepEqual(pinRequests[0], { pinned: true, title: popupTitle })
    await popup.getByText('窗口已置顶', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
    items = await blankMenu(popup)
    labels = await items.allTextContents()
    assert.ok(labels.includes('取消系统置顶'), `pinned popout menu has no unpin entry: ${labels.join(' | ')}`)
    await items.filter({ hasText: '取消系统置顶' }).first().click({ force: true })
    await waitForCondition(() => pinRequests.length === 2, 'unpin request')
    assert.deepEqual(pinRequests[1], { pinned: false, title: popupTitle })
    await popup.getByText('已取消窗口置顶', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  }
  assert.equal(await popup.locator('[role="dialog"]:visible').count(), 0, 'a save-conflict dialog remained open in the popout')
  items = await blankMenu(popup)
  const popupClosed = new Promise((resolve, reject) => {
    popup.once('close', resolve)
    setTimeout(() => reject(new Error('popout did not close after merge')), 5000)
  })
  await items.filter({ hasText: '合并到主窗口' }).first().click({ force: true })
  await popupClosed
  assert.equal(popup.isClosed(), true, 'merge did not close the popout')
  assert.equal(await page.locator('.ov-main-column canvas[role="application"]').count(), 1, 'main canvas is missing after merge')
  await page.bringToFront()

  // No save-conflict dialog may be open at the end of the exchange.
  assert.equal(await page.locator('[role="dialog"]:visible').count(), 0, 'a save-conflict dialog remained open')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  await shot('popout-sync-main')
  console.log(JSON.stringify({
    ok: true,
    phases: ['main add -> popout handshake/save', 'popout add -> main rail/save', 'main delete -> popout save', 'popout add/delete -> main save'],
    file: filePath,
    mtime: statSync(filePath).mtimeMs,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('failure-popout-sync')
  console.error('e2e-popout-sync: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
