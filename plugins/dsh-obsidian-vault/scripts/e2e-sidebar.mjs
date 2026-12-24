/**
 * Browser E2E for the compact knowledge-base tab in the DSH right Sidebar.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-sidebar.mjs
 *
 * The suite writes a screenshot to `.artifacts/e2e/sidebar-vault.png` and skips
 * cleanly when no host URL is supplied.
 * @module dsh-obsidian-vault/scripts/e2e-sidebar
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-sidebar: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' })
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error)))

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)
  const expand = page.locator('[data-sidebar-right-expand]').first()
  assert.ok(await expand.count() > 0, 'right Sidebar expand control is missing')
  await expand.click({ force: true })
  await page.waitForTimeout(800)
  const guide = page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]')
  assert.equal(await guide.count(), 1, 'knowledge-base guide entry is missing')
  await guide.first().click({ force: true })
  await page.waitForTimeout(1500)
  assert.equal(await page.locator('[data-vault-sidebar="true"]').count(), 1, 'knowledge-base Sidebar body is missing')
  const filter = page.locator('[data-vault-filter="true"]')
  assert.equal(await filter.count(), 1, 'Sidebar filter is missing')
  await filter.fill('AssetViewer')
  await page.waitForTimeout(300)
  const rows = page.locator('[data-note-path]')
  assert.ok(await rows.count() > 0, 'Sidebar note rows are missing')
  await rows.first().click({ force: true })
  await page.waitForTimeout(800)
  assert.ok(await page.locator('[data-vault-reader="true"]').innerText().then(text => text.length > 0), 'Sidebar reader is empty')
  await page.screenshot({ path: join(outDir, 'sidebar-vault.png') })
  // The Sidebar action must open the selected note in the main vault, then the
  // main-page action must switch back to the Conversation and reveal the tab.
  const openMain = page.locator('button[aria-label="在主工作区打开"]').first()
  assert.ok(await openMain.count() > 0, 'Sidebar open-in-main action is missing')
  await openMain.click({ force: true })
  await page.waitForTimeout(1000)
  const mainText = await page.locator('body').innerText()
  assert.match(mainText, /AssetViewer/)
  const openSidebar = page.locator('button[aria-label="在侧边栏打开"]').first()
  assert.ok(await openSidebar.count() > 0, 'main-page open-in-sidebar action is missing')
  await openSidebar.click({ force: true })
  await page.waitForTimeout(900)
  assert.equal(await page.locator('[data-vault-sidebar="true"]').count(), 1, 'main-page action did not reveal the Sidebar vault')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, rows: await rows.count(), screenshot: join(outDir, 'sidebar-vault.png') }))
} catch (error) {
  console.error('e2e-sidebar: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
