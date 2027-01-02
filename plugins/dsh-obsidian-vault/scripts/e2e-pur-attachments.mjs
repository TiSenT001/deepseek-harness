/**
 * Browser/API E2E for canvas pictures stored in the vault's
 * `附件/<canvas-name>/` folders.
 * Run it against an isolated test host and vault: it stores a picture through
 * `pur/store-image`, migrates a seeded inline/legacy canvas through
 * `pur/externalize`, checks old note references, `pur/import`, and removes
 * everything it created in `finally`. Never point it at the real vault.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3348/?token=...' node scripts/e2e-pur-attachments.mjs
 *   DSH_E2E_LEGACY_ASSETS_DIR='<test plugin copy>/.data/images' ... # optional legacy asset case
 *
 * Without a URL it prints a skip and exits 0, matching the other E2E scripts.
 * @module dsh-obsidian-vault/scripts/e2e-pur-attachments
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-pur-attachments: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

/** 100x60 solid PNG used for every stored picture. */
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAGQAAAA8CAIAAAAfXYiZAAAAe0lEQVR4nO3QUQkAIBTAQOO8/nkMYwX9GsLBAoxbe0aXrfzgo2DBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwXroAOVDeNaqDXkfAAAAAElFTkSuQmCC'
const PNG_BYTES = Buffer.from(PNG_BASE64, 'base64')
const PNG_HASH8 = createHash('sha256').update(PNG_BYTES).digest('hex').slice(0, 8)
const DATA_URL = `data:image/png;base64,${PNG_BASE64}`
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
const base = `zz-e2e-pur-attach-${stamp}`
const canvasPath = `Pur画布/${base}.PurStudio`
const canvasFolder = `附件/${base}`
const notePath = `${base}.md`
const exportedPath = `收件箱/${base}.pur`
const storedName = `${base}.png`
const storedRef = `${canvasFolder}/${PNG_HASH8}-${storedName}`
const sourceName = 'source-name.png'
const migratedRef = `${canvasFolder}/${PNG_HASH8}-${sourceName}`
const thumbRef = `${canvasFolder}/${PNG_HASH8}-source-name-thumb.png`

const legacyAssetsDir = process.env.DSH_E2E_LEGACY_ASSETS_DIR ?? ''
let legacyId = ''
let legacyRef = ''
if (legacyAssetsDir !== '') {
  legacyId = `${createHash('sha256').update(PNG_BYTES).digest('hex').slice(0, 16)}.png`
  legacyRef = `${canvasFolder}/${PNG_HASH8}-${legacyId}`
  await mkdir(legacyAssetsDir, { recursive: true })
  await writeFile(join(legacyAssetsDir, legacyId), PNG_BYTES)
}

const createdPaths = new Set([canvasPath, `${canvasPath}.bak`, notePath, exportedPath, storedRef, migratedRef, thumbRef])
if (legacyRef !== '') createdPaths.add(legacyRef)

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(String(error)))
const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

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

/** Fetch one binary API route and return its bytes as base64. */
async function apiBase64(route) {
  return page.evaluate(async (route) => {
    const response = await fetch(`/obsidian/api/${route}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
    }
    return { status: response.status, type: response.headers.get('content-type') ?? '', base64: btoa(binary) }
  }, route)
}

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

/** Read one vault text file through the bridge. */
async function readText(path) {
  const result = await api(`bridge/read-text?path=${encodeURIComponent(path)}`)
  assert.equal(result.status, 200, `file was not readable: ${path}: ${JSON.stringify(result.body)}`)
  return result.body.content
}

/** Verify one vault file exists and contains the expected bytes. */
async function assertVaultBytes(path, expected = PNG_BYTES) {
  const info = await api(`bridge/info?path=${encodeURIComponent(path)}`)
  assert.equal(info.status, 200, `attachment missing from the vault: ${path}: ${JSON.stringify(info.body)}`)
  const file = await api(`bridge/read-binary?path=${encodeURIComponent(path)}`)
  assert.equal(file.status, 200, `attachment unreadable: ${path}`)
  assert.deepEqual(Buffer.from(file.body.data, 'base64'), expected, `bytes changed: ${path}`)
  const asset = await apiBase64(`asset?path=${encodeURIComponent(path)}`)
  assert.equal(asset.status, 200, `vault asset route rejected ${path}`)
  assert.equal(asset.base64, expected.toString('base64'), `vault asset route returned other bytes: ${path}`)
}

/** Collect image elements in document order, groups included. */
function imageElements(elements) {
  const out = []
  const visit = (nodes) => {
    for (const node of nodes ?? []) {
      if (node.type === 'image') out.push(node)
      else if (node.type === 'group') visit(node.children)
    }
  }
  visit(elements)
  return out
}

try {
  await openVault()

  // 1. New pictures land directly in the vault's 附件/<canvas-name>/ folder.
  const beforeLegacyFiles = legacyAssetsDir === '' ? undefined : await readdir(legacyAssetsDir)
  const stored = await postJson('pur/store-image', { name: storedName, dataUrl: DATA_URL, canvas: canvasPath })
  assert.equal(stored.status, 200, `store-image failed: ${JSON.stringify(stored.body)}`)
  assert.equal(stored.body.ref, storedRef, `unexpected store-image ref: ${JSON.stringify(stored.body)}`)
  assert.equal(stored.body.id, storedRef)
  assert.match(stored.body.ref, /^附件\/.+\/[0-9a-f]{8}-/, 'new picture did not land under 附件/<canvas>/')
  await assertVaultBytes(storedRef)
  const storedAgain = await postJson('pur/store-image', { name: storedName, dataUrl: DATA_URL, canvas: canvasPath })
  assert.equal(storedAgain.status, 200)
  assert.equal(storedAgain.body.ref, storedRef, 'the same picture should reuse one attachment')
  if (beforeLegacyFiles !== undefined) {
    assert.deepEqual(await readdir(legacyAssetsDir), beforeLegacyFiles, 'new storage must not write into plugin .data/images')
  }

  // 2. Seed an old canvas with inline base64 (and optionally a legacy asset).
  const elements = [
    { id: 'inline', type: 'image', x: 0, y: 0, w: 200, h: 120, original: sourceName, dataURL: DATA_URL, thumb: DATA_URL },
    {
      id: 'group', type: 'group', x: 240, y: 0, w: 220, h: 160, content: '组',
      children: [{ id: 'nested', type: 'image', x: 10, y: 10, w: 180, h: 100, original: sourceName, dataURL: DATA_URL }],
    },
  ]
  if (legacyId !== '') {
    elements.push({ id: 'legacy', type: 'image', x: 0, y: 180, w: 200, h: 120, original: `pur-asset:${legacyId}` })
  }
  const oldDocument = JSON.stringify({ elements, viewState: { offsetX: 0, offsetY: 0, scale: 1 } }, null, 2)
  assert.equal((await postJson('bridge/write-text', { path: canvasPath, content: oldDocument })).status, 200, 'could not seed the canvas')
  assert.equal((await postJson('bridge/write-text', {
    path: notePath,
    content: `![source](https://pur.studio/${encodeURIComponent(base)}/${encodeURIComponent(sourceName)})\n`,
  })).status, 200, 'could not seed the note')
  await refreshIndex()
  await waitForIndexed(notePath)
  await waitForIndexed(canvasPath)

  // 3. Migrate inline base64 and legacy pur-asset references into 附件/<canvas>/.
  const migrated = await postJson('pur/externalize', { path: canvasPath })
  assert.equal(migrated.status, 200, `externalize failed: ${JSON.stringify(migrated.body)}`)
  assert.equal(migrated.body.replaced, legacyId === '' ? 2 : 3, `unexpected replaced: ${JSON.stringify(migrated.body)}`)
  assert.equal(migrated.body.inline, 3, `unexpected inline count: ${JSON.stringify(migrated.body)}`)
  assert.equal(migrated.body.assets, legacyId === '' ? 0 : 1, `unexpected asset count: ${JSON.stringify(migrated.body)}`)
  assert.equal(migrated.body.unresolved, 0, `unexpected unresolved refs: ${JSON.stringify(migrated.body)}`)
  assert.equal(migrated.body.backup, `${canvasPath}.bak`)
  assert.ok(migrated.body.after < migrated.body.before, 'migrated document did not shrink')
  assert.equal((await api(`bridge/info?path=${encodeURIComponent(`${canvasPath}.bak`)}`)).status, 200, 'backup missing')
  assert.equal(await readText(`${canvasPath}.bak`), oldDocument, 'backup does not hold the original document')
  const afterText = await readText(canvasPath)
  const after = JSON.parse(afterText)
  const images = imageElements(after.elements)
  assert.equal(images.length, legacyId === '' ? 2 : 3)
  assert.equal(images[0].original, migratedRef)
  assert.equal(images[0].thumb, thumbRef)
  assert.equal(images[1].original, migratedRef)
  assert.equal(images[0].dataURL, undefined)
  for (const image of images) {
    assert.ok(String(image.original).startsWith(`${canvasFolder}/`), `reference not in the canvas folder: ${image.original}`)
    assert.ok(!String(image.original).startsWith('pur-asset:'), 'legacy reference survived migration')
    if (image.thumb !== undefined) assert.ok(String(image.thumb).startsWith(`${canvasFolder}/`), `thumb not in the canvas folder: ${image.thumb}`)
  }
  await assertVaultBytes(migratedRef)
  await assertVaultBytes(thumbRef)
  if (legacyRef !== '') {
    assert.equal(images[2].original, legacyRef)
    await assertVaultBytes(legacyRef)
  }

  // 4. Note links written before migration still resolve to the migrated file.
  const oldRefImage = await apiBase64(`pur/image?canvas=${encodeURIComponent(base)}&file=${encodeURIComponent(sourceName)}`)
  assert.equal(oldRefImage.status, 200, 'old note reference no longer resolves')
  assert.equal(oldRefImage.type, 'image/png')
  assert.equal(oldRefImage.base64, PNG_BASE64, 'old note reference returned other bytes')
  const newRefImage = await apiBase64(`pur/image?canvas=${encodeURIComponent(base)}&file=${encodeURIComponent(`${PNG_HASH8}-${sourceName}`)}`)
  assert.equal(newRefImage.status, 200, 'hash-prefixed reference did not resolve')
  assert.equal(newRefImage.base64, PNG_BASE64)
  const embedders = await api(`pur/embedders?canvas=${encodeURIComponent(base)}&file=${encodeURIComponent(`${PNG_HASH8}-${sourceName}`)}`)
  assert.equal(embedders.status, 200)
  assert.ok(embedders.body.notes.includes(notePath), `embedding note lookup missed ${notePath}: ${JSON.stringify(embedders.body)}`)

  // 5. Migration is idempotent; running it again writes nothing.
  const beforeAgain = await readText(canvasPath)
  const again = await postJson('pur/externalize', { path: canvasPath })
  assert.equal(again.status, 200, `second externalize failed: ${JSON.stringify(again.body)}`)
  assert.equal(again.body.replaced, 0)
  assert.equal(again.body.backup, '')
  assert.equal(await readText(canvasPath), beforeAgain, 'second pass changed the document')

  // 6. PureRef export still embeds the vault pictures; importing them lands in 附件/.
  const exported = await postJson('pur/export-puref', {
    path: canvasPath,
    name: base,
    document: { elements: after.elements, viewState: after.viewState },
  })
  assert.equal(exported.status, 200, `export-puref failed: ${JSON.stringify(exported.body)}`)
  assert.equal(exported.body.path, exportedPath)
  const exportedFile = await api(`bridge/read-binary?path=${encodeURIComponent(exportedPath)}`)
  assert.equal(exportedFile.status, 200, 'exported .pur was not written')
  const exportedBytes = Buffer.from(exportedFile.body.data, 'base64')
  const imported = await postJson('pur/import', { name: `${base}.pur`, data: exportedBytes.toString('base64') })
  assert.equal(imported.status, 200, `pur/import failed: ${JSON.stringify(imported.body)}`)
  const importedImages = imageElements(imported.body.elements)
  assert.ok(importedImages.length > 0, 'imported .pur has no pictures')
  for (const image of importedImages) {
    assert.ok(String(image.ref).startsWith('附件/'), `imported picture not stored in 附件/: ${image.ref}`)
    createdPaths.add(image.ref)
    const info = await api(`bridge/info?path=${encodeURIComponent(image.ref)}`)
    assert.equal(info.status, 200, `imported picture missing: ${image.ref}`)
  }

  // 7. Open the migrated canvas in the real UI and capture it once images load.
  await refreshIndex()
  await waitForIndexed(canvasPath)
  await refreshIndex()
  const explorer = page.locator('.ov-explorer:visible').first()
  const canvasRow = explorer.locator(`[title="${canvasPath}"]`).first()
  if (await canvasRow.count() === 0) {
    const folder = explorer.locator('[title="Pur画布"]').first()
    if (await folder.count() > 0) await folder.click({ force: true })
    await page.waitForTimeout(600)
  }
  if (await canvasRow.count() > 0) {
    await canvasRow.click({ force: true })
    const canvas = page.locator('.ov-main-column canvas[role="application"]').first()
    await canvas.waitFor({ state: 'visible', timeout: 15_000 })
    await page.waitForTimeout(1600)
    await shot('pur-attachments-canvas')
  }

  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join('\n')}`)
  console.log(JSON.stringify({
    ok: true,
    canvasPath,
    storedRef,
    migratedRef,
    thumbRef,
    ...(legacyRef === '' ? {} : { legacyRef }),
    importedImages: importedImages.length,
    exportedPath,
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('pur-attachments-failure').catch(() => undefined)
  console.error('e2e-pur-attachments: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  for (const path of createdPaths) {
    await api('delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path }),
    }).catch(() => undefined)
  }
  // Remove the canvas attachment folder (with any leftover files) through the
  // vault delete route, which moves it to `.trash` on the isolated host.
  await api('delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: canvasFolder }),
  }).catch(() => undefined)
  if (legacyAssetsDir !== '' && legacyId !== '') {
    await unlink(join(legacyAssetsDir, legacyId)).catch(() => undefined)
  }
  await browser.close()
}
