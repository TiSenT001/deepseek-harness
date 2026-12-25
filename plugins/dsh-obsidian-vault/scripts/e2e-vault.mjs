/**
 * Browser E2E smoke for the Obsidian-style vault, driven by the real DSH host.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-vault.mjs
 *
 * The suite writes screenshots to `.artifacts/e2e/` and exits non-zero on the
 * first regression. Without a URL it prints a skip and exits 0 so the npm
 * script stays harmless in environments that have no running host.
 * @module dsh-obsidian-vault/scripts/e2e-vault
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-vault: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' })
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error)))
const chunkRequests = []
const toolsRequests = []
const configWrites = []
page.on('request', (request) => {
  if (request.url().includes('/client.pur.js')) chunkRequests.push(request.url())
  if (request.url().includes('/client.tools.js')) toolsRequests.push(request.url())
})
// The panel's reset and slider edits persist to the real vault graph.json.
// E2E must exercise the controls without rewriting the user's vault.
await page.route('**/obsidian/api/config/write*', async (route) => {
  if (route.request().method() === 'POST') {
    configWrites.push(route.request().postData() ?? '')
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ file: 'graph', value: {} }) })
    return
  }
  await route.continue()
})
await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'POST') {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    return
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
})

const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

/** Open the vault workspace from the DSH sidebar. */
async function openVault() {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.waitForTimeout(1500)
  // The fixture may have been installed after the host indexed the vault.
  const refresh = page.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await page.waitForTimeout(900)
  }
}

/** Open the full graph through the command palette. */
async function openGraph() {
  await page.keyboard.press('Control+p')
  await page.waitForTimeout(400)
  await page.locator('.ov-quick-input').fill('>关系图')
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas')
    return canvas?.dataset.positions === '400'
  }, undefined, { timeout: 20_000 })
  await page.waitForTimeout(1200)
}

/** Wait until the camera fit stops moving. */
async function waitForStableZoom() {
  let previous = Number.NaN
  for (let index = 0; index < 20; index += 1) {
    const zoom = await page.evaluate(() => Number(document.querySelector('canvas')?.dataset.zoom))
    if (Math.abs(zoom - previous) < 0.0005) return zoom
    previous = zoom
    await page.waitForTimeout(250)
  }
  return previous
}

/** Data attributes the canvas exposes for tests. */
async function canvasState() {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    if (canvas === null) return null
    return {
      zoom: Number(canvas.dataset.zoom),
      pan: canvas.dataset.pan ?? '',
      frames: Number(canvas.dataset.frames),
      positions: Number(canvas.dataset.positions),
      drawnNodes: Number(canvas.dataset.drawnNodes),
      drawnEdges: Number(canvas.dataset.drawnEdges),
    }
  })
}

/** Read the persisted graph settings. */
async function graphSettings() {
  return page.evaluate(() => {
    const raw = localStorage.getItem('dsh.obsidian.graph.settings')
    return raw === null ? null : JSON.parse(raw)
  })
}

try {
  await openVault()
  await openGraph()
  const initial = await canvasState()
  assert.ok(initial !== null, 'graph canvas is missing')
  assert.equal(initial.positions, 400)
  assert.ok(initial.drawnNodes > 0, 'no nodes drawn')
  assert.ok(initial.zoom < 1, 'graph should auto-fit below 100%')
  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
  await shot('01-graph')

  const framesBefore = initial.frames
  await page.waitForTimeout(1000)
  const moving = await canvasState()
  assert.ok(moving !== null && moving.frames > framesBefore, 'canvas frame counter did not advance')

  await waitForStableZoom()
  const anchored = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    if (canvas === null) return null
    const rect = canvas.getBoundingClientRect()
    const zoom = Number(canvas.dataset.zoom)
    const [panX, panY] = (canvas.dataset.pan ?? '0,0').split(',').map(Number)
    const px = rect.width * 0.7
    const py = rect.height * 0.35
    const sx = px - rect.width / 2
    const sy = py - rect.height / 2
    return {
      worldX: (sx - panX) / zoom,
      worldY: (sy - panY) / zoom,
      clientX: rect.left + px,
      clientY: rect.top + py,
      before: zoom,
    }
  })
  assert.ok(anchored !== null)
  await page.mouse.move(anchored.clientX, anchored.clientY)
  await page.mouse.wheel(0, -500)
  await page.waitForTimeout(400)
  const zoomed = await page.evaluate((point) => {
    const canvas = document.querySelector('canvas')
    if (canvas === null) return null
    const rect = canvas.getBoundingClientRect()
    const zoom = Number(canvas.dataset.zoom)
    const [panX, panY] = (canvas.dataset.pan ?? '0,0').split(',').map(Number)
    const sx = rect.width * 0.7 - rect.width / 2
    const sy = rect.height * 0.35 - rect.height / 2
    return {
      zoom,
      worldX: (sx - panX) / zoom,
      worldY: (sy - panY) / zoom,
      before: point,
    }
  }, anchored)
  assert.ok(zoomed !== null)
  assert.ok(zoomed.zoom > anchored.before, `wheel did not zoom in (${anchored.before} -> ${zoomed.zoom})`)
  const drift = Math.hypot(zoomed.worldX - anchored.worldX, zoomed.worldY - anchored.worldY)
  const scale = Math.max(1, Math.abs(anchored.worldX), Math.abs(anchored.worldY))
  assert.ok(drift / scale < 0.05, `zoom anchor drifted ${(drift / scale * 100).toFixed(1)}%`)
  await shot('02-graph-zoom')

  await page.locator('button[aria-label="图谱设置"]').click({ force: true })
  await page.waitForTimeout(300)
  const inputs = page.locator('.ov-graph-number-row input')
  assert.equal(await inputs.count(), 8, 'graph settings should expose 8 number inputs')
  for (let index = 0; index < 8; index += 1) {
    assert.equal(await inputs.nth(index).getAttribute('max'), null, `input ${index} still has a max`)
  }
  const opacity = page.getByRole('spinbutton', { name: '线不透明度' })
  await opacity.fill('0.6')
  await page.waitForTimeout(150)
  assert.equal(await opacity.inputValue(), '0.6')
  const liveSettings = await graphSettings()
  assert.equal(liveSettings?.display?.linkOpacity, 0.6, 'opacity edit did not reach persisted settings')
  await page.locator('button[aria-label="恢复默认"]').click({ force: true })
  await page.waitForTimeout(700)
  assert.ok(configWrites.length > 0, 'reset did not attempt a graph.json write')
  assert.equal(await opacity.inputValue(), '0.2', 'reset did not restore opacity default')
  await page.locator('button[aria-label="收起面板"]').click({ force: true })
  await page.waitForTimeout(200)
  assert.equal(await page.locator('.ov-graph-panel-body').count(), 0, 'panel did not collapse')
  await shot('03-settings')

  await page.locator('button[aria-label="设置"]').first().click({ force: true })
  await page.waitForTimeout(2500)
  assert.equal(toolsRequests.length, 1, `expected one tools chunk request, got ${toolsRequests.length}`)
  assert.ok(toolsRequests[0]?.includes('client.tools.js'), 'tools chunk URL is wrong')
  const toolsExports = await page.evaluate(async () => {
    const module = await globalThis.__OV_REQUIRE__?.async?.('./client.tools.js')
    return Object.keys(module ?? {})
  })
  assert.deepEqual(toolsExports.sort(), ['PluginPanel', 'PrintDialog'])
  await page.locator('[data-plugin="pur-studio"] button').first().click({ force: true })
  await page.waitForTimeout(500)
  const settingsText = await page.locator('[role="dialog"][aria-label="设置"]').innerText()
  assert.match(settingsText, /在侧边栏显示/)
  assert.match(settingsText, /显示对齐辅助线/)
  assert.match(settingsText, /自动保存间隔/)
  await page.locator('[role="dialog"][aria-label="设置"] button[aria-label="关闭"]').first().click({ force: true })
  await page.waitForTimeout(300)
  await shot('05-settings-dialog')

  // Use the fixture canvas: user canvases may have content covering every
  // corner, while the fixture keeps its top-left corner blank for the import
  // menu check.
  const fixture = page.locator('.ov-explorer [title="Pur画布/zz-e2e-探针.PurStudio"]').first()
  let existingCanvas = fixture
  if (await existingCanvas.count() === 0) {
    const purFolder = page.locator('.ov-explorer [title="Pur画布"]').first()
    if (await purFolder.count() > 0) {
      await purFolder.click({ force: true })
      await page.waitForTimeout(500)
      existingCanvas = fixture
    }
  }
  const purAvailable = await existingCanvas.count() > 0
  if (purAvailable) {
    await existingCanvas.click()
    await page.locator('button[aria-label="文件"]').first().click({ force: true })
    await page.locator('.ov-main-column canvas[role="application"]').first().waitFor({ state: 'visible', timeout: 10000 })
  }
  await page.waitForTimeout(3000)
  assert.equal(chunkRequests.length, purAvailable ? 1 : 0, `expected one Pūr chunk request, got ${chunkRequests.length}`)
  if (purAvailable) {
    assert.ok(chunkRequests[0]?.includes('client.pur.js'), 'chunk URL is wrong')
    assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
    assert.ok((await page.locator('canvas').count()) > 0, 'Pur canvas is missing')
    assert.match(await page.locator('body').innerText(), /已选中 0 个元素|Pur Studio/i)
    // Right-click a blank corner: canvas content may cover the centre and open
    // the element menu instead of the blank-canvas menu with the import entry.
    await page.locator('canvas').first().click({ button: 'right', position: { x: 24, y: 24 }, force: true })
    await page.waitForTimeout(300)
    await page.getByText('导入', { exact: true }).first().hover()
    await page.waitForTimeout(250)
    assert.equal(await page.getByText('粘贴剪贴板图片', { exact: true }).count(), 1, 'clipboard paste entry is missing')
    await page.keyboard.press('Escape')
    await shot('04-pur')
  } else {
    console.warn('e2e-vault: no existing .PurStudio in the file tree; skipped Pur menu checks (refusing to create a vault file)')
  }

  console.log(JSON.stringify({
    ok: true,
    graph: { nodes: initial.positions, edges: initial.drawnEdges, zoom: initial.zoom, fpsFrames: moving.frames - framesBefore },
    zoom: { from: anchored.before, to: zoomed.zoom, driftRatio: drift / scale },
    chunkRequests,
    toolsRequests,
    configWrites: configWrites.length,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('failure')
  console.error('e2e-vault: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
