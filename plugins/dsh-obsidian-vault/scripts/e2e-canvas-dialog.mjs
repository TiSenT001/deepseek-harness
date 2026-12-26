/**
 * Browser E2E for the shared Pur canvas chooser: both entry points open the
 * dialog, the searchable list opens an existing canvas, new canvas writes its
 * file, and PureRef import retries after a failed import. API routes are mocked
 * so the check never writes the active vault.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-canvas-dialog.mjs
 *
 * Without a URL it prints a skip and exits 0, matching the other E2E scripts.
 * @module dsh-obsidian-vault/scripts/e2e-canvas-dialog
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-canvas-dialog: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

const FIXTURE_FILES = [
  { path: 'Pur画布/已有画布.PurStudio', extension: 'PurStudio' },
  { path: 'Pur画布/附件图库/嵌套画布.PurStudio', extension: 'PurStudio' },
]
const EMPTY_DOC = JSON.stringify({ elements: [], viewState: { offsetX: 0, offsetY: 0, scale: 1 } })
const IMPORTED_TEXT = '导入测试'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' })
const pageErrors = []
const writes = []
const imports = []
let importAttempts = 0
page.on('pageerror', error => pageErrors.push(String(error)))

const json = (route, body, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'POST') return json(route, { ok: true })
  return json(route, { memory: null })
})
await page.route('**/obsidian/api/note-open*', route => json(route, { ok: true }))
await page.route('**/obsidian/api/bridge/list*', route => json(route, { files: FIXTURE_FILES }))
await page.route('**/obsidian/api/bridge/exists*', route => json(route, { exists: false }))
await page.route('**/obsidian/api/mkdir*', route => json(route, { ok: true }))
await page.route('**/obsidian/api/bridge/info*', route => json(route, { size: EMPTY_DOC.length, mtime: 1000 }))
await page.route('**/obsidian/api/bridge/read-text*', route => json(route, { content: EMPTY_DOC, mtime: 1000 }))
await page.route('**/obsidian/api/bridge/write-text*', async (route) => {
  const body = JSON.parse(route.request().postData() ?? '{}')
  writes.push(body)
  await json(route, { mtime: 2000 })
})
await page.route('**/obsidian/api/pur/import*', async (route) => {
  importAttempts += 1
  const body = JSON.parse(route.request().postData() ?? '{}')
  imports.push({ name: body.name, dataLength: body.data?.length })
  if (importAttempts === 1) {
    await json(route, { error: 'simulated import failure' }, 500)
    return
  }
  await json(route, {
    elements: [{ type: 'text', x: 0, y: 0, w: 220, h: 90, text: IMPORTED_TEXT }],
    unsupported: [],
    approximate: false,
  })
})

const shot = async name => page.screenshot({ path: join(outDir, `${name}.png`) })
const dialog = () => page.getByRole('dialog', { name: 'Pur 画布' })

/** Open the vault workspace from the DSH sidebar. */
async function openVault() {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(4500)
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1800)
}

/** Open the chooser from the home card. */
async function openFromHome() {
  await page.locator('.ov-vault-empty-card', { hasText: 'Pur 画布' }).first().click({ force: true })
  await dialog().waitFor({ state: 'visible' })
}

/** Open the chooser from the rail canvas icon. */
async function openFromRail() {
  await page.locator('.ov-ribbon button[aria-label="Pur 画布"]').first().click({ force: true })
  await dialog().waitFor({ state: 'visible' })
}

try {
  await openVault()

  // Both entry points use the same dialog; the home card label is unified too.
  const homeCard = page.locator('.ov-vault-empty-card', { hasText: 'Pur 画布' })
  assert.equal(await homeCard.count(), 1, 'home Pur canvas card should exist')
  await homeCard.click({ force: true })
  await dialog().waitFor({ state: 'visible' })
  assert.equal(await dialog().locator('.ov-pur-canvas-mode').count(), 3, 'dialog should offer three modes')
  assert.deepEqual(
    await dialog().locator('.ov-pur-canvas-mode').allInnerTexts(),
    ['打开已有画布', '新建画布', '打开 PureRef 画布'],
  )
  assert.equal(
    await page.evaluate(() => document.activeElement?.classList.contains('ov-pur-canvas-search-input')),
    true,
    'search input should receive focus on open',
  )
  await shot('canvas-dialog-open')

  // Search by name/folder, no-match state and Escape dismissal.
  const search = dialog().locator('.ov-pur-canvas-search-input')
  await search.fill('附件图库')
  await page.waitForTimeout(200)
  assert.deepEqual(await dialog().locator('.ov-pur-canvas-row-name').allInnerTexts(), ['嵌套画布'])
  assert.deepEqual(await dialog().locator('.ov-pur-canvas-row-path').allInnerTexts(), ['Pur画布/附件图库'])
  await search.fill('不存在')
  await page.waitForTimeout(200)
  assert.equal(await dialog().locator('.ov-pur-canvas-row').count(), 0, 'no-match search should list nothing')
  assert.match(await dialog().innerText(), /没有匹配的画布/)
  await page.keyboard.press('Escape')
  await dialog().waitFor({ state: 'hidden' })

  // Clicking outside the card dismisses the chooser; the search state starts
  // clean on the next open.
  await openFromHome()
  await page.mouse.click(12, 12)
  await dialog().waitFor({ state: 'hidden' })

  // Open an existing canvas: the row opens it and the chooser closes.
  await openFromHome()
  await dialog().locator('.ov-pur-canvas-search-input').fill('嵌套')
  await page.waitForTimeout(200)
  await dialog().locator('.ov-pur-canvas-row').first().click()
  await dialog().waitFor({ state: 'hidden' })
  await page.locator('.ov-main-column canvas').first().waitFor({ state: 'visible', timeout: 10_000 })
  assert.match(await page.locator('.ov-doctab').first().innerText(), /嵌套画布\.PurStudio/)

  // The command palette's renamed entry opens the same chooser.
  await page.keyboard.press('Control+p')
  await page.waitForTimeout(400)
  await page.locator('.ov-quick-input').fill('>Pur 画布')
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await dialog().waitFor({ state: 'visible' })
  await page.keyboard.press('Escape')
  await dialog().waitFor({ state: 'hidden' })

  // New canvas from the rail entry.
  await openFromRail()
  await dialog().locator('.ov-pur-canvas-mode').nth(1).click()
  await page.waitForTimeout(150)
  assert.equal(await dialog().locator('#ov-pur-canvas-new-name').inputValue(), '新画布')
  await dialog().locator('#ov-pur-canvas-new-name').fill('画布弹窗测试')
  await dialog().locator('.ov-dialog-button-primary').click()
  await dialog().waitFor({ state: 'hidden' })
  const newWrite = writes.find(write => write.path === 'Pur画布/画布弹窗测试.PurStudio')
  assert.ok(newWrite !== undefined, `new canvas write missing: ${JSON.stringify(writes.map(write => write.path))}`)
  assert.deepEqual(JSON.parse(newWrite.content).elements, [])
  assert.match(await page.locator('.ov-doctab').first().innerText(), /画布弹窗测试\.PurStudio/)

  // PureRef import: first attempt fails visibly, retry succeeds and writes the
  // converted document; only the mocked write route is touched.
  await openFromRail()
  await dialog().locator('.ov-pur-canvas-mode').nth(2).click()
  await page.setInputFiles(
    '[role="dialog"][aria-label="Pur 画布"] input[type=file]',
    { name: 'E2E 导入.pur', mimeType: 'application/octet-stream', buffer: Buffer.from('puref-e2e') },
  )
  await page.waitForTimeout(200)
  assert.equal(await dialog().locator('#ov-pur-canvas-import-name').inputValue(), 'E2E 导入')
  await dialog().locator('.ov-dialog-button-primary').click()
  await page.waitForTimeout(400)
  assert.equal(await dialog().locator('.ov-dialog-error').innerText(), '导入失败')
  assert.equal(writes.length, 1, 'failed import must not write a canvas')
  await dialog().locator('.ov-dialog-button-primary').click()
  await dialog().waitFor({ state: 'hidden' })
  assert.equal(importAttempts, 2, 'import should have been retried')
  assert.deepEqual(imports[1], { name: 'E2E 导入.pur', dataLength: Buffer.from('puref-e2e').toString('base64').length })
  const importWrite = writes.find(write => write.path === 'Pur画布/E2E 导入.PurStudio')
  assert.ok(importWrite !== undefined, `import canvas write missing: ${JSON.stringify(writes.map(write => write.path))}`)
  const imported = JSON.parse(importWrite.content)
  assert.equal(imported.elements[0].type, 'text')
  assert.equal(imported.elements[0].content, IMPORTED_TEXT)
  assert.match(await page.locator('.ov-doctab').first().innerText(), /E2E 导入\.PurStudio/)
  await shot('canvas-dialog-imported')

  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({
    ok: true,
    writes: writes.map(write => write.path),
    imports,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('canvas-dialog-failure')
  console.error('e2e-canvas-dialog: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
