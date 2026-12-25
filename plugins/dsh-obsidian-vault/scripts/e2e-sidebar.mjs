/**
 * Browser E2E for the knowledge-base workspace pinned in the DSH right Sidebar.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-sidebar.mjs
 *
 * The suite writes a screenshot to `.artifacts/e2e/sidebar-vault.png` and skips
 * cleanly when no host URL is supplied. Settings and view memory are mocked for
 * the run so the test never writes the user's configuration.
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

// Keep the plugin settings API in a mutable mock for the whole run so the
// switch is exercised through the real UI without touching the user's saved
// configuration. The first read mirrors the host's real settings with
// `showInSidebar` forced off, so the suite starts from a deterministic disabled
// state before the plugin's initial settings fetch.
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
  if (route.request().method() === 'POST') {
    let patch = {}
    try {
      patch = route.request().postDataJSON() ?? {}
    } catch {
      patch = {}
    }
    mockSettings = { ...(mockSettings ?? {}), ...patch }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSettings) })
    return
  }
  await route.continue()
})

/**
 * Wait for the on-screen Session's right Sidebar to expand and show the vault
 * workspace, with no legacy compact reader anywhere.
 */
async function expectVaultPinned(label) {
  const vault = page.locator('[data-sidebar-right-session]:not([hidden]) .ov-root').first()
  await vault.waitFor({ state: 'visible', timeout: 10000 })
  const expanded = page.locator('[data-sidebar-right-session][data-sidebar-right-open]:visible')
  await expanded.first().waitFor({ state: 'visible', timeout: 10000 })
  assert.equal(await expanded.count(), 1, `${label}: right Sidebar is not expanded for the on-screen Session`)
  assert.equal(await page.locator('[data-vault-sidebar="true"]').count(), 0, 'legacy compact Sidebar reader is still rendered')
  // Old Sessions' vault tabs are closed when a visit arrives, so only the
  // on-screen Conversation keeps a mounted workspace (hidden instances included).
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sidebar-right-session] .ov-root').length === 1,
    null,
    { timeout: 5000 },
  )
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 1, `${label}: vault workspaces accumulated across Sessions`)
  return vault
}

/** All Session rows in the left sidebar, as their `data-row-key` values. */
async function sessionRowKeys() {
  return page.locator('[role="treeitem"][data-row-key^="session:"]').evaluateAll(
    rows => rows.map(row => row.getAttribute('data-row-key')),
  )
}

/** The `data-row-key` of the currently selected Session row. */
async function selectedSessionKey() {
  const selected = page.locator('[role="treeitem"][data-row-key^="session:"][aria-selected="true"]')
  if (await selected.count() === 0) return undefined
  return selected.first().getAttribute('data-row-key')
}

/** Switch Conversations by clicking one Session row and waiting for its selection. */
async function selectSession(rowKey) {
  const row = page.locator(`[role="treeitem"][data-row-key="${rowKey}"]`).first()
  await row.scrollIntoViewIfNeeded()
  await row.click({ force: true })
  await page.waitForFunction(
    (target) => document.querySelector(`[role="treeitem"][data-row-key="${target}"]`)?.getAttribute('aria-selected') === 'true',
    rowKey,
    { timeout: 10000 },
  )
}

/** Open the first Session row from the left sidebar to return to the Conversation. */
async function openConversation() {
  // A prior visit may have collapsed the DSH left Sidebar; expand it before
  // looking for the Session rows the tests switch between.
  if (await page.locator('[role="treeitem"][data-row-key^="session:"]').count() === 0) {
    const expand = page.locator('button[aria-label="打开侧边栏"]:visible').first()
    if (await expand.count() > 0) {
      await expand.click({ force: true })
      await page.waitForFunction(
        () => document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]').length > 0,
        null,
        { timeout: 5000 },
      ).catch(() => undefined)
    }
  }
  const rows = page.locator('[role="treeitem"][data-row-key^="session:"]')
  assert.ok(await rows.count() > 0, 'session list rows are missing')
  const key = await rows.first().getAttribute('data-row-key')
  assert.ok(key !== null, 'first session row has no key')
  await selectSession(key)
  await page.waitForTimeout(1200)
}

/** Return Session row keys, creating a Session through the workspace row when only one exists. */
async function ensureTwoSessions() {
  let keys = await sessionRowKeys()
  if (keys.length >= 2) return keys
  const existing = keys
  const create = page.locator('button[aria-label*="新建会话"], button[aria-label*="New session"]').first()
  assert.ok(await create.count() > 0, 'only one Session row exists and no new-session control was found')
  await create.click({ force: true })
  await page.waitForFunction(
    (previous) => {
      const rows = [...document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]')]
      return rows.some(row => row.getAttribute('aria-selected') === 'true' && !previous.includes(row.getAttribute('data-row-key')))
    },
    existing,
    { timeout: 15000 },
  )
  keys = await sessionRowKeys()
  assert.ok(keys.length >= 2, 'creating a Session did not add a second row')
  return keys
}

/**
 * Open the vault plugin's settings dialog from the main workspace top bar. The
 * conversation has no entry to this dialog, so the caller must be on the
 * knowledge-base panel first.
 * @returns the settings dialog locator.
 */
async function openSettingsDialog() {
  const ribbon = page.locator('button[aria-label="设置"]:visible').first()
  assert.ok(await ribbon.count() > 0, 'vault settings button is not visible; open the knowledge-base panel first')
  await ribbon.click({ force: true })
  await page.waitForTimeout(1000)
  const dialog = page.locator('[role="dialog"][aria-label="设置"]')
  await dialog.waitFor({ state: 'visible', timeout: 10000 })
  return dialog
}

/**
 * Toggle the sidebar switch in General settings and wait for its immediate
 * save. Also asserts that the switch is absent from the Pur Studio card.
 */
async function setSidebarSwitch(expected, target) {
  const dialog = await openSettingsDialog()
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
  // The mocked setting starts off: nothing may be pinned automatically and the
  // knowledge-base guide entry stays absent.
  await page.waitForTimeout(900)
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'vault workspace opened while the sidebar setting was off')
  assert.equal(await page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]').count(), 0, 'guide entry should start hidden')

  // Open the DSH left Sidebar while the Conversation is on screen. Expanding
  // it after a global knowledge-base panel is selected shows only workspace
  // rows, so the Session list has to be mounted before that panel opens.
  if (await page.locator('[role="treeitem"][data-row-key^="session:"]').count() === 0) {
    const openSidebar = page.locator('[data-sidebar-toggle][aria-label="打开侧边栏"]:visible').first()
    if (await openSidebar.count() > 0) {
      await openSidebar.click({ force: true })
      await page.waitForFunction(
        () => document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]').length > 0,
        null,
        { timeout: 5000 },
      )
    }
  }

  // A fresh blank session shows only the composer and ignores the global
  // knowledge-base switch; select a real Conversation before opening the panel.
  const initialRows = page.locator('[role="treeitem"][data-row-key^="session:"]')
  if (await initialRows.count() > 0) {
    await initialRows.first().click({ force: true })
    await page.waitForTimeout(900)
  }

  // The legacy main-page Sidebar button is gone; the workspace is enabled from
  // the plugin's own settings dialog.
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1500)
  assert.equal(await page.locator('button[aria-label="在侧边栏打开"]').count(), 0, 'legacy open-in-sidebar button is still rendered')

  // Enable the switch from the main workspace. A global panel owns the main
  // column, so the scene is not pinned yet; returning to the Conversation must
  // open and expand the vault by itself, without opening the guide.
  await setSidebarSwitch(false, true)
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'sidebar vault opened while the main panel owned the column')
  await openConversation()
  const sidebar = await expectVaultPinned('enabling the sidebar setting')

  assert.equal(await sidebar.count(), 1, 'full vault workspace is not inside the right Sidebar')
  assert.ok(await sidebar.locator('.ov-top').count() > 0, 'vault top bar is missing')
  assert.ok(await sidebar.locator('.ov-ribbon button').count() >= 4, 'vault ribbon is missing')
  assert.equal(await sidebar.locator('.ov-top button[aria-label="大纲"]').count(), 0, 'duplicate top-bar rail toggle is still rendered')
  assert.equal(await sidebar.locator('.ov-ribbon button[aria-label="切换右侧边栏"]').count(), 1, 'ribbon rail toggle is missing')
  assert.ok(await sidebar.locator('.ov-main-column').count() > 0, 'vault main column is missing')

  // Opening the main knowledge-base panel hides the right Sidebar: its pinned
  // tab and hidden workspace must be closed, then rebuilt when returning to the
  // Conversation so both share the latest workspace state.
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sidebar-right-session] .ov-root').length === 0,
    null,
    { timeout: 5000 },
  )
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'hidden sidebar vault remained while the main vault panel was open')
  await openConversation()
  await expectVaultPinned('returning from the main knowledge-base panel')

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

  // The guide entry is still offered from the strip's add-page control; picking
  // it reveals the already-open vault page in place of the guide.
  const addTab = page.locator('[data-dockkit-add-tab]:visible').first()
  await addTab.waitFor({ state: 'visible', timeout: 5000 })
  await addTab.click({ force: true })
  const guideEntry = page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]:visible').first()
  await guideEntry.waitFor({ state: 'visible', timeout: 5000 })
  assert.equal(await page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]:visible').count(), 1, 'knowledge-base guide entry is missing')
  await guideEntry.scrollIntoViewIfNeeded()
  await guideEntry.click({ force: true })
  await page.waitForTimeout(800)
  await expectVaultPinned('picking the vault guide entry')

  // Pick two persistent Conversations for the arrival tests. The top row can be
  // an unsent "新会话" that DSH drops once it loses selection, so skip it when
  // other rows exist.
  const keys = await ensureTwoSessions()
  const stable = keys.length >= 3 ? keys.slice(1, 3) : keys
  const firstKey = stable[0]
  const otherKey = stable[1] ?? keys.find(key => key !== firstKey)
  assert.ok(firstKey !== undefined && otherKey !== undefined, 'two Session rows are required')
  await selectSession(firstKey)
  await expectVaultPinned('switching to the first Conversation')

  // Closing the tab manually must not reopen it inside the same Session visit.
  // Background Session seats keep their own dock strips in the DOM, so target
  // the vault chip inside the on-screen Sidebar rather than the first close
  // control anywhere on the page.
  const closeButton = page.locator([
    '[data-sidebar-right-session][data-sidebar-right-open]:visible',
    '[data-dockkit-tab]:has([data-plugin="dsh-obsidian-vault"][data-slot="sidebar.right.pane.tab.title"])',
    '[data-dockkit-tab-close]',
  ].join(' ')).first()
  await closeButton.waitFor({ state: 'visible', timeout: 5000 })
  await closeButton.click({ force: true })
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sidebar-right-session]:not([hidden]) .ov-root').length === 0,
    null,
    { timeout: 5000 },
  )
  await page.waitForTimeout(1200)
  assert.equal(await page.locator('[data-sidebar-right-session]:not([hidden]) .ov-root').count(), 0, 'vault tab reopened after a manual close')
  assert.equal(await page.locator('[data-sidebar-right-session][data-sidebar-right-open]:visible').count(), 0, 'right Sidebar reopened after a manual close')

  // Switching Conversations pins each arrival, including the Session whose tab
  // was closed manually.
  await selectSession(otherKey)
  await expectVaultPinned('switching to the other Conversation')
  await selectSession(firstKey)
  await expectVaultPinned('switching back after a manual close')

  // Collapsing the column is also left alone in the same visit; switching away
  // and back restores the expanded column.
  const collapse = page.locator('[data-sidebar-right-toggle]:visible').first()
  await collapse.waitFor({ state: 'visible', timeout: 5000 })
  await collapse.click({ force: true })
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]').length === 0,
    null,
    { timeout: 5000 },
  )
  await page.waitForTimeout(1200)
  assert.equal(await page.locator('[data-sidebar-right-session][data-sidebar-right-open]:visible').count(), 0, 'right Sidebar re-expanded after a manual collapse')
  await selectSession(otherKey)
  await expectVaultPinned('switching away after a manual collapse')
  await selectSession(firstKey)
  await expectVaultPinned('switching back after a manual collapse')

  // Turn the switch off: automatic opening stops and the tab type is
  // unregistered, so later Conversation switches do not show the workspace.
  // The switch lives in the main workspace settings dialog, so open that panel
  // first; this also closes the hidden Sidebar instance.
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1500)
  await setSidebarSwitch(true, false)
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sidebar-right-session] .ov-root').length === 0,
    null,
    { timeout: 5000 },
  )
  await page.waitForTimeout(900)
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'vault tab remained after switch off')
  assert.equal(await page.locator('[data-sidebar-right-guide-entry="obsidian-vault"]').count(), 0, 'guide entry remained after switch off')
  await selectSession(otherKey)
  await page.waitForTimeout(1500)
  assert.equal(await page.locator('[data-sidebar-right-session] .ov-root').count(), 0, 'vault tab auto-opened after switch off')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, screenshot: join(outDir, 'sidebar-vault.png') }))
} catch (error) {
  await page.screenshot({ path: join(outDir, 'failure-sidebar.png') }).catch(() => undefined)
  console.error('e2e-sidebar: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
