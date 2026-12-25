/**
 * Browser E2E for the knowledge-base tab fixed at the front of the right
 * Sidebar strip. A non-leading page opens beside it, drags neither lift the
 * vault chip nor preview a slot ahead of it, and closing the vault tab then
 * switching Sessions reopens it first. In a crowded strip the fixed vault chip
 * stays visible and clickable while the rest scrolls, including on a plain
 * vertical wheel. The suite creates no vault files, seeds a layout only in this
 * browser context's localStorage, and mocks view memory and the plugin
 * settings, so it never touches user files or settings.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-sidebar-leading.mjs
 *
 * Writes `.artifacts/e2e/sidebar-leading.png` and skips when no URL is given.
 * @module dsh-obsidian-vault/scripts/e2e-sidebar-leading
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-sidebar-leading: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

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
      mockSettings = { ...(await response.json()), showInSidebar: true }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSettings) })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSettings ?? {}) })
})

/** Session rows currently rendered in the DSH left sidebar. */
async function sessionRows() {
  return await page.locator('[role="treeitem"][data-row-key^="session:"]').evaluateAll(rows =>
    rows.map(row => ({
      key: row.getAttribute('data-row-key'),
      text: (row.textContent ?? '').trim(),
    })))
}

/** Select one Session row and wait until it is the selected row. */
async function selectSession(rowKey) {
  await page.locator(`[role="treeitem"][data-row-key="${rowKey}"]`).first().click({ force: true })
  await page.waitForFunction(
    (target) => document.querySelector(`[role="treeitem"][data-row-key="${target}"]`)?.getAttribute('aria-selected') === 'true',
    rowKey,
    { timeout: 10000 },
  )
  await page.waitForTimeout(1800)
}

/** Open the DSH left Sidebar and wait for its Session rows. */
async function ensureVisibleSessionRows() {
  if (await page.locator('[role="treeitem"][data-row-key^="session:"]').count() > 0) return
  const openSidebar = page.locator('[data-sidebar-toggle][aria-label="打开侧边栏"]:visible').first()
  if (await openSidebar.count() === 0) return
  await openSidebar.click({ force: true })
  await page.waitForFunction(
    () => document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]').length > 0,
    null,
    { timeout: 10000 },
  ).catch(() => undefined)
}

/** The open right Sidebar of the Session currently on screen. */
function visibleRightbar() {
  return page.locator('[data-sidebar-right-session][data-sidebar-right-open]:visible').first()
}

/** Titles and vault identity of the visible right Sidebar strip, in strip order. */
async function strip() {
  return await page.evaluate(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    if (root === undefined) return undefined
    return [...root.querySelectorAll('[data-dockkit-tab]')].map((tab) => ({
      title: (tab.querySelector('[data-dockkit-tab-title]')?.textContent ?? '').trim(),
      vault: tab.querySelector('[data-plugin="dsh-obsidian-vault"][data-slot="sidebar.right.pane.tab.title"]') !== null,
      active: tab.getAttribute('aria-selected') === 'true',
    }))
  })
}

/** Wait until the visible strip shows exactly `count` tabs with the vault first. */
async function expectVaultFirst(count, label) {
  try {
    await page.waitForFunction((expected) => {
      const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
        .find(element => element.offsetParent !== null)
      if (root === undefined) return false
      const tabs = [...root.querySelectorAll('[data-dockkit-tab]')]
      return tabs.length === expected
        && tabs[0]?.querySelector('[data-plugin="dsh-obsidian-vault"][data-slot="sidebar.right.pane.tab.title"]') !== null
    }, count, { timeout: 15000 })
  } catch (error) {
    const current = await strip()
    throw new Error(`${label}: expected ${count} tabs with the vault first, got ${JSON.stringify(current)}: ${String(error)}`)
  }
  return await strip()
}

/** Geometry and hit target of the visible fixed vault chip and its scrolling strip. */
async function crowdedStrip() {
  return await page.evaluate(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .filter(element => element.offsetParent !== null)
      .at(-1)
    if (root === undefined) return undefined
    const fixed = root.querySelector('[data-dockkit-strip-fixed]')
    const box = root.querySelector('[data-dockkit-strip-tabs]')
    const active = root.querySelector('[data-dockkit-strip] [data-dockkit-tab][aria-selected="true"]')
    const vault = fixed?.querySelector('[data-dockkit-tab]')
    const rect = vault?.getBoundingClientRect()
    const hit = rect === undefined ? null : document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return {
      fixedTitles: [...(fixed?.querySelectorAll('[data-dockkit-tab]') ?? [])]
        .map(tab => (tab.querySelector('[data-dockkit-tab-title]')?.textContent ?? '').trim()),
      tabCount: root.querySelectorAll('[data-dockkit-tab]').length,
      active: (active?.querySelector('[data-dockkit-tab-title]')?.textContent ?? '').trim() || null,
      activeInFixed: active !== null && active.closest('[data-dockkit-strip-fixed]') !== null,
      scrollLeft: box === null ? 0 : Math.round(box.scrollLeft),
      clientWidth: box?.clientWidth ?? 0,
      scrollWidth: box?.scrollWidth ?? 0,
      vaultVisible: rect === undefined ? false : rect.x >= 0 && rect.x + rect.width <= window.innerWidth,
      vaultHit: rect !== undefined && hit?.closest('[data-dockkit-tab]') === vault,
    }
  })
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)
  await ensureVisibleSessionRows()
  // Let the left Sidebar finish its slide before a Session row is clicked; a
  // click that lands on a moving row only hovers it.
  await page.waitForTimeout(1000)
  const rows = await sessionRows()
  // Skip the unsent "新会话" draft row, which DSH drops once it loses selection.
  const persistent = rows.filter(row => row.key !== null && !/^(新会话|New session)/.test(row.text))
  const stable = persistent.slice(0, 2)
  assert.equal(stable.length, 2, `two persistent Session rows are required, found ${JSON.stringify(rows)}`)
  const [firstKey, otherKey] = stable.map(row => row.key)
  assert.ok(firstKey !== null && otherKey !== null, 'Session rows must have keys')

  await selectSession(firstKey)
  const initial = await expectVaultFirst(1, 'pinning the vault in the first Session')
  assert.equal(initial[0]?.vault, true)

  // Open a non-leading page through the strip's add control and the guide.
  const rightbar = visibleRightbar()
  await rightbar.locator('[data-dockkit-add-tab]').first().click({ force: true })
  const filesEntry = rightbar.locator('[data-sidebar-right-guide-entry="files"]').first()
  await filesEntry.waitFor({ state: 'visible', timeout: 5000 })
  await filesEntry.click({ force: true })
  const withFiles = await expectVaultFirst(2, 'opening Files beside the vault')
  assert.equal(withFiles[1]?.vault, false, 'Files should be the non-leading tab after the vault')

  // The vault chip is pinned: dragging it moves nothing and starts no preview.
  const vaultChip = rightbar.locator('[data-dockkit-tab]:has([data-plugin="dsh-obsidian-vault"][data-slot="sidebar.right.pane.tab.title"])').first()
  const vaultBox = await vaultChip.boundingBox()
  assert.ok(vaultBox !== null, 'vault chip is not visible')
  const filesChip = rightbar.locator('[data-dockkit-tab]').nth(1)
  const filesBox = await filesChip.boundingBox()
  assert.ok(filesBox !== null, 'Files chip is not visible')
  await page.mouse.move(vaultBox.x + 12, vaultBox.y + vaultBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(filesBox.x + filesBox.width / 2, filesBox.y + filesBox.height / 2, { steps: 10 })
  await page.waitForTimeout(150)
  assert.equal(await page.locator('[data-dockkit-caret]:visible').count(), 0, 'dragging the fixed vault chip started a placement preview')
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expectVaultFirst(2, 'after trying to drag the fixed vault chip')

  // Another chip cannot preview or land before the fixed vault chip.
  const filesBox2 = await filesChip.boundingBox()
  assert.ok(filesBox2 !== null, 'Files chip is not visible')
  await page.mouse.move(filesBox2.x + filesBox2.width / 2, filesBox2.y + filesBox2.height / 2)
  await page.mouse.down()
  await page.mouse.move(vaultBox.x + 2, vaultBox.y + vaultBox.height / 2, { steps: 10 })
  await page.waitForTimeout(150)
  assert.equal(await page.locator('[data-dockkit-caret]:visible').count(), 0, 'another chip previewed a slot before the fixed vault chip')
  await page.mouse.up()
  await page.waitForTimeout(300)
  const afterDrags = await expectVaultFirst(2, 'after trying to drop another chip before the vault')
  assert.deepEqual(afterDrags.map(tab => tab.vault), [true, false], 'a drag changed the fixed strip order')

  // Close the vault tab, then return to this Session after a visit elsewhere:
  // the pin reopens the page at the end of the strip, where only leading order
  // moves it back in front of the remaining Files tab.
  await vaultChip.locator('[data-dockkit-tab-close]').first().click({ force: true })
  await page.waitForFunction(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    return root !== undefined
      && root.querySelector('[data-plugin="dsh-obsidian-vault"][data-slot="sidebar.right.pane.tab.title"]') === null
      && root.querySelectorAll('[data-dockkit-tab]').length === 1
  }, null, { timeout: 10000 })
  const afterClose = await strip()
  assert.equal(afterClose?.length, 1)
  assert.equal(afterClose[0]?.vault, false, 'the Files tab should remain after closing the vault')

  await selectSession(otherKey)
  await expectVaultFirst(1, 'pinning the vault in the other Session')
  await selectSession(firstKey)
  const reopened = await expectVaultFirst(2, 'reopening the vault after returning')
  assert.equal(reopened[0]?.active, true, 'the reopened vault tab should be active')

  // A crowded strip: seed twelve tabs for this Session in this browser
  // context, reload so the store restores them, and select the Session again.
  const scope = firstKey.replace(/^session:/, '')
  const seededTabs = {
    tab1: { id: 'tab1', kind: 'obsidian-vault', contentId: 'sidebar://obsidian-vault', title: '知识库' },
  }
  const seededOrder = ['tab1']
  for (let index = 2; index <= 12; index += 1) {
    const id = `tab${index}`
    seededTabs[id] = {
      id,
      kind: 'guide',
      contentId: `sidebar://guide/${index}`,
      title: `标签 ${String(index - 1).padStart(2, '0')} 一个比较长的标题`,
    }
    seededOrder.push(id)
  }
  const crowdedLayout = {
    nodes: { pane1: { kind: 'pane', id: 'pane1', host: 'dock', tabs: seededOrder, activeTabId: 'tab12' } },
    tabs: seededTabs,
    rootId: 'pane1',
    floats: [],
    activePaneId: 'pane1',
    expanded: true,
    mode: 'push',
  }
  await page.evaluate(({ storageScope, layout }) => {
    window.localStorage.setItem(
      `dsh.sidebar-right.v1.${storageScope}`,
      JSON.stringify({ bySession: { [storageScope]: { layout, minted: 12 } } }),
    )
  }, { storageScope: scope, layout: crowdedLayout })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)
  await ensureVisibleSessionRows()
  await page.waitForTimeout(800)
  await selectSession(firstKey)
  await page.waitForFunction(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    return root !== undefined
      && root.querySelector('[data-dockkit-strip-fixed]') !== null
      && root.querySelectorAll('[data-dockkit-tab]').length === 12
  }, null, { timeout: 15000 })

  const crowded = await crowdedStrip()
  assert.equal(crowded?.tabCount, 12, `expected a crowded strip, got ${JSON.stringify(crowded)}`)
  assert.deepEqual(crowded?.fixedTitles, ['知识库'], 'only the vault chip should be fixed')
  assert.ok((crowded?.scrollWidth ?? 0) > (crowded?.clientWidth ?? 0), `the strip should overflow: ${JSON.stringify(crowded)}`)
  assert.equal(crowded?.vaultVisible, true, 'the fixed vault chip should start visible')

  // Scroll the chip box to its far end: the fixed chip stays on screen and is
  // still the element under its own centre.
  const scrollBox = visibleRightbar().locator('[data-dockkit-strip-tabs]').first()
  await page.evaluate(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    const box = root?.querySelector('[data-dockkit-strip-tabs]')
    if (box) box.scrollLeft = box.scrollWidth
  })
  await page.waitForTimeout(400)
  const atEnd = await crowdedStrip()
  assert.ok((atEnd?.scrollLeft ?? 0) > 0, `the strip did not scroll: ${JSON.stringify(atEnd)}`)
  assert.equal(atEnd?.vaultVisible, true, 'the fixed vault chip scrolled out of view')
  assert.equal(atEnd?.vaultHit, true, 'the fixed vault chip is covered while the strip is scrolled')
  const fixedChip = visibleRightbar().locator('[data-dockkit-strip-fixed] [data-dockkit-tab]').first()

  // A plain vertical wheel scrolls the strip horizontally instead of the page.
  await page.evaluate(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    const box = root?.querySelector('[data-dockkit-strip-tabs]')
    if (box) box.scrollLeft = 0
  })
  await page.waitForTimeout(300)
  const wheelStart = await crowdedStrip()
  assert.equal(wheelStart?.scrollLeft, 0, `the strip should be at its left edge before the wheel: ${JSON.stringify(wheelStart)}`)
  const wheelBox = await scrollBox.boundingBox()
  assert.ok(wheelBox !== null, 'the scrolling strip is not visible')
  await page.mouse.move(wheelBox.x + Math.min(80, wheelBox.width / 2), wheelBox.y + wheelBox.height / 2)
  const pageScrollBefore = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, 240)
  await page.waitForTimeout(400)
  const wheeledDown = await crowdedStrip()
  assert.ok((wheeledDown?.scrollLeft ?? 0) > 0, `a vertical wheel did not scroll the strip: ${JSON.stringify(wheeledDown)}`)
  assert.equal(await page.evaluate(() => window.scrollY), pageScrollBefore, 'a wheel over the strip scrolled the page')
  assert.equal(wheeledDown?.vaultHit, true, 'the fixed vault chip lost its hit target after a wheel scroll')
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(400)
  const wheeledUp = await crowdedStrip()
  assert.ok((wheeledUp?.scrollLeft ?? 0) < (wheeledDown?.scrollLeft ?? 0), 'an upward wheel did not scroll the strip back')

  // Select the last scrolling chip, then click the fixed vault chip from the
  // scrolled end; both work and the fixed chip is active again.
  await page.evaluate(() => {
    const root = [...document.querySelectorAll('[data-sidebar-right-session][data-sidebar-right-open]')]
      .find(element => element.offsetParent !== null)
    const box = root?.querySelector('[data-dockkit-strip-tabs]')
    if (box) box.scrollLeft = box.scrollWidth
  })
  await page.waitForTimeout(300)
  await scrollBox.locator('[data-dockkit-tab]').last().click()
  await page.waitForTimeout(500)
  const afterLastChip = await crowdedStrip()
  assert.notEqual(afterLastChip?.active, '知识库', 'the last scrolling chip did not activate')
  assert.equal(afterLastChip?.activeInFixed, false)
  assert.equal(afterLastChip?.vaultHit, true, 'the fixed vault chip is covered after selecting the last chip')
  await fixedChip.click()
  await page.waitForTimeout(500)
  const afterFixedClick = await crowdedStrip()
  assert.equal(afterFixedClick?.active, '知识库', 'clicking the fixed vault chip did not activate it')
  assert.equal(afterFixedClick?.activeInFixed, true)
  assert.equal(afterFixedClick?.vaultVisible, true)

  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  await shot('sidebar-leading')
  console.log(JSON.stringify({
    ok: true,
    initial,
    withFiles,
    afterDrags,
    reopened,
    crowded,
    wheeledDown,
    afterFixedClick,
    screenshot: join(outDir, 'sidebar-leading.png'),
  }, null, 2))
} catch (error) {
  await shot('failure-sidebar-leading').catch(() => undefined)
  console.error('e2e-sidebar-leading: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
