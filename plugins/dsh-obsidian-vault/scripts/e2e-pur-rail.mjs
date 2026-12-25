/**
 * Browser E2E for the Pur Studio canvas right rail and the "open on right"
 * preview. The fixture canvas `Pur画布/zz-e2e-探针.PurStudio` carries a group,
 * three images, a note link and a text card. The suite creates no files and
 * mocks view memory and plugin settings, so it never touches user state.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-pur-rail.mjs
 *
 * Writes screenshots to `.artifacts/e2e/pur-rail*.png` and skips when no URL is
 * supplied.
 * @module dsh-obsidian-vault/scripts/e2e-pur-rail
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-pur-rail: skipped (set DSH_E2E_URL or pass the GUI URL)')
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

// Keep the vault deterministic: no restored tabs, no pinned Sidebar instance
// competing with the main workspace.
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

/** Open the fixture canvas through the main workspace explorer; false when absent. */
async function openFixture() {
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(900)
  const fixture = page.locator(`.ov-explorer [title="${FIXTURE}"]`).first()
  if (await fixture.count() === 0) {
    await page.locator('.ov-explorer [title="Pur画布"]').first().click({ force: true })
    await page.waitForTimeout(600)
  }
  if (await page.locator(`.ov-explorer [title="${FIXTURE}"]`).count() === 0) return false
  await page.locator(`.ov-explorer [title="${FIXTURE}"]`).first().click({ force: true })
  await page.locator('[data-ov-pur-rail][data-ov-pur-ready="true"]').waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(400)
  return true
}

/** Right-click the main canvas centre and pick a menu entry path. */
async function openFromCanvasMenu(...labels) {
  const canvas = page.locator('.ov-main-column canvas[role="application"]').first()
  await canvas.click({ button: 'right', force: true })
  const menu = page.locator('[role="menu"]:visible').first()
  await menu.waitFor({ state: 'visible', timeout: 5000 })
  for (let index = 0; index < labels.length; index += 1) {
    const item = page.locator(`[data-pur-menu-item]:visible`).filter({ hasText: labels[index] }).first()
    await item.waitFor({ state: 'visible', timeout: 5000 })
    if (index === labels.length - 1) await item.click({ force: true })
    else {
      await item.hover()
      await page.waitForTimeout(250)
    }
  }
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  if (!(await openFixture())) {
    console.log('e2e-pur-rail: skipped (fixture canvas is not in the active vault)')
    await browser.close()
    process.exit(0)
  }

  const rail = page.locator('[data-ov-pur-rail][data-ov-pur-ready="true"]').first()
  assert.equal(await rail.count(), 1, 'canvas rail is missing')
  assert.equal(await page.locator('[data-ov-pur-loading="true"]').count(), 0, 'rail stuck in loading state')
  const overview = await page.locator('[data-ov-pur-overview="true"]').innerText()
  assert.match(overview, /元素 6/, `overview has the wrong element count: ${overview}`)
  assert.match(overview, /图片 3/, `overview has the wrong image count: ${overview}`)
  assert.match(overview, /分组 1/, `overview has the wrong group count: ${overview}`)
  assert.equal(await page.locator('[data-ov-pur-selection-empty="true"]').count(), 1, 'selection should start empty')
  await shot('pur-rail')

  // Outline: a matching card is selected and reflected in the inspector; the
  // group row folds its children and the search keeps only matching rows.
  await page.locator('[data-ov-pur-tab="outline"]').click()
  await page.locator('[data-ov-pur-search="outline"]').fill('文本卡片')
  await page.waitForTimeout(250)
  assert.equal(await page.locator('[data-ov-pur-outline-item]').count(), 1, 'outline search did not narrow to the text card')
  await page.locator('[data-ov-pur-outline-item][data-element-id="e2e-text-1"] [data-ov-pur-outline-label]').click()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('[data-ov-pur-outline-item][data-element-id="e2e-text-1"][data-selected="true"]').count(), 1, 'clicking an outline row did not select its element')
  await page.locator('[data-ov-pur-search="outline"]').fill('')
  await page.waitForTimeout(250)
  const groupToggle = page.locator('[data-ov-pur-outline-item][data-element-id="e2e-group-1"] [data-ov-pur-outline-toggle]').first()
  await groupToggle.click()
  await page.waitForTimeout(200)
  assert.equal(await page.locator('[data-ov-pur-outline-item][data-element-id="e2e-img-1"]').count(), 0, 'collapsed group still renders its children')
  await groupToggle.click()
  await page.waitForTimeout(200)
  assert.equal(await page.locator('[data-ov-pur-outline-item][data-element-id="e2e-img-1"]').count(), 1, 'expanded group hides its children')
  await page.locator('[data-ov-pur-tab="selection"]').click()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('[data-ov-pur-selection-item][data-element-id="e2e-text-1"]').count(), 1, 'inspector did not follow the outline selection')
  assert.match(await page.locator('[data-ov-pur-selection-title="true"]').first().innerText(), /E2E 文本卡片/)
  assert.equal(await page.locator('[data-ov-pur-action="locate"]').count(), 1, 'selection inspector lost its locate action')

  // Image materials: clicking an item selects the canvas element; the search
  // matches image names and the inspector shows the image facts.
  await page.locator('[data-ov-pur-tab="images"]').click()
  await page.waitForTimeout(250)
  assert.equal(await page.locator('[data-ov-pur-image-item]').count(), 3, 'image list does not list all three images')
  await page.locator('[data-ov-pur-search="images"]').fill('参考图组')
  await page.waitForTimeout(250)
  assert.equal(await page.locator('[data-ov-pur-image-item]').count(), 2, 'image search did not narrow the list to the grouped images')
  await page.locator('[data-ov-pur-search="images"]').fill('')
  await page.waitForTimeout(250)
  await page.locator('[data-ov-pur-image-item][data-element-id="e2e-img-3"]').click()
  await page.waitForTimeout(350)
  assert.equal(await page.locator('[data-ov-pur-image-item][data-element-id="e2e-img-3"][data-selected="true"]').count(), 1, 'image item did not become selected')
  await page.locator('[data-ov-pur-tab="selection"]').click()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('[data-ov-pur-selection-item][data-element-id="e2e-img-3"][data-kind="image"]').count(), 1, 'inspector did not show the selected image')
  assert.equal(await page.locator('[data-ov-pur-action="open-right"]').count(), 1, 'image selection lost its open-on-right action')

  // The selected image's context menu opens it in the rail preview, never as a
  // new main pane.
  const panesBefore = await page.locator('.ov-main-column .ov-pane').count()
  await openFromCanvasMenu('打开', '在右侧打开')
  const preview = page.locator('[data-ov-pur-preview="true"]')
  await preview.waitFor({ state: 'visible', timeout: 5000 })
  assert.equal(await preview.getAttribute('data-ov-pur-preview-kind'), 'image', 'image open-on-right produced the wrong preview')
  assert.equal(await page.locator('.ov-main-column .ov-pane').count(), panesBefore, 'open-on-right split the main area')
  assert.equal(await page.locator('.ov-main-column canvas[role="application"]').count(), 1, 'the canvas left the main area')
  assert.match(await page.locator('[data-ov-pur-preview-target]').getAttribute('data-ov-pur-preview-target'), /^(?:pur-asset:|data:image\/)/)
  await page.locator('[data-ov-pur-preview-img]').waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-ov-pur-preview-img]')
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
  }, null, { timeout: 10000 })
  await shot('pur-rail-image-preview')
  await page.locator('[data-ov-pur-preview-back]').click()
  await page.locator('[data-ov-pur-tabs="true"]').waitFor({ state: 'visible', timeout: 5000 })

  // A note link's context menu uses the same rail: the note is readable, the
  // pane count stays the same, and "open in main" hands it back to the canvas
  // tab.
  await page.locator('[data-ov-pur-tab="outline"]').click()
  await page.locator('[data-ov-pur-outline-item][data-element-id="e2e-note-1"] [data-ov-pur-outline-label]').click()
  await page.waitForTimeout(350)
  await page.locator('[data-ov-pur-tab="selection"]').click()
  await page.waitForTimeout(250)
  assert.equal(await page.locator('[data-ov-pur-selection-item][data-element-id="e2e-note-1"][data-kind="note-link"]').count(), 1, 'note link was not selected')
  await openFromCanvasMenu('打开', '在右侧打开')
  await preview.waitFor({ state: 'visible', timeout: 5000 })
  assert.equal(await preview.getAttribute('data-ov-pur-preview-kind'), 'note', 'note open-on-right produced the wrong preview')
  assert.equal(await page.locator('.ov-main-column .ov-pane').count(), panesBefore, 'note open-on-right split the main area')
  await page.locator('[data-ov-pur-preview-note-body]').waitFor({ state: 'visible', timeout: 5000 })
  const noteBody = await page.locator('[data-ov-pur-preview-note-body]').innerText()
  assert.ok(noteBody.length > 20 && /Pur|画布/.test(noteBody), `note preview body is empty: ${noteBody}`)
  await shot('pur-rail-note-preview')
  await page.locator('[data-ov-pur-preview-open-main]').click()
  await page.locator('[data-ov-pur-preview="true"]').waitFor({ state: 'hidden', timeout: 5000 })
  await page.waitForTimeout(500)
  assert.equal(await page.locator('.ov-main-column canvas[role="application"]').count(), 0, 'open-in-main did not leave the canvas')
  assert.match(await page.locator('.ov-main-column').innerText(), /Pur Studio|Pur画布/, 'open-in-main did not show the note')

  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({
    ok: true,
    rail: { overview, outlineRows: 6, images: 3 },
    previews: { image: 'inline canvas image', note: 'Pur画布/Pur画布.md', panes: panesBefore },
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('failure-pur-rail')
  console.error('e2e-pur-rail: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
