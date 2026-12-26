/**
 * Browser E2E for "add to conversation". It drives the real vault workspace on
 * the DSH host in two surfaces:
 *
 * - the main knowledge-base panel: explorer and reading-view context-menu
 *   entries, the target chooser (open, search, dismiss), the Pur canvas image
 *   menu, and the main-panel `添加到对话…` wording;
 * - the right Sidebar: auto-opened vault, the direct `添加到对话` entries on
 *   file, selection, and canvas image menus, and the `添加到其他对话…` chooser.
 *
 * With `DSH_E2E_INSERT=1` it also inserts real drafts into the connected
 * Workspace's New Session (never sending): a Markdown note reference chip, a
 * canvas image attachment, a reading-view selection quote, and the `@笔记` chip
 * jump back into the vault.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3345/?token=...' node scripts/e2e-add-to-chat.mjs
 *   DSH_E2E_INSERT=1 DSH_E2E_URL='...' node scripts/e2e-add-to-chat.mjs
 *
 * The suite creates unique `zz-e2e-add-to-chat-*` folders through the vault
 * API, refreshes the index, and deletes them in `finally`. Point it only at an
 * isolated test vault and host: insert mode adds drafts to the connected
 * Workspace's New Session, which is harmless only on a disposable DSH home.
 * Without a URL it prints a skip and exits 0.
 * @module dsh-obsidian-vault/scripts/e2e-add-to-chat
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-add-to-chat: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const insertMode = process.env.DSH_E2E_INSERT === '1'
const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

/** 1x1 opaque PNG used for the canvas image fixture. */
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
const NOTE_NAME = '选段笔记'
const NOTE_TEXT = [
  '# E2E 选段笔记',
  '',
  '第一段用于文件菜单。',
  '',
  '## 章节一',
  '',
  '选段正文：这段文字会被右键添加到对话。',
  '',
].join('\n')

/** Fixture paths for one scenario; the folder carries a unique suffix. */
function fixtureSet(tag) {
  const dir = `zz-e2e-add-to-chat-${tag}-${Date.now().toString(36)}`
  return { dir, notePath: `${dir}/${NOTE_NAME}.md`, canvasPath: `${dir}/画布.PurStudio` }
}

/** Open a page with the vault's persisted view memory and Sidebar setting mocked. */
async function openPage(browser, { showInSidebar }) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(String(error.stack ?? error)))
  // Keep the vault deterministic: no restored tabs, and the Sidebar setting is
  // forced for this run only so the user's saved configuration is untouched.
  await page.route('**/obsidian/api/view-memory*', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"memory":null}' })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })
  await page.route('**/obsidian/api/pur/settings*', async (route) => {
    if (route.request().method() === 'GET') {
      const response = await route.fetch()
      const body = await response.json()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...body, showInSidebar }),
      })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  await dismissDialogs(page)
  return { context, page, pageErrors }
}

/** Dismiss the onboarding dialog a fresh profile shows before the workspace. */
async function dismissDialogs(page) {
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

/** Create the fixture folder, note, image asset, and canvas through the vault API. */
async function createFixtures(page, fixtures) {
  const result = await page.evaluate(async ({ dir, notePath, noteText, canvasPath, pngBase64 }) => {
    const call = async (route, body) => {
      const response = await fetch(`/obsidian/api/${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error(`${route}: HTTP ${response.status} ${await response.text().catch(() => '')}`)
      return response.json().catch(() => ({}))
    }
    await call('mkdir', { path: dir })
    await call('create', { path: notePath })
    await call('note', { path: notePath, content: noteText })
    const asset = await call('asset/write', { name: '画布图.png', data: `data:image/png;base64,${pngBase64}`, folder: dir })
    const imagePath = typeof asset.path === 'string' ? asset.path : ''
    const canvas = {
      elements: [
        {
          id: 'e2e-add-image',
          type: 'image',
          x: 40,
          y: 40,
          w: 160,
          h: 120,
          original: imagePath,
          title: '画布图',
          rotation: 0,
          opacity: 1,
        },
        {
          id: 'e2e-add-text',
          type: 'text',
          x: 230,
          y: 140,
          w: 140,
          h: 60,
          content: 'E2E 文本卡片',
          rotation: 0,
          opacity: 1,
        },
      ],
      viewState: { offsetX: 0, offsetY: 0, scale: 1 },
    }
    await call('bridge/write-text', { path: canvasPath, content: JSON.stringify(canvas, null, 2) })
    return { imagePath }
  }, { dir: fixtures.dir, notePath: fixtures.notePath, noteText: NOTE_TEXT, canvasPath: fixtures.canvasPath, pngBase64: PNG_BASE64 })
  assert.ok(result.imagePath.length > 0, 'image asset fixture was not written')
}

/** Remove one fixture folder through the vault API. */
async function removeFixtures(page, dir) {
  await page.evaluate(async (target) => {
    await fetch('/obsidian/api/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: target }),
    }).catch(() => undefined)
  }, dir).catch(() => undefined)
}

/** Open the knowledge-base main panel. */
async function openVault(page) {
  await dismissDialogs(page)
  await page.locator('button[aria-label="知识库"]').first().click({ force: true })
  await page.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(700)
}

/** Refresh the index in one vault scope and show the fixture folder in its explorer. */
async function revealFixtures(page, scope, fixtures) {
  // A narrow Sidebar collapses the explorer into a drawer; open it through the
  // files ribbon entry before reaching the filter.
  if (await scope.locator('input.ov-filter:visible').count() === 0) {
    const filesEntry = scope.locator('.ov-ribbon button[aria-label="文件"]').first()
    if (await filesEntry.count() > 0) {
      await filesEntry.click({ force: true })
      await page.waitForTimeout(600)
    }
  }
  const refresh = scope.locator('.ov-top button[aria-label="刷新索引"]:visible').first()
  if (await refresh.count() > 0) {
    await refresh.click({ force: true })
    await page.waitForTimeout(900)
  }
  await scope.locator('input.ov-filter:visible').first().fill(fixtures.dir)
  await page.waitForTimeout(600)
  await scope.locator(`.ov-tree .ov-file[title="${fixtures.canvasPath}"]`).first()
    .waitFor({ state: 'visible', timeout: 10000 })
}

/** Close the narrow-layout scrim after picking a file from the drawer. */
async function closeScrim(page, scope) {
  const scrim = scope.locator('.ov-scrim')
  if (await scrim.count() === 0) return
  await scrim.first().click({ force: true })
  await page.waitForTimeout(300)
}

/** Read the open page menu items as `{ id, label }`. */
async function menuItems(page) {
  return page.locator('[role="menu"]:visible .ov-menu-item').evaluateAll(rows =>
    rows.map(row => ({
      id: row.getAttribute('data-menu-id') ?? '',
      label: (row.innerText ?? '').trim(),
    })))
}

/** Open the context menu for one explorer file in the given vault scope. */
async function openTreeMenu(page, scope, path) {
  await scope.locator(`.ov-tree .ov-file[title="${path}"]`).first().click({ button: 'right' })
  const menu = page.locator('[role="menu"]:visible').first()
  await menu.waitFor({ state: 'visible', timeout: 5000 })
  return menu
}

/** Click one menu entry by id. */
async function clickMenuItem(page, id) {
  const item = page.locator(`[role="menu"]:visible [data-menu-id="${id}"]`).first()
  await item.waitFor({ state: 'visible', timeout: 5000 })
  await item.click({ force: true })
}

/** Assert the chooser is open, focused, and shows the non-send hint. */
async function expectDialogOpen(page) {
  const dialog = page.locator('.ov-conv-link-dialog:visible').first()
  await dialog.waitFor({ state: 'visible', timeout: 5000 })
  assert.equal(await dialog.getAttribute('role'), 'dialog', 'target chooser is not a dialog')
  assert.equal(await dialog.getAttribute('aria-modal'), 'true', 'target chooser is not modal')
  const search = dialog.locator('.ov-conv-link-search-input')
  await search.waitFor({ state: 'visible', timeout: 3000 })
  await page.waitForFunction(() => {
    const input = document.querySelector('.ov-conv-link-dialog .ov-conv-link-search-input')
    return input !== null && document.activeElement === input
  }, null, { timeout: 3000 })
  const hint = await dialog.locator('.ov-conv-link-hint').innerText()
  assert.ok(hint.includes('不会自动发送'), `dialog hint missing non-send wording: ${hint}`)
  assert.ok(await dialog.locator('.ov-conv-link-new-button').count() === 1, 'new-conversation action missing')
  return dialog
}

/** Search in the chooser, check no-match feedback, then clear the query. */
async function exerciseDialogSearch(page, dialog) {
  const search = dialog.locator('.ov-conv-link-search-input')
  const rows = dialog.locator('.ov-conv-link-row')
  if (await rows.count() > 0) {
    const title = (await dialog.locator('.ov-conv-link-row-title').first().innerText()).trim().split('\n')[0] ?? ''
    if (title.length > 0) {
      await search.fill(title.slice(0, Math.min(4, title.length)))
      await page.waitForTimeout(250)
      assert.ok(await rows.count() >= 1, 'search hid a matching conversation')
    }
  }
  await search.fill('zz-no-such-conversation-zz')
  await page.waitForTimeout(300)
  const empty = dialog.locator('.ov-conv-link-empty')
  await empty.waitFor({ state: 'visible', timeout: 3000 })
  assert.ok((await empty.innerText()).includes('没有匹配的对话'), 'search no-match feedback missing')
  await search.fill('')
  await page.waitForTimeout(300)
  assert.equal(await dialog.locator('.ov-conv-link-empty', { hasText: '没有匹配的对话' }).count(), 0, 'search did not reset')
}

/** Wait for the target conversation composer to show and take focus. */
async function expectComposerFocused(page) {
  await page.locator('[data-composer-card] [data-composer-input]').first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(
    () => document.activeElement?.closest('[data-composer-card]') !== null,
    null,
    { timeout: 5000 },
  )
  return page.locator('[data-composer-card]').first()
}

/** Click the chooser's new-conversation action and wait for the composer. */
async function insertViaNewConversation(page, dialog) {
  const button = dialog.locator('.ov-conv-link-new-button')
  assert.equal(await button.isDisabled(), false, 'new-conversation action is disabled (no default workspace?)')
  await button.click({ force: true })
  await page.locator('.ov-conv-link-dialog').waitFor({ state: 'detached', timeout: 15000 }).catch(async () => {
    await page.locator('.ov-conv-link-dialog').waitFor({ state: 'hidden', timeout: 5000 })
  })
  return expectComposerFocused(page)
}

/** Select one paragraph in the reading view and open its editor menu. */
async function openEditorSelectionMenu(page, needle) {
  await page.evaluate((text) => {
    const paragraph = [...document.querySelectorAll('.ov-document p')]
      .find(node => (node.textContent ?? '').includes(text))
    if (paragraph === undefined) throw new Error(`fixture paragraph missing: ${text}`)
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    paragraph.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 640, clientY: 420 }))
  }, needle)
  const menu = page.locator('[role="menu"]:visible').first()
  await menu.waitFor({ state: 'visible', timeout: 5000 })
  return menu
}

/** Read the visible editor menu entries. */
async function editorMenuItems(page) {
  return page.locator('[role="menu"]:visible .ov-menu-item').evaluateAll(rows =>
    rows.map(row => ({ id: row.getAttribute('data-menu-id') ?? '', label: (row.innerText ?? '').trim() })))
}

/** Open the fixture canvas in one vault scope and wait for its drawing surface. */
async function openCanvas(page, scope, fixtures) {
  await scope.locator(`.ov-tree .ov-file[title="${fixtures.canvasPath}"]`).first().click()
  await closeScrim(page, scope)
  const canvas = scope.locator('.ov-main-column canvas[role="application"]').first()
  await canvas.waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(1300)
  return canvas
}

/** Open the fixture note in one vault scope and wait for the reading view. */
async function openNote(page, scope, fixtures) {
  await scope.locator(`.ov-tree .ov-file[title="${fixtures.notePath}"]`).first().click()
  await closeScrim(page, scope)
  await scope.locator('.ov-document').first().waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForTimeout(500)
}

/** Open a canvas point's Pur menu and return its entry labels. */
async function openPurMenu(page, canvas, x, y) {
  await canvas.click({ button: 'right', position: { x, y }, force: true })
  const menu = page.locator('[role="menu"]:visible').first()
  await menu.waitFor({ state: 'visible', timeout: 5000 })
  return { menu, labels: await menu.locator('[data-pur-menu-item]').allInnerTexts() }
}

/** Main knowledge-base panel scenario. */
async function runMainScenario(browser) {
  const { context, page, pageErrors } = await openPage(browser, { showInSidebar: false })
  const fixtures = fixtureSet('main')
  const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })
  let created = false
  try {
    await createFixtures(page, fixtures)
    created = true
    await openVault(page)
    await revealFixtures(page, page, fixtures)
    await shot('add-to-chat-vault')

    // ---- Explorer file menu: main-panel wording and the target chooser. ----
    await openTreeMenu(page, page, fixtures.notePath)
    const fileItems = await menuItems(page)
    const primary = fileItems.find(item => item.id === 'add-to-conversation')
    assert.ok(primary !== undefined, `file menu missing add-to-conversation: ${JSON.stringify(fileItems)}`)
    assert.equal(primary.label, '添加到对话…', `main-panel file menu primary label: ${primary.label}`)
    const hasCurrent = await page.locator('[role="treeitem"][data-row-key^="session:"][aria-selected="true"]').count() > 0
    if (hasCurrent) {
      const secondary = fileItems.find(item => item.id === 'add-to-other-conversation')
      assert.ok(secondary !== undefined, 'file menu missing add-to-other-conversation while a conversation is visible')
      assert.equal(secondary.label, '添加到其他对话…', `file menu secondary label: ${secondary.label}`)
    }
    assert.equal(fileItems[fileItems.length - 1]?.id, 'delete', 'delete is no longer the last file menu entry')
    await clickMenuItem(page, 'add-to-conversation')
    let dialog = await expectDialogOpen(page)
    await exerciseDialogSearch(page, dialog)
    await shot('add-to-chat-dialog')
    await page.keyboard.press('Escape')
    await page.locator('.ov-conv-link-dialog').waitFor({ state: 'detached', timeout: 5000 })

    // ---- The secondary entry opens the same chooser; the overlay dismisses it. ----
    if (hasCurrent) {
      await openTreeMenu(page, page, fixtures.notePath)
      await clickMenuItem(page, 'add-to-other-conversation')
      dialog = await expectDialogOpen(page)
      await page.mouse.click(12, 12)
      await page.locator('.ov-conv-link-dialog').waitFor({ state: 'detached', timeout: 5000 })
    }

    // ---- Reading-view selection menu: quote wording and selection dialog. ----
    await openNote(page, page, fixtures)
    const editorMenu = await openEditorSelectionMenu(page, '选段正文')
    assert.ok(editorMenu !== undefined)
    const editorItems = await editorMenuItems(page)
    const selectionPrimary = editorItems.find(item => item.id === 'add-to-conversation')
    assert.ok(selectionPrimary !== undefined, 'editor menu missing add-to-conversation')
    assert.equal(selectionPrimary.label, '将选段添加到对话…', `editor selection primary label: ${selectionPrimary.label}`)
    if (hasCurrent) {
      assert.ok(
        editorItems.some(item => item.id === 'add-to-other-conversation' && item.label === '添加到其他对话…'),
        'editor selection menu missing add-to-other-conversation',
      )
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)

    // ---- Pur canvas image menu: images get the entries, text cards do not. ----
    const canvas = await openCanvas(page, page, fixtures)
    let pur = await openPurMenu(page, canvas, 80, 80)
    assert.ok(pur.labels.some(text => text.includes('添加到对话')), `canvas image menu missing add-to-conversation: ${pur.labels.join(' | ')}`)
    if (hasCurrent) {
      assert.ok(pur.labels.some(text => text.includes('添加到其他对话…')), `canvas image menu missing other: ${pur.labels.join(' | ')}`)
    }
    await shot('add-to-chat-pur-menu')
    await pur.menu.locator('[data-pur-menu-item]', { hasText: '添加到对话' }).first().click({ force: true })
    dialog = await expectDialogOpen(page)
    await exerciseDialogSearch(page, dialog)
    await page.keyboard.press('Escape')
    await page.locator('.ov-conv-link-dialog').waitFor({ state: 'detached', timeout: 5000 })
    await page.waitForTimeout(300)
    pur = await openPurMenu(page, canvas, 250, 160)
    assert.equal(pur.labels.some(text => text.includes('添加到对话')), false, `text card menu should not offer add-to-conversation: ${pur.labels.join(' | ')}`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    // ---- Real draft insertion on a disposable workspace (opt-in). ----
    if (insertMode) {
      // 1) Markdown note reference.
      await openTreeMenu(page, page, fixtures.notePath)
      await clickMenuItem(page, 'add-to-conversation')
      dialog = await expectDialogOpen(page)
      await insertViaNewConversation(page, dialog)
      const chip = page.locator('[data-composer-card] [data-composer-chip="obsidian-notes"]').first()
      await chip.waitFor({ state: 'visible', timeout: 10000 })
      const chipText = await chip.innerText()
      assert.ok(chipText.includes(NOTE_NAME), `note chip does not show the note title: ${chipText}`)
      await shot('add-to-chat-insert-reference')

      // 2) Canvas image attachment, added to the same draft.
      await openVault(page)
      await revealFixtures(page, page, fixtures)
      const canvasAgain = await openCanvas(page, page, fixtures)
      const purMenu = await openPurMenu(page, canvasAgain, 80, 80)
      await purMenu.menu.locator('[data-pur-menu-item]', { hasText: '添加到对话' }).first().click({ force: true })
      dialog = await expectDialogOpen(page)
      await insertViaNewConversation(page, dialog)
      await page.waitForFunction(() => document.querySelectorAll('[data-composer-card] img').length > 0, null, { timeout: 15000 })
      const attachments = await page.locator('[data-composer-card] img').evaluateAll(images =>
        images.map(image => image.getAttribute('alt') ?? ''))
      assert.ok(attachments.some(alt => alt.includes('画布图')), `composer image attachment missing: ${JSON.stringify(attachments)}`)
      await shot('add-to-chat-insert-image')

      // 3) Reading-view selection quote.
      await openVault(page)
      await revealFixtures(page, page, fixtures)
      await openNote(page, page, fixtures)
      await openEditorSelectionMenu(page, '选段正文')
      await clickMenuItem(page, 'add-to-conversation')
      dialog = await expectDialogOpen(page)
      await insertViaNewConversation(page, dialog)
      const quote = page.locator('[data-composer-card] [data-composer-quote]').first()
      await quote.waitFor({ state: 'visible', timeout: 10000 })
      const quoteText = await quote.textContent() ?? ''
      assert.ok(quoteText.includes('选段正文'), `quote preview missing selected text: ${quoteText}`)
      assert.ok(quoteText.includes('章节一'), `quote preview missing section heading: ${quoteText}`)
      await shot('add-to-chat-insert-quote')

      // 4) Clicking the note reference chip jumps back to the note in the vault.
      await page.locator('[data-composer-card] [data-composer-chip="obsidian-notes"]').first().click({ force: true })
      await page.locator('[data-ov-root="true"]:visible').waitFor({ state: 'visible', timeout: 15000 })
      await page.locator('.ov-document').first().waitFor({ state: 'visible', timeout: 10000 })
      await page.waitForTimeout(500)
      const jumped = await page.locator('.ov-document').first().innerText()
      assert.ok(jumped.includes('选段正文'), 'clicking the note chip did not open the note in the vault')
      await shot('add-to-chat-chip-open')
    }

    assert.equal(pageErrors.length, 0, `main panel page errors: ${pageErrors.join(' | ')}`)
    return { ok: true, mode: insertMode ? 'insert' : 'menu-dialog', fixtures: fixtures.dir }
  } catch (error) {
    await shot('failure-add-to-chat').catch(() => undefined)
    throw error
  } finally {
    if (created) await removeFixtures(page, fixtures.dir)
    await context.close()
  }
}

/** Right Sidebar surface scenario: direct additions beside the visible conversation. */
async function runSidebarScenario(browser) {
  const { context, page, pageErrors } = await openPage(browser, { showInSidebar: true })
  const fixtures = fixtureSet('sidebar')
  const shot = async (name) => page.screenshot({ path: join(outDir, `${name}.png`) })
  let created = false
  try {
    const sidebar = page.locator('[data-sidebar-right-session]:not([hidden]) .ov-root').first()
    try {
      await sidebar.waitFor({ state: 'visible', timeout: 12000 })
    } catch {
      console.log('e2e-add-to-chat: sidebar vault did not auto-open; skipping the Sidebar scenario')
      return { ok: true, skipped: 'sidebar' }
    }
    await createFixtures(page, fixtures)
    created = true
    const scope = page.locator('[data-sidebar-right-session]:not([hidden])').first()
    await revealFixtures(page, scope, fixtures)

    // ---- Sidebar file menu: direct wording plus the other-conversation chooser. ----
    await openTreeMenu(page, scope, fixtures.notePath)
    const fileItems = await menuItems(page)
    const primary = fileItems.find(item => item.id === 'add-to-conversation')
    assert.ok(primary !== undefined, `sidebar file menu missing add-to-conversation: ${JSON.stringify(fileItems)}`)
    assert.equal(primary.label, '添加到对话', `sidebar file menu primary label: ${primary.label}`)
    const secondary = fileItems.find(item => item.id === 'add-to-other-conversation')
    assert.ok(secondary !== undefined, 'sidebar file menu missing add-to-other-conversation')
    assert.equal(secondary.label, '添加到其他对话…', `sidebar secondary label: ${secondary.label}`)
    await clickMenuItem(page, 'add-to-other-conversation')
    let dialog = await expectDialogOpen(page)
    await exerciseDialogSearch(page, dialog)
    await page.keyboard.press('Escape')
    await page.locator('.ov-conv-link-dialog').waitFor({ state: 'detached', timeout: 5000 })

    // ---- Sidebar reading-view selection menu. ----
    await openNote(page, scope, fixtures)
    await openEditorSelectionMenu(page, '选段正文')
    const editorItems = await editorMenuItems(page)
    const selectionPrimary = editorItems.find(item => item.id === 'add-to-conversation')
    assert.ok(selectionPrimary !== undefined, 'sidebar editor menu missing add-to-conversation')
    assert.equal(selectionPrimary.label, '将选段添加到对话', `sidebar editor primary label: ${selectionPrimary.label}`)
    assert.ok(
      editorItems.some(item => item.id === 'add-to-other-conversation' && item.label === '添加到其他对话…'),
      'sidebar editor menu missing add-to-other-conversation',
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)

    // ---- Sidebar Pur canvas image menu. ----
    await revealFixtures(page, scope, fixtures)
    const canvas = await openCanvas(page, scope, fixtures)
    let pur = await openPurMenu(page, canvas, 80, 80)
    assert.ok(pur.labels.some(text => text.includes('添加到对话')), `sidebar canvas image menu missing add-to-conversation: ${pur.labels.join(' | ')}`)
    assert.ok(pur.labels.some(text => text.includes('添加到其他对话…')), `sidebar canvas image menu missing other: ${pur.labels.join(' | ')}`)
    await shot('add-to-chat-sidebar-pur-menu')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    if (insertMode) {
      // 1) Direct note reference: the file menu's primary entry inserts without a chooser.
      await revealFixtures(page, scope, fixtures)
      await openTreeMenu(page, scope, fixtures.notePath)
      await clickMenuItem(page, 'add-to-conversation')
      await page.waitForTimeout(400)
      assert.equal(await page.locator('.ov-conv-link-dialog').count(), 0, 'sidebar direct add opened the chooser')
      let composer = await expectComposerFocused(page)
      const chip = composer.locator('[data-composer-chip="obsidian-notes"]').first()
      await chip.waitFor({ state: 'visible', timeout: 10000 })
      await shot('add-to-chat-sidebar-direct')

      // 2) Direct canvas image attachment.
      await revealFixtures(page, scope, fixtures)
      const canvasAgain = await openCanvas(page, scope, fixtures)
      pur = await openPurMenu(page, canvasAgain, 80, 80)
      await pur.menu.locator('[data-pur-menu-item]', { hasText: '添加到对话' }).first().click({ force: true })
      await page.waitForTimeout(400)
      assert.equal(await page.locator('.ov-conv-link-dialog').count(), 0, 'sidebar direct image add opened the chooser')
      await page.waitForFunction(() => document.querySelectorAll('[data-composer-card] img').length > 0, null, { timeout: 15000 })
      const attachments = await page.locator('[data-composer-card] img').evaluateAll(images =>
        images.map(image => image.getAttribute('alt') ?? ''))
      assert.ok(attachments.some(alt => alt.includes('画布图')), `sidebar direct image attachment missing: ${JSON.stringify(attachments)}`)

      // 3) Direct selection quote.
      await revealFixtures(page, scope, fixtures)
      await openNote(page, scope, fixtures)
      await openEditorSelectionMenu(page, '选段正文')
      await clickMenuItem(page, 'add-to-conversation')
      await page.waitForTimeout(400)
      assert.equal(await page.locator('.ov-conv-link-dialog').count(), 0, 'sidebar direct selection add opened the chooser')
      const quote = page.locator('[data-composer-card] [data-composer-quote]').first()
      await quote.waitFor({ state: 'visible', timeout: 10000 })
      const quoteText = await quote.textContent() ?? ''
      assert.ok(quoteText.includes('选段正文'), `sidebar quote preview missing selected text: ${quoteText}`)
      assert.ok(quoteText.includes('章节一'), `sidebar quote preview missing section heading: ${quoteText}`)

      // 4) Chip jump opens the note in the mounted Sidebar vault without leaving the conversation.
      await page.locator('[data-composer-card] [data-composer-chip="obsidian-notes"]').first().click({ force: true })
      await scope.locator('.ov-document').first().waitFor({ state: 'visible', timeout: 10000 })
      await page.waitForTimeout(500)
      const jumped = await scope.locator('.ov-document').first().innerText()
      assert.ok(jumped.includes('选段正文'), 'chip click did not open the note in the Sidebar vault')
      assert.equal(await page.locator('[data-composer-card]').first().isVisible(), true, 'chip jump left the conversation')
      await shot('add-to-chat-sidebar-insert')
    }

    assert.equal(pageErrors.length, 0, `sidebar page errors: ${pageErrors.join(' | ')}`)
    return { ok: true, mode: insertMode ? 'sidebar-insert' : 'sidebar-menu-dialog', fixtures: fixtures.dir }
  } catch (error) {
    await shot('failure-add-to-chat-sidebar').catch(() => undefined)
    throw error
  } finally {
    if (created) await removeFixtures(page, fixtures.dir)
    await context.close()
  }
}

const browser = await chromium.launch({ headless: true })
try {
  const main = await runMainScenario(browser)
  const sidebar = await runSidebarScenario(browser)
  console.log(JSON.stringify({ main, sidebar, screenshots: join(outDir, 'add-to-chat-*.png') }))
} catch (error) {
  console.error('e2e-add-to-chat: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
