/**
 * Browser E2E for native PureRef export and the notes-and-canvases explorer
 * filter. Run it against an isolated test host and vault: it writes a unique
 * canvas, a picture, a text attachment and a markdown note, exports the canvas
 * from its context menu, verifies the written `.pur` and removes everything it
 * created in `finally`. It is not meant for the real vault.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3347/?token=...' node scripts/e2e-pur-export.mjs
 *
 * Without a URL it prints a skip and exits 0, matching the other E2E scripts.
 * @module dsh-obsidian-vault/scripts/e2e-pur-export
 */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-pur-export: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

/** 100x60 solid PNG; embedded in the attachment the canvas references. */
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAGQAAAA8CAIAAAAfXYiZAAAAe0lEQVR4nO3QUQkAIBTAQOO8/nkMYwX9GsLBAoxbe0aXrfzgo2DBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwXroAOVDeNaqDXkfAAAAAElFTkSuQmCC'
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
const base = `zz-e2e-pur-export-${stamp}`
const canvasPath = `Pur画布/${base}.PurStudio`
const imagePath = `附件/${base}.png`
const textPath = `${base}.txt`
const exportedPath = `收件箱/${base}.pur`
const document = {
  elements: [
    {
      id: 'group',
      type: 'group',
      x: 40,
      y: 40,
      w: 360,
      h: 220,
      content: '参考组',
      children: [
        { id: 'image', type: 'image', x: 20, y: 30, w: 200, h: 120, original: imagePath, title: '图片' },
        { id: 'child-text', type: 'text', x: 230, y: 40, w: 120, h: 80, content: '组内说明', color: '#ffffff' },
      ],
    },
    { id: 'text', type: 'text', x: 440, y: 80, w: 240, h: 100, content: '导出到 PureRef', title: '说明', bgColor: '#223344', color: '#ffcc00' },
    { id: 'link', type: 'note-link', x: 440, y: 220, w: 240, h: 90, content: '# 欢迎\n正文', link: '欢迎.md' },
    { id: 'line', type: 'line', from: 'image', to: 'text', style: 'curve', content: '连线', color: 'rgba(80,170,255,0.9)', width: 3 },
  ],
  viewState: { offsetX: 0, offsetY: 0, scale: 1 },
}
const createdPaths = [canvasPath, imagePath, textPath, exportedPath]

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error)))
const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

// Deterministic workspace: no restored tabs from an earlier run.
await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'GET') {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
})

/** Call one plugin API route in the page's origin. */
async function api(route, init) {
  return page.evaluate(async ({ route, init }) => {
    const response = await fetch(`/obsidian/api/${route}`, init)
    const text = await response.text()
    let body = null
    try { body = JSON.parse(text) } catch { body = text }
    return { status: response.status, body }
  }, { route, init })
}

const postJson = (route, payload) => api(route, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(payload),
})

/** Dismiss the onboarding dialog a fresh test profile shows before the workspace. */
async function dismissDialogs() {
  for (let index = 0; index < 6; index += 1) {
    const dialog = page.locator('[role="dialog"]:visible').first()
    if (await dialog.count() === 0) return
    const close = dialog.locator('button[aria-label="关闭"], button[aria-label="Close"], .ov-dialog-close').first()
    if (await close.count() > 0) {
      await close.click({ force: true })
      await page.waitForTimeout(450)
      continue
    }
    const proceed = dialog.getByRole('button', { name: /^(继续|Continue|开始使用|Get started)$/ }).first()
    if (await proceed.count() > 0) {
      await proceed.click({ force: true })
      await page.waitForTimeout(450)
      continue
    }
    return
  }
}

/** Open the vault workspace from the DSH sidebar. */
async function openVault() {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await dismissDialogs()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await page.locator('[data-ov-root="true"]:visible').count() > 0) break
    await page.locator('button[aria-label="知识库"]').first().click({ force: true })
    await page.waitForTimeout(1200)
  }
  await page.waitForSelector('[data-ov-root="true"]:visible', { timeout: 20_000 })
  await page.waitForTimeout(1000)
  await refreshIndex()
}

/** Refresh the tree/index through the explorer toolbar when it is present. */
async function refreshIndex() {
  const refresh = page.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await page.waitForTimeout(1500)
  }
}

/** Wait until the Host index reports one freshly written path in its tree. */
async function waitForIndexed(path) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const tree = await api('tree')
    if (JSON.stringify(tree.body).includes(path)) {
      await page.waitForTimeout(500)
      return
    }
    await page.waitForTimeout(250)
  }
  throw new Error(`index never listed ${path}`)
}

/** Expand `Pur画布` when the canvas row is not visible yet. */
async function ensureCanvasVisible() {
  const explorer = page.locator('.ov-explorer:visible').first()
  const canvasRow = explorer.locator(`[title="${canvasPath}"]`).first()
  if (await canvasRow.count() === 0) {
    const row = explorer.locator('[title="Pur画布"]').first()
    if (await row.count() > 0) await row.click({ force: true })
    await page.waitForTimeout(600)
  }
  await canvasRow.waitFor({ state: 'visible', timeout: 8000 })
}

/** Open one exported file by vault path and return its bytes. */
async function readExported(path) {
  const result = await api(`bridge/read-binary?path=${encodeURIComponent(path)}`)
  assert.equal(result.status, 200, `exported file was not readable: ${JSON.stringify(result)}`)
  return Buffer.from(result.body.data, 'base64')
}

try {
  await openVault()

  // Seed the fixture through the Host bridge, not through the user's files.
  assert.equal((await postJson('bridge/write-binary', { path: imagePath, data: PNG_BASE64 })).status, 200, 'could not seed the attachment')
  assert.equal((await postJson('bridge/write-text', { path: textPath, content: 'attachment for the notes-and-canvases filter\n' })).status, 200, 'could not seed the text attachment')
  assert.equal((await postJson('bridge/write-text', { path: canvasPath, content: JSON.stringify(document, null, 2) })).status, 200, 'could not seed the canvas')
  await refreshIndex()
  await waitForIndexed(canvasPath)
  // The first click only reaches the pre-rescan snapshot; a second reload
  // takes the tree the Host has now published with the new files.
  await refreshIndex()

  // Notes-only keeps Markdown and Pur canvas files while hiding other attachments.
  const explorer = page.locator('.ov-explorer:visible').first()
  const filter = explorer.locator('button[aria-label="只看笔记与画布"]').first()
  assert.equal(await filter.count(), 1, 'notes-and-canvases filter button missing')
  await filter.click({ force: true })
  await page.waitForTimeout(700)
  assert.equal(await explorer.locator(`[title="${textPath}"]`).count(), 0, 'text attachment should be hidden by the notes-and-canvases filter')
  assert.equal(await explorer.locator(`[title="${imagePath}"]`).count(), 0, 'image attachment should be hidden by the notes-and-canvases filter')
  await ensureCanvasVisible()
  assert.equal(await explorer.locator(`[title="${canvasPath}"]`).count(), 1, 'Pur canvas should survive the notes-and-canvases filter')
  assert.equal(await explorer.locator('[title="欢迎.md"]').count(), 1, 'Markdown note should survive the notes-and-canvases filter')
  await shot('pur-export-filter-notes-canvases')
  await filter.click({ force: true })
  await page.waitForTimeout(500)
  await refreshIndex()

  // Open the fixture canvas from the explorer.
  await ensureCanvasVisible()
  const canvasRow = explorer.locator(`[title="${canvasPath}"]`).first()
  assert.equal(await canvasRow.count(), 1, 'fixture canvas missing from the explorer')
  await canvasRow.click({ force: true })
  const canvas = page.locator('.ov-main-column canvas[role="application"]').first()
  await canvas.waitFor({ state: 'visible', timeout: 15_000 })
  await page.waitForTimeout(900)

  // Open the canvas context menu and walk the save/export submenu.
  await canvas.click({ button: 'right', force: true })
  const menu = page.locator('[role="menu"]:visible').first()
  await menu.waitFor({ state: 'visible', timeout: 5000 })
  const saveExport = page.locator('[data-pur-menu-item]:visible').filter({ hasText: '保存/导出' }).first()
  await saveExport.hover()
  await page.waitForTimeout(300)
  const exportItem = page.locator('[data-pur-menu-item]:visible').filter({ hasText: '导出为 PureRef (.pur)' }).first()
  await exportItem.waitFor({ state: 'visible', timeout: 5000 })
  await shot('pur-export-menu')
  await exportItem.click({ force: true })

  const notice = page.locator('.ov-pur-notice:visible').first()
  await notice.waitFor({ state: 'visible', timeout: 20_000 })
  const noticeText = await notice.innerText()
  assert.match(noticeText, new RegExp(`已导出：${exportedPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `unexpected export notice: ${noticeText}`)
  await shot('pur-export-exported')

  // Verify the written file and that the Host's own importer can read it back.
  const bytes = await readExported(exportedPath)
  await writeFile(join(outDir, 'pur-export-sample.pur'), bytes)
  assert.ok(bytes.length > 1000, `exported file too small: ${bytes.length}`)
  assert.deepEqual([...bytes.subarray(0, 10)], [0, 0, 0, 6, 0, 50, 0, 46, 0, 49], 'PureRef 2.1 header missing')
  const signature = bytes.indexOf(Buffer.from('SQLite format 3\0', 'latin1'))
  assert.ok(signature > 100, 'displaced SQLite header missing')
  const imported = await postJson('pur/import', { name: `${base}.pur`, data: bytes.toString('base64') })
  assert.equal(imported.status, 200, `host importer rejected the export: ${JSON.stringify(imported)}`)
  assert.ok(imported.body.elements.length > 0, 'host importer found no elements in the export')
  assert.equal(imported.body.approximate, false, 'native export should import as a placed scene')

  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join('\n')}`)
  console.log(JSON.stringify({
    ok: true,
    canvasPath,
    exportedPath,
    bytes: bytes.length,
    importedElements: imported.body.elements.length,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('pur-export-failure').catch(() => undefined)
  console.error('e2e-pur-export: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  // Remove every fixture through the Host. The isolated test vault is the only
  // expected target; the script is documented as not for the real vault.
  for (const path of createdPaths) {
    await api('delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path }),
    }).catch(() => undefined)
  }
  await browser.close()
}
