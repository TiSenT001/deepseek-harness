/**
 * Browser E2E for the full knowledge-base workspace in the DSH right Sidebar.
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

/** Open a session from the left sidebar to return to the Conversation. */
async function openConversation() {
  const sessions = page.locator('[role="treeitem"][data-row-key^="session:"]')
  assert.ok(await sessions.count() > 0, 'session list rows are missing')
  await sessions.first().click({ force: true })
  await page.waitForTimeout(1500)
}

/**
 * Toggle the sidebar switch in General settings and wait for its immediate
 * save. Also asserts that the switch is absent from the Pur Studio card.
 */
async function setSidebarSwitch(expected, target) {
  await page.locator('button[aria-label="设置"]:visible').first().click({ force: true })
  await page.waitForTimeout(1000)
  const dialog = page.locator('[role="dialog"][aria-label="设置"]')
  const toggle = page.getByLabel('在侧边栏显示')
  await toggle.waitFor({ state: 'attached', timeout: 5000 })
  assert.equal(await toggle.isChecked(), expected, 'sidebar switch starts in the wrong state')
  assert.equal(await dialog.locator('[data-plugin="pur-studio"] input[aria-label="在侧边栏显示"]').count(), 0, 'sidebar switch is still inside the Pur Studio card')
  const purCard = dialog.locator('[data-plugin="pur-studio"]').first()
  await purCard.waitFor({ state: 'visible', timeout: 5000 })
  await purCard.locator('button').first().click({ force: true })
  await page.waitForTimeout(500)
  assert.equal((await purCard.innerText()).includes('在侧边栏显示'), false, 'sidebar switch is still shown in the Pur Studio card')
  const label = page.locator('label:has(input[aria-label="在侧边栏显示"])').first()
  await label.scrollIntoViewIfNeeded()
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => candidate.url().includes('/obsidian/api/pur/settings') && candidate.request().method() === 'POST'),
    label.click({ force: true }),
  ])
  assert.equal(response.status(), 200, 'sidebar setting save failed')
  assert.equal((await response.json()).showInSidebar, target, 'sidebar setting was not saved')
  await page.waitForTimeout(900)
  assert.equal(await toggle.isChecked(), target, 'sidebar switch did not reflect the saved value')
  await dialog.locator('button[aria-label="关闭"]').first().click({ force: true })
  await page.waitForTimeout(900)
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const expand = page.locator('[data-sidebar-right-expand]').first()
  await expand.waitFor({ state: 'visible', timeout: 20000 })
  await expand.click({ force: true })
  await page.waitForTimeout(900)
  // The Sidebar tab is opt-in in the plugin settings. Keep the settings API in
  // a mutable mock for the whole run so the switch can be exercised through the
  // real UI without touching the user's saved configuration.
  const currentSettings = await page.evaluate(async () => (await fetch('/obsidian/api/pur/settings')).json())
  let mockSettings = { ...currentSettings, showInSidebar: false }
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
  await page.evaluate(() => window.dispatchEvent(new Event('dsh-obsidian-vault:settings-changed')))
  await page.waitForTimeout(900)
  assert.equal(await page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]').count(), 0, 'guide entry should start hidden')

  // The legacy main-page Sidebar button is gone; enable the workspace from the
  // plugin's own settings dialog instead.
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1500)
  assert.equal(await page.locator('button[aria-label="在侧边栏打开"]').count(), 0, 'legacy open-in-sidebar button is still rendered')
  await setSidebarSwitch(false, true)

  // Return to the Conversation and open the full workspace from the guide entry.
  await openConversation()
  const guide = page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]')
  if (await guide.count() === 0) {
    const reopen = page.locator('[data-sidebar-right-expand]').first()
    if (await reopen.count() > 0) {
      await reopen.click({ force: true })
      await page.waitForTimeout(900)
    }
  }
  assert.equal(await guide.count(), 1, 'knowledge-base guide entry is missing')
  await guide.first().click({ force: true })
  await page.waitForTimeout(1600)

  const sidebar = page.locator('[data-sidebar-right-session] .ov-root').first()
  await sidebar.waitFor({ state: 'visible', timeout: 10000 })
  assert.equal(await sidebar.count(), 1, 'full vault workspace is not inside the right Sidebar')
  assert.equal(await page.locator('[data-vault-sidebar="true"]').count(), 0, 'legacy compact Sidebar reader is still rendered')
  assert.ok(await sidebar.locator('.ov-top').count() > 0, 'vault top bar is missing')
  assert.ok(await sidebar.locator('.ov-ribbon button').count() >= 4, 'vault ribbon is missing')
  assert.ok(await sidebar.locator('.ov-main-column').count() > 0, 'vault main column is missing')

  // The narrow Sidebar layout still keeps the explorer available as a drawer.
  const filesButton = sidebar.locator('button[aria-label="文件"]').first()
  assert.ok(await filesButton.count() > 0, 'vault files ribbon entry is missing')
  await filesButton.click({ force: true })
  await page.waitForTimeout(500)
  assert.ok(await sidebar.locator('.ov-explorer.ov-pane-open').count() > 0, 'explorer drawer did not open inside the Sidebar vault')
  await sidebar.locator('.ov-scrim').click({ force: true })
  await page.waitForTimeout(300)

  // Open a note through the full workspace quick switcher.
  await sidebar.locator('.ov-main-column').click({ position: { x: 120, y: 160 }, force: true })
  await page.keyboard.press('Control+o')
  await page.waitForTimeout(500)
  const quick = page.locator('.ov-quick-input')
  assert.equal(await quick.count(), 1, 'quick switcher did not open inside the Sidebar vault')
  await quick.fill('AssetViewer')
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1000)
  assert.match(await sidebar.innerText(), /AssetViewer/, 'note did not open inside the Sidebar vault')
  await page.screenshot({ path: join(outDir, 'sidebar-vault.png') })

  // Turn the switch off from the main vault; the Sidebar tab and guide entry
  // must disappear without a reload.
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1400)
  await setSidebarSwitch(true, false)
  await openConversation()
  assert.equal(await page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]').count(), 0, 'guide entry remained after switch off')
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'vault tab remained after switch off')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, screenshot: join(outDir, 'sidebar-vault.png') }))
} catch (error) {
  console.error('e2e-sidebar: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
