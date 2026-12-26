/**
 * Browser E2E for the Live Preview document editor and the reading/document/
 * source mode switch, driven by the real DSH host.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3347/?token=...' node scripts/e2e-document-editor.mjs
 *
 * The script creates one uniquely named temporary note through the plugin's own
 * routes, exercises document mode (preview, selection menu, toolbar, save,
 * find/replace, reading/document/source round-trips, palette command, Ctrl+E),
 * and deletes the note in `finally`, verifying the file is gone. It never edits
 * an existing note. Screenshots go to `.artifacts/e2e/`.
 * @module dsh-obsidian-vault/scripts/e2e-document-editor
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-document-editor: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}
const allowUnwired = process.env.DSH_E2E_ALLOW_UNWIRED === '1'

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
const notePath = `zz-e2e-document-editor-${stamp}.md`
const noteTitle = notePath
// 320x80 SVG data URL so the preview screenshot shows a real inline image.
const inlineImage = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMjAiIGhlaWdodD0iODAiPjxyZWN0IHdpZHRoPSIzMjAiIGhlaWdodD0iODAiIGZpbGw9IiM0ZDZiZmUiLz48dGV4dCB4PSIxNjAiIHk9IjQ4IiBmaWxsPSJ3aGl0ZSIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+ZGVtbyBpbWFnZTwvdGV4dD48L3N2Zz4='
const seeded = [
  '---',
  'title: Editor E2E',
  'tags:',
  '  - e2e',
  '---',
  '',
  '## Heading',
  '',
  'plain **bold** and `code` text with [[MissingTarget]] and #e2e-tag.',
  '',
  '- [ ] task item',
  '',
  '| Col A | Col B |',
  '| :--- | ---: |',
  '| 1 | 2 |',
  '',
  '```js',
  'const e2e = 1',
  '```',
  '',
  '%% inline comment %%',
  '',
  '---',
  '',
  'Ending paragraph.',
  '',
  `![demo image](${inlineImage})`,
  '',
  '![pixel](test-pixel.png)',
  '',
  '![[test-pixel.png]]',
].join('\n')

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' })
const pageErrors = []
const editorChunkRequests = []
page.on('pageerror', (error) => pageErrors.push(String(error)))
page.on('request', (request) => {
  if (request.url().includes('/client.editor.js')) editorChunkRequests.push(request.url())
})

const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })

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

/** Read the note back through the file route. */
async function readBack(path) {
  const result = await api(`file?path=${encodeURIComponent(path)}`)
  assert.equal(result.status, 200, `readback failed: ${JSON.stringify(result)}`)
  return result.body.text ?? ''
}

/** Dismiss the onboarding dialog a fresh test profile shows before the workspace. */
async function dismissDialogs() {
  for (let index = 0; index < 6; index += 1) {
    const proceed = page.getByRole('button', { name: /^(继续|Continue|开始使用|Get started)$/ }).first()
    if (await proceed.count() > 0) {
      await proceed.click({ force: true })
      await page.waitForTimeout(450)
      continue
    }
    const dialog = page.locator('[role="dialog"]:visible').first()
    if (await dialog.count() === 0) return
    const close = dialog.locator('button[aria-label="关闭"], button[aria-label="Close"], .ov-dialog-close').first()
    if (await close.count() === 0) return
    await close.click({ force: true })
    await page.waitForTimeout(450)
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
  await page.waitForTimeout(1200)
  await refreshIndex()
}

/** Refresh the tree/index through the explorer toolbar when it is present. */
async function refreshIndex() {
  const refresh = page.locator('button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await page.waitForTimeout(800)
  }
}

/**
 * Click the entry that switches the active Markdown note into document mode.
 * The reading header's 编辑 button is the primary entry; the source editor's
 * 文档 button covers source → document.
 */
async function enterDocumentMode() {
  const candidates = [
    '.ov-note button[aria-label="编辑"]:visible',
    '.ov-editor-view button[aria-label="文档"]:visible',
    'button[aria-label="编辑"]:visible',
    'button[aria-label="文档"]:visible',
    'button[data-ov-mode="document"]:visible',
  ]
  for (const selector of candidates) {
    const locator = page.locator(selector).first()
    if (await locator.count() > 0) {
      await locator.click({ force: true })
      await page.waitForSelector('.ov-lp-editor .cm-editor', { timeout: 20_000 })
      await page.waitForTimeout(400)
      return true
    }
  }
  return false
}

/** Wait for the reading view to own the main area again. */
async function waitReading() {
  await page.waitForSelector('.ov-note .ov-document', { timeout: 15_000 })
  await page.waitForTimeout(400)
}

/** Move the cursor to a paragraph line so frontmatter and widgets render. */
async function focusParagraph() {
  await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click()
  await page.waitForTimeout(250)
}

const createdPaths = []

try {
  await openVault()

  const createResult = await api('create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: notePath }),
  })
  assert.equal(createResult.status, 200, `could not create temp note: ${JSON.stringify(createResult)}`)
  createdPaths.push(notePath)
  const saveSeed = await api('note', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: notePath, content: seeded }),
  })
  assert.equal(saveSeed.status, 200, `could not seed temp note: ${JSON.stringify(saveSeed)}`)

  await refreshIndex()
  await page.locator(`.ov-explorer [title="${noteTitle}"]`).first().click({ force: true })
  await waitReading()

  // Reading header exposes both edit entries; 源码 keeps its legacy source semantics.
  assert.equal(await page.locator('.ov-note button[aria-label="编辑"]').count(), 1, 'reading header missing the 编辑 (document) entry')
  assert.equal(await page.locator('.ov-note button[title="源码"]').count(), 1, 'reading header lost the 源码 (source) entry')
  assert.equal(await page.locator('.ov-note button[aria-label="编辑"]').getAttribute('title'), '编辑', 'document entry title mismatch')

  // Reading header's 源码 button still opens the legacy source editor; return to reading.
  await page.locator('.ov-note button[title="源码"]').click()
  await page.waitForSelector('.ov-editor-view .ov-editor-area', { timeout: 20_000 })
  assert.equal((await page.locator('.ov-editor-view .ov-code-lang').textContent())?.trim(), '编辑', 'source editor badge changed')
  assert.equal(await page.locator('.ov-editor-view button[aria-label="文档"]').count(), 1, 'source editor missing the 文档 entry')
  await page.locator('.ov-editor-view button[aria-label="阅读"]').click()
  await waitReading()

  if (!(await enterDocumentMode())) {
    if (allowUnwired) {
      console.log('e2e-document-editor: skipped (document mode entry is not wired yet)')
      process.exitCode = 0
    } else {
      throw new Error('document mode entry is not wired (P3b): no 编辑/文档 mode button was found')
    }
  } else {
    assert.ok(editorChunkRequests.length >= 1, 'client.editor.js chunk was not requested')
    for (const label of ['加粗', '斜体', '删除线', '行内代码', '链接', '双链', '无序列表', '有序列表', '任务列表', '引用', '代码块', '表格', '图片', '撤销', '重做']) {
      assert.equal(await page.locator(`.ov-lp-toolbar button[aria-label="${label}"]`).count(), 1, `toolbar button missing: ${label}`)
    }
    // The heading picker uses the shared kit Select, not a native OS-drawn select.
    assert.equal(await page.locator('.ov-lp-toolbar select').count(), 0, 'native heading select survived in the toolbar')
    const headingTrigger = page.locator('.ov-lp-toolbar .ov-select-trigger[aria-label="标题"]')
    assert.equal(await headingTrigger.count(), 1, 'heading trigger missing')
    await headingTrigger.click()
    const headingMenu = page.locator('.ov-lp-toolbar .ov-select-menu[aria-label="标题"]')
    await headingMenu.waitFor({ state: 'visible', timeout: 5000 })
    const headingLabels = await headingMenu.locator('.ov-select-option').allInnerTexts()
    assert.equal(headingLabels.length, 7, `heading options: ${JSON.stringify(headingLabels)}`)
    assert.ok(headingLabels.some(text => text.includes('正文')), 'heading menu missing 正文')
    assert.ok(headingLabels.some(text => text.includes('H6')), 'heading menu missing H6')
    await shot('document-00-heading-menu')
    await page.keyboard.press('Escape')
    await headingMenu.waitFor({ state: 'hidden', timeout: 5000 })
    const toolbarFit = await page.evaluate(() => {
      const toolbar = document.querySelector('.ov-lp-tool-scroll')
      return {
        toolbarClient: toolbar?.clientWidth ?? 0,
        toolbarScroll: toolbar?.scrollWidth ?? 0,
        overflowX: toolbar === null ? '' : getComputedStyle(toolbar).overflowX,
        pageScroll: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      }
    })
    assert.equal(toolbarFit.overflowX, 'auto', `toolbar format buttons should scroll horizontally: ${JSON.stringify(toolbarFit)}`)
    assert.ok(toolbarFit.pageScroll <= toolbarFit.viewportWidth, `document mode overflowed the page horizontally: ${JSON.stringify(toolbarFit)}`)

    // Preview: move out of frontmatter so the property widget collapses.
    await focusParagraph()
    assert.ok(await page.locator('.ov-lp-h2').count() > 0, 'heading decoration missing')
    assert.ok(await page.locator('.ov-lp-strong').count() > 0, 'bold mark missing')
    assert.ok(await page.locator('.ov-lp-inline-code').count() > 0, 'inline code mark missing')
    assert.ok(await page.locator('.ov-lp-frontmatter-widget').count() > 0, 'frontmatter widget missing')
    assert.ok(await page.locator('.ov-lp-table-widget').count() > 0, 'table widget missing')
    assert.ok(await page.locator('.ov-lp-code-widget').count() > 0, 'code widget missing')
    assert.ok(await page.locator('.ov-lp-hr-widget').count() > 0, 'hr widget missing')
    assert.equal(await page.locator('.ov-lp-checkbox').count(), 1, 'task checkbox missing')
    assert.ok(await page.locator('.ov-lp-link[data-ov-kind="new"]').count() > 0, 'unresolved wikilink decoration missing')
    const imageInfo = await page.evaluate(() => [...document.querySelectorAll('.ov-lp-image img')].map(img => ({ alt: img.alt, width: img.naturalWidth })))
    assert.equal(imageInfo.length, 3, `expected data, markdown, and wikilink images, got ${JSON.stringify(imageInfo)}`)
    assert.ok(imageInfo.every(image => image.width > 0), `vault images did not load: ${JSON.stringify(imageInfo)}`)
    await shot('document-01-preview')

    // Selection context menu uses the editor scene (P1 adds quote-to-conversation).
    await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+End')
    await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click({ button: 'right' })
    await page.waitForSelector('.ov-menu', { timeout: 5000 })
    const menuText = await page.locator('.ov-menu').innerText()
    assert.match(menuText, /复制选段|复制路径/, `editor selection menu looks wrong: ${menuText}`)
    assert.match(menuText, /添加到对话/, `document selection menu lost the add-to-conversation entry: ${menuText}`)
    await shot('document-02-selection-menu')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)

    // Task checkbox toggles the source.
    await page.locator('.ov-lp-checkbox').click()
    await page.waitForTimeout(300)

    // Table widget reveals editable source when clicked.
    await page.locator('.ov-lp-table-widget').click()
    await page.waitForTimeout(250)
    assert.ok(await page.locator('.ov-lp-table-line').count() >= 3, 'table source lines missing after click')
    await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click()
    await page.waitForTimeout(250)
    assert.ok(await page.locator('.ov-lp-table-widget').count() > 0, 'table widget did not return after leaving the table')

    // Toolbar inserts formatting at the caret on a fresh line.
    await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.locator('.ov-lp-toolbar button[aria-label="加粗"]').click()
    await page.keyboard.type('toolbar bold')
    await page.keyboard.press('Control+s')
    await page.waitForTimeout(500)
    let saved = await readBack(notePath)
    assert.ok(saved.includes('**toolbar bold**'), 'toolbar bold did not write Markdown')
    assert.ok(saved.includes('- [x] task item'), 'task checkbox did not toggle [ ] to [x]')
    assert.equal(await page.locator('.ov-lp-status').textContent(), '已保存', 'save status did not settle to saved')

    // Find/replace stays inside the editor and does not open page search.
    const pageSearchBefore = await page.locator('.ov-quick-layer, .ov-search').count()
    await page.keyboard.press('Control+f')
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.cm-search').count(), 1, 'editor search panel did not open')
    await page.locator('.cm-search input[name="search"]').fill('toolbar')
    await page.waitForTimeout(250)
    await page.locator('.cm-search input[name="replace"]').fill('toolbar2')
    await page.locator('.cm-search button[name="replaceAll"]').click()
    await page.waitForTimeout(900)
    saved = await readBack(notePath)
    assert.ok(saved.includes('**toolbar2 bold**'), 'replace all did not update the note')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    assert.equal(await page.locator('.cm-search').count(), 0, 'Escape did not close editor search')
    assert.equal(await page.locator('.ov-quick-layer, .ov-search').count(), pageSearchBefore, 'Ctrl+F leaked to page search')

    // Ctrl+E in document mode returns to the reading view.
    await focusParagraph()
    await page.keyboard.press('Control+e')
    await waitReading()
    assert.equal(await page.locator('.ov-lp-editor').count(), 0, 'Ctrl+E did not leave document mode')

    // Ctrl+E in the reading view opens the document view again.
    await page.locator('.ov-note .ov-document').click()
    await page.keyboard.press('Control+e')
    await page.waitForSelector('.ov-lp-editor .cm-editor', { timeout: 20_000 })
    await page.waitForTimeout(400)

    // Document -> source via the document header; source -> document via its 文档 button.
    await page.locator('.ov-lp-editor button[aria-label="源码"]').click()
    await page.waitForSelector('.ov-editor-view .ov-editor-area', { timeout: 20_000 })
    const sourceText = await page.locator('.ov-editor-area').inputValue()
    assert.ok(sourceText.includes('**toolbar2 bold**'), 'source editor text differs from saved document')
    // A dirty source draft must be flushed before the document view reloads the file.
    await page.locator('.ov-editor-area').fill(`${sourceText}\n\nSource switch note.\n`)
    await page.locator('.ov-editor-view button[aria-label="文档"]').click()
    await page.waitForSelector('.ov-lp-editor .cm-editor', { timeout: 20_000 })
    await page.waitForTimeout(400)
    assert.ok(await page.locator('.ov-lp-strong').count() > 0, 'document mode did not render saved formatting after source round-trip')
    assert.ok(await page.locator('.cm-line', { hasText: 'Source switch note.' }).count() > 0, 'dirty source draft was not flushed before document mode')
    assert.ok((await readBack(notePath)).includes('Source switch note.'), 'source switch draft did not reach disk')
    await shot('document-03-after-roundtrip')

    // Document -> reading via the document header's 阅读 button.
    await page.locator('.ov-lp-editor button[aria-label="阅读"]').click()
    await waitReading()

    // The legacy palette command (编辑) still opens the source editor.
    await page.keyboard.press('Control+p')
    await page.waitForTimeout(400)
    await page.locator('.ov-quick-input').fill('编辑')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.ov-quick-list .ov-item').count(), 1, 'palette filter 编辑 should still match one command')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.ov-editor-view .ov-editor-area', { timeout: 20_000 })
    assert.equal((await page.locator('.ov-editor-view .ov-code-lang').textContent())?.trim(), '编辑', 'palette 编辑 no longer opens the source editor')
    await page.locator('.ov-editor-view button[aria-label="阅读"]').click()
    await waitReading()

    // The command palette opens document mode (`view.document`, label 文档).
    await page.keyboard.press('Control+p')
    await page.waitForTimeout(400)
    await page.locator('.ov-quick-input').fill('文档')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.ov-quick-list .ov-item').count(), 1, 'palette filter 文档 should match the document command only')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.ov-lp-editor .cm-editor', { timeout: 20_000 })
    await page.waitForTimeout(400)
    await focusParagraph()
    assert.equal(
      (await page.locator('.cm-line', { hasText: 'toolbar2 bold' }).first().innerText()).trim(),
      'toolbar2 bold',
      'inactive bold line still showed Markdown markers after entering document mode',
    )
    assert.ok(await page.locator('.cm-line.ov-lp-cursor-line', { hasText: 'Ending paragraph.' }).count() === 1, 'clicking a line did not place the cursor on that line')
    await shot('document-04-palette-entry')

    // 409 conflict while editing a document: overwrite keeps the local draft.
    await page.locator('.cm-line', { hasText: 'Ending paragraph.' }).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' CONFLICT')
    const beforeExternal = await readBack(notePath)
    await page.waitForTimeout(60)
    const external = await api('note', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: notePath, content: `${beforeExternal}\n\nExternal line.\n` }),
    })
    assert.equal(external.status, 200, `external write failed: ${JSON.stringify(external)}`)
    await page.keyboard.press('Control+s')
    await page.waitForSelector('.ov-editor-conflict', { timeout: 5000 })
    assert.equal(await page.locator('.ov-editor-conflict').getAttribute('role'), 'alert', 'document conflict bar is not announced')
    await page.locator('.ov-editor-conflict button', { hasText: '覆盖保存' }).click()
    await page.waitForTimeout(700)
    assert.equal(await page.locator('.ov-editor-conflict').count(), 0, 'overwrite did not clear the conflict bar')
    const overwritten = await readBack(notePath)
    assert.ok(overwritten.includes('Ending paragraph. CONFLICT'), `overwrite did not keep the local draft: ${overwritten.slice(-120)}`)
    assert.ok(!overwritten.includes('External line.'), 'overwrite unexpectedly kept the external text')
    assert.equal(await page.locator('.ov-lp-status').textContent(), '已保存', 'document save status did not settle after overwrite')

    // Leave via Ctrl+E for the final reading-view screenshot and cleanup.
    await page.keyboard.press('Control+e')
    await waitReading()
    await shot('document-05-reading')

    // A truncated file never opens document mode; it falls back to the read-only
    // code preview with an explicit notice. The host rejects oversized writes, so
    // the temp note is small and its `file` route response is mocked as truncated.
    const largePath = `zz-e2e-document-truncated-${stamp}.md`
    const createLarge = await api('create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: largePath }),
    })
    assert.equal(createLarge.status, 200, `could not create the large test note: ${JSON.stringify(createLarge)}`)
    createdPaths.push(largePath)
    const largeSeed = await api('note', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: largePath, content: '# Large\n\nbody\n' }),
    })
    assert.equal(largeSeed.status, 200, `could not seed the large test note: ${JSON.stringify(largeSeed)}`)
    const truncatedRoute = /\/obsidian\/api\/file\?path=zz-e2e-document-truncated/
    await page.route(truncatedRoute, async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...body, size: 2_400_000, truncated: true, text: '# Large\n\ntruncated prefix only\n' }),
      })
    })
    await refreshIndex()
    await page.locator(`.ov-explorer [title="${largePath}"]`).first().click({ force: true })
    await page.waitForSelector('.ov-note button[aria-label="编辑"]', { timeout: 15_000 })
    await page.locator('.ov-note button[aria-label="编辑"]').click()
    await page.waitForSelector('.ov-file-view .ov-code-notice', { timeout: 15_000 })
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.ov-lp-editor').count(), 0, 'truncated file opened document mode')
    assert.match(
      await page.locator('.ov-file-view').innerText(),
      /无法进入文档模式|已截断/,
      'truncated fallback notice missing',
    )
    await page.unroute(truncatedRoute)
    await shot('document-06-truncated')

    assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`)
    console.log(JSON.stringify({
      ok: true,
      notePath,
      editorChunkRequests,
      toolbarButtons: 15,
      screenshots: outDir,
    }, null, 2))
  }
} catch (error) {
  await shot('document-failure').catch(() => undefined)
  console.error('e2e-document-editor: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  if (createdPaths.length > 0) {
    try {
      for (const path of createdPaths) {
        await api('delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path }),
        })
      }
      await refreshIndex()
      for (const path of createdPaths) {
        const after = await api(`file?path=${encodeURIComponent(path)}`)
        if (after.status === 200) {
          console.error(`e2e-document-editor: cleanup left ${path} behind`)
          process.exitCode = 1
        }
      }
    } catch (error) {
      console.error(`e2e-document-editor: cleanup failed for ${createdPaths.join(', ')}: ${String(error)}`)
      process.exitCode = 1
    }
  }
  await browser.close()
}
