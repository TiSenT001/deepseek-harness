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
page.on('pageerror', (error) => pageErrors.push(String(error.stack ?? error)))
// Do not restore the host's view memory: it may point at canvases from an
// earlier test run. The suite creates no vault files.
await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'GET') {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
})

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)
  const expand = page.locator('[data-sidebar-right-expand]').first()
  await expand.waitFor({ state: 'visible', timeout: 15000 })
  await expand.click({ force: true })
  await page.waitForTimeout(800)
  let guide = page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]')
  // The Sidebar tab is opt-in in the plugin settings. Keep the settings API in
  // a mutable mock for the whole run so the switch can be exercised through the
  // real UI without touching the user's saved configuration.
  const currentSettings = await page.evaluate(async () => (await fetch('/obsidian/api/pur/settings')).json())
  let mockSettings = { ...currentSettings }
  await page.route('**/obsidian/api/pur/settings*', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockSettings),
      })
      return
    }
    if (route.request().method() === 'POST') {
      let patch = {}
      try {
        patch = route.request().postDataJSON() ?? {}
      } catch {
        patch = {}
      }
      mockSettings = { ...mockSettings, ...patch }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockSettings),
      })
      return
    }
    await route.continue()
  })
  if (await guide.count() === 0) {
    await page.evaluate(async () => {
      await fetch('/obsidian/api/pur/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ showInSidebar: true }),
      })
      window.dispatchEvent(new Event('dsh-obsidian-vault:settings-changed'))
    })
    await page.waitForTimeout(1000)
    guide = page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]')
  }
  assert.equal(await guide.count(), 1, 'knowledge-base guide entry is missing')
  await guide.first().click({ force: true })
  await page.waitForTimeout(1500)
  assert.equal(await page.locator('[data-vault-sidebar="true"]').count(), 1, 'knowledge-base Sidebar body is missing')
  const filter = page.locator('[data-vault-filter="true"]')
  assert.equal(await filter.count(), 1, 'Sidebar filter is missing')
  await filter.fill('AssetViewer')
  await page.waitForTimeout(300)
  const rows = page.locator('[data-note-path]')
  const rowCount = await rows.count()
  assert.ok(rowCount > 0, 'Sidebar note rows are missing')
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

  // Exercise the real switch through the settings dialog: turning it off must
  // remove the main-page action without a reload, and turning it back on must
  // restore it. The settings API stays mocked above.
  const setSidebarSwitch = async (enabled) => {
    await page.locator('button[aria-label="设置"]').first().click({ force: true })
    await page.waitForTimeout(900)
    await page.locator('[data-plugin="pur-studio"] button').first().click({ force: true })
    await page.waitForTimeout(500)
    const toggle = page.getByLabel('在右侧栏显示知识库')
    assert.equal(await toggle.isChecked(), !enabled, 'sidebar switch starts in the wrong state')
    const label = page.locator('label:has(input[aria-label="在右侧栏显示知识库"])').first()
    await label.scrollIntoViewIfNeeded()
    await label.click({ force: true })
    await page.waitForTimeout(200)
    assert.equal(await toggle.isChecked(), enabled, 'sidebar switch did not change state')
    const row = page.locator('[data-plugin="pur-studio"]').first()
    const [response] = await Promise.all([
      page.waitForResponse((candidate) => candidate.url().includes('/obsidian/api/pur/settings') && candidate.request().method() === 'POST'),
      row.getByRole('button', { name: '保存' }).first().click({ force: true }),
    ])
    assert.equal(response.status(), 200, 'sidebar setting save failed')
    await page.waitForTimeout(900)
    await page.locator('[role="dialog"][aria-label="设置"] button[aria-label="关闭"]').first().click({ force: true })
    await page.waitForTimeout(900)
  }
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1000)
  await setSidebarSwitch(false)
  assert.equal(await page.locator('button[aria-label="在侧边栏打开"]').count(), 0, 'switch off did not remove the main-page action live')
  await setSidebarSwitch(true)
  assert.equal(await page.locator('button[aria-label="在侧边栏打开"]').count(), 1, 'switch on did not restore the main-page action live')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, rows: rowCount, screenshot: join(outDir, 'sidebar-vault.png') }))
} catch (error) {
  console.error('e2e-sidebar: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
