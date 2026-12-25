/**
 * Browser E2E for opening a canvas from a note's `pur.studio` image. The link
 * names the canvas by base name, while the canvas file lives in a subfolder;
 * clicking the image must open the nested document instead of an empty canvas
 * at `Pur画布/<canvas>.PurStudio`.
 *
 * Requires `Pur画布/zz-e2e-子目录/zz-e2e-嵌套.PurStudio` (from
 * `scripts/fixtures/pur-e2e-nested-canvas.json`) and
 * `Pur画布/zz-e2e-图片链接.md` (from `scripts/fixtures/pur-e2e-note-link.md`).
 * A second page restores a workspace saved with the canonical missing path,
 * covering workspaces recorded before links resolved by canvas name. Skips
 * cleanly when either fixture is absent. View memory is mocked so the suite
 * never writes the user's workspace record.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-pur-note-link.mjs
 *
 * Writes a screenshot to `.artifacts/e2e/pur-note-link.png`.
 * @module dsh-obsidian-vault/scripts/e2e-pur-note-link
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-pur-note-link: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const NOTE = 'Pur画布/zz-e2e-图片链接.md'
const CANVAS = 'Pur画布/zz-e2e-子目录/zz-e2e-嵌套.PurStudio'
const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error.stack ?? error)))
const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

/** Keep host view memory out of the run; one page also seeds local memory. */
async function mockViewMemory(target) {
  await target.route('**/obsidian/api/view-memory*', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })
}
await mockViewMemory(page)

/** Open the knowledge-base main panel from a real Conversation. */
async function openVault(target) {
  await target.goto(url, { waitUntil: 'domcontentloaded' })
  await target.waitForTimeout(2500)
  if (await target.locator('[role="treeitem"][data-row-key^="session:"]').count() === 0) {
    const expand = target.locator('[data-sidebar-toggle][aria-label="打开侧边栏"]:visible').first()
    if (await expand.count() > 0) {
      await expand.click({ force: true })
      await target.waitForFunction(
        () => document.querySelectorAll('[role="treeitem"][data-row-key^="session:"]').length > 0,
        null,
        { timeout: 5000 },
      ).catch(() => undefined)
    }
  }
  const rows = target.locator('[role="treeitem"][data-row-key^="session:"]')
  if (await rows.count() > 0) {
    await rows.first().click({ force: true })
    await target.waitForTimeout(900)
  }
  await target.locator('button[aria-label="知识库"]').first().click({ force: true })
  await target.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
  await target.waitForTimeout(900)
  const refresh = target.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await target.waitForTimeout(1000)
  }
}

/** Whether the active vault tree contains both fixtures. */
async function fixturesPresent(target) {
  const paths = await target.evaluate(async () => {
    const response = await fetch('/obsidian/api/tree')
    if (!response.ok) return []
    const body = await response.json()
    const out = []
    const walk = (nodes) => {
      for (const node of nodes ?? []) {
        if (node.kind === 'file') out.push(node.path)
        else walk(node.children)
      }
    }
    walk(body.nodes)
    return out
  })
  return paths.includes(NOTE) && paths.includes(CANVAS)
}

/** Wait for the nested fixture canvas and its loaded elements in the main pane. */
async function expectNestedCanvas(target) {
  await target.locator('.ov-main-column canvas[role="application"]').first().waitFor({ state: 'visible', timeout: 15000 })
  await target.waitForFunction(
    (path) => document.querySelector('.ov-main-column [role="tab"][aria-selected="true"]')?.getAttribute('title') === path,
    CANVAS,
    { timeout: 15000 },
  )
  const activeTitle = await target.locator('.ov-main-column [role="tab"][aria-selected="true"]').first().getAttribute('title')
  assert.equal(activeTitle, CANVAS, 'the opened canvas is not the nested document')
  const overview = target.locator('[data-ov-pur-overview]').first()
  if (!(await overview.isVisible().catch(() => false))) {
    const railToggle = target.locator('.ov-ribbon button[aria-label="切换右侧边栏"]:visible').first()
    assert.ok(await railToggle.count() > 0, 'rail toggle is missing; open the right rail first')
    await railToggle.click({ force: true })
    await target.waitForTimeout(800)
  }
  await overview.waitFor({ state: 'visible', timeout: 10000 })
  const stats = await overview.innerText()
  assert.match(stats, /元素\s*2\b/, `nested fixture elements were not loaded: ${stats}`)
  assert.match(stats, /图片\s*1\b/, `nested fixture image was not loaded: ${stats}`)
  return { activeTitle, stats }
}

try {
  await openVault(page)
  if (!(await fixturesPresent(page))) {
    console.log('e2e-pur-note-link: skipped (fixture note or nested canvas is not in the active vault)')
    await browser.close()
    process.exit(0)
  }
  const noteRow = page.locator(`.ov-explorer [title="${NOTE}"]`).first()
  if (await noteRow.count() === 0) {
    const purFolder = page.locator('.ov-explorer [title="Pur画布"]').first()
    if (await purFolder.count() > 0) {
      await purFolder.click({ force: true })
      await page.waitForTimeout(600)
    }
  }
  assert.ok(await page.locator(`.ov-explorer [title="${NOTE}"]`).count() > 0, 'fixture note is missing from the explorer')
  await page.locator(`.ov-explorer [title="${NOTE}"]`).first().click({ force: true })
  await page.locator('.ov-document').waitFor({ state: 'visible', timeout: 10000 })

  const noteImage = page.locator('.ov-document img[alt="E2E 嵌套画布图片"]').first()
  await noteImage.waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForFunction(() => {
    const image = document.querySelector('.ov-document img[alt="E2E 嵌套画布图片"]')
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
  }, null, { timeout: 10000 })
  await page.locator('.ov-document img[alt="E2E 嵌套画布图片"]').first().locator('xpath=..').click({ force: true })

  const opened = await expectNestedCanvas(page)
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  await shot('pur-note-link')

  // A workspace saved before the fix carries the canonical path for the nested
  // canvas; restoring it must rewrite the tab to the document that exists.
  const root = await page.evaluate(async () => (await (await fetch('/obsidian/api/status')).json()).root)
  const restoreContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
  const restorePage = await restoreContext.newPage()
  const restoreErrors = []
  restorePage.on('pageerror', (error) => restoreErrors.push(String(error.stack ?? error)))
  await mockViewMemory(restorePage)
  const stale = 'Pur画布/zz-e2e-嵌套.PurStudio'
  await restoreContext.addInitScript((value) => {
    window.localStorage.setItem('ov.view.last.v1', value)
  }, JSON.stringify({
    root,
    path: stale,
    view: 'note',
    rail: 'outline',
    workspace: {
      panes: [{ tabs: [{ path: stale, preview: false }], active: 0, size: 1 }],
      activePane: 0,
      direction: 'row',
    },
    recent: [stale],
  }))
  await openVault(restorePage)
  const restored = await expectNestedCanvas(restorePage)
  assert.equal(restoreErrors.length, 0, `restore page errors: ${restoreErrors.join(' | ')}`)
  await restorePage.screenshot({ path: join(outDir, 'pur-note-link-restored.png') })
  await restoreContext.close()

  console.log(JSON.stringify({
    ok: true,
    activeTitle: opened.activeTitle,
    stats: opened.stats,
    restoredTab: restored.activeTitle,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('failure-pur-note-link').catch(() => undefined)
  console.error('e2e-pur-note-link: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
