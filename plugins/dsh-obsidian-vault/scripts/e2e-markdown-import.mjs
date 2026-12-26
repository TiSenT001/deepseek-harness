/**
 * Browser E2E for Markdown import: the explorer toolbar entry, folder context
 * menu, and command palette (`>导入 Markdown 文件…`) all open the dialog; file
 * lists can be added and removed, the target folder defaults to the clicked or
 * active note's folder, collisions get numbered suffixes, a refused `create`
 * retries, BOM/GBK/CRLF content is normalized, and a failed save removes its
 * empty note and keeps the dialog open with the failure list. A race guard
 * takes an external same-named note (created after the tree snapshot) and a
 * path that turns non-empty right after create: both stay untouched and the
 * import lands on the next suffix.
 *
 * Every mutating `/obsidian/api` route (create, note POST, delete) and the
 * tree/status/note reads are answered from in-memory fixtures, so the run never
 * writes the active vault. The read-only settings route still reaches the Host.
 * A fresh DSH profile's first-run onboarding dialog is dismissed before the
 * Sidebar entry is clicked, so the suite also runs on an isolated test host.
 *
 * Usage:
 *   DSH_E2E_URL='http://127.0.0.1:3080/?token=...' node scripts/e2e-markdown-import.mjs
 *
 * Without a URL it prints a skip and exits 0, matching the other E2E scripts.
 * @module dsh-obsidian-vault/scripts/e2e-markdown-import
 */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from './playwright-env.mjs'

const url = process.env.DSH_E2E_URL ?? process.argv[2]
if (url === undefined || url.length === 0) {
  console.log('e2e-markdown-import: skipped (set DSH_E2E_URL or pass the GUI URL)')
  process.exit(0)
}

const outDir = join(process.cwd(), '.artifacts', 'e2e')
await mkdir(outDir, { recursive: true })

const FOLDER = '导入测试'
const SUBFOLDER = '导入测试/子目录'
const EXISTING = '导入测试/已有笔记.md'
const BODY_MARKER = 'MOCK-BODY-EXISTING'
const UTF8_BODY = '---\ntitle: 已有\n---\n\n# 已有\r\n\r\n正文\r\n'
const UTF8_BODY_SAVED = '---\ntitle: 已有\n---\n\n# 已有\n\n正文\n'
const GBK_TITLE = Buffer.from([0x23, 0x20, 0xd6, 0xd0, 0xce, 0xc4, 0xb1, 0xea, 0xcc, 0xe2, 0x0a])

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' })
const pageErrors = []
page.on('pageerror', error => pageErrors.push(String(error.stack ?? error)))

// In-memory vault: files maps lowercase path to its canonical casing, notes
// holds the note content, and mtimes backs the `file` probe and the save
// precondition (baseMtime) the way the Host's fs-backed read/write does.
const files = new Map()
const notes = new Map()
const mtimes = new Map()
let clock = 1000
const nextMtime = () => {
  clock += 1
  return clock
}
for (const path of [EXISTING, '参考.md']) {
  files.set(path.toLowerCase(), path)
  mtimes.set(path, nextMtime())
}
notes.set(EXISTING, `# 已有笔记\n\n${BODY_MARKER}\n`)
let version = 10
const creates = []
const saves = []
const deletes = []
const noteGets = []
const fileGets = []
let refusedConflictPath = false
let lateRaceDone = false

const bump = () => {
  version += 1
}

/**
 * Mimic an external writer touching the vault on disk: the file and its content
 * appear for the `file`/`note` reads, while the tree snapshot and index version
 * stay stale until the workspace reloads.
 */
function externalWrite(path, content) {
  files.set(path.toLowerCase(), path)
  notes.set(path, content)
  mtimes.set(path, nextMtime())
}

/** Tree derived from the mocked files and the two fixture folders. */
function treeNodes() {
  const paths = [...files.values()].sort((left, right) => left.localeCompare(right, 'zh'))
  const inside = paths.filter(path => path.startsWith(`${FOLDER}/`))
  const top = paths.filter(path => !path.includes('/'))
  return [
    {
      name: FOLDER,
      path: FOLDER,
      kind: 'dir',
      children: [
        ...inside.map(path => ({ name: path.slice(FOLDER.length + 1), path, kind: 'file' })),
        { name: '子目录', path: SUBFOLDER, kind: 'dir', children: [] },
      ],
    },
    ...top.map(path => ({ name: path, path, kind: 'file' })),
  ]
}

function noteDto(path) {
  const content = notes.get(path) ?? ''
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  return { path, title: name, content, frontmatter: {}, tags: [], headings: [], links: [] }
}

/** FileDto-shaped answer for the import probe (`files.info` + text prefix). */
function fileDto(path) {
  const canonical = files.get(path.toLowerCase())
  if (canonical === undefined) return undefined
  const content = notes.get(canonical) ?? ''
  return {
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    ext: 'md',
    kind: 'markdown',
    mime: 'text/markdown',
    size: Buffer.byteLength(content, 'utf8'),
    mtime: mtimes.get(canonical) ?? 0,
    truncated: false,
    text: content,
  }
}

const json = (route, body, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

await page.route('**/obsidian/api/view-memory*', async (route) => {
  if (route.request().method() === 'POST') return json(route, { ok: true })
  return json(route, { memory: null })
})
await page.route('**/obsidian/api/note-open*', route => json(route, { ok: true }))
await page.route('**/obsidian/api/status*', route => json(route, {
  ready: true,
  root: 'G:/mock-vault',
  notes: files.size,
  version,
}))
await page.route('**/obsidian/api/tree*', route => json(route, { nodes: treeNodes() }))
await page.route('**/obsidian/api/tags*', route => json(route, { items: [] }))
await page.route('**/obsidian/api/backlinks*', route => json(route, { items: [] }))
await page.route('**/obsidian/api/unlinked*', route => json(route, { items: [] }))
await page.route('**/obsidian/api/create', async (route) => {
  const body = JSON.parse(route.request().postData() ?? '{}')
  const path = typeof body.path === 'string' ? body.path : ''
  creates.push(path)
  // Simulate a stale tree: the first create of this path is refused so the
  // client must retry the next suffix.
  if (path === `${FOLDER}/冲突.md` && !refusedConflictPath) {
    refusedConflictPath = true
    return json(route, { ok: false, path }, 400)
  }
  // Simulate an external writer filling the path between the preflight probe
  // and create; the Host's create reports success for an existing indexed note.
  if (path === `${FOLDER}/后写.md` && !lateRaceDone) {
    lateRaceDone = true
    files.set(path.toLowerCase(), path)
    notes.set(path, 'EXTERNAL-LATE\n')
    mtimes.set(path, nextMtime())
    bump()
    return json(route, { ok: true, path })
  }
  if (files.has(path.toLowerCase())) return json(route, { ok: false, path }, 400)
  files.set(path.toLowerCase(), path)
  mtimes.set(path, nextMtime())
  bump()
  return json(route, { ok: true, path })
})
// File-read route backing the importer's preflight/post-create probes.
await page.route(/\/obsidian\/api\/file(?:\?|$)/, async (route) => {
  const path = new URL(route.request().url()).searchParams.get('path') ?? ''
  fileGets.push(path)
  const file = fileDto(path)
  if (file === undefined) return json(route, { error: 'file not found', path }, 404)
  return json(route, file)
})
// Matches the note GET (with `?path=`) and POST (`.../api/note`) but not note-open.
await page.route(/\/obsidian\/api\/note(?:\?|$)/, async (route) => {
  const request = route.request()
  if (request.method() === 'POST') {
    const body = JSON.parse(request.postData() ?? '{}')
    const path = typeof body.path === 'string' ? body.path : ''
    const content = typeof body.content === 'string' ? body.content : ''
    saves.push({ path, content })
    if (path === `${FOLDER}/失败.md`) return json(route, { error: 'simulated save failure' }, 500)
    // The importer sends the empty file's mtime as its precondition; a changed
    // file is rejected like the Host's 409 conflict.
    const current = mtimes.get(path)
    if (typeof body.baseMtime === 'number' && current !== undefined && Math.round(current) !== Math.round(body.baseMtime)) {
      return json(route, { error: 'note changed on disk', mtime: current }, 409)
    }
    notes.set(path, content)
    mtimes.set(path, nextMtime())
    bump()
    return json(route, { mtime: Date.now() })
  }
  const path = new URL(request.url()).searchParams.get('path') ?? ''
  noteGets.push(path)
  if (!notes.has(path)) return json(route, { error: 'note not found', path }, 404)
  return json(route, noteDto(path))
})
await page.route('**/obsidian/api/delete', async (route) => {
  const body = JSON.parse(route.request().postData() ?? '{}')
  const path = typeof body.path === 'string' ? body.path : ''
  deletes.push(path)
  files.delete(path.toLowerCase())
  notes.delete(path)
  mtimes.delete(path)
  bump()
  return json(route, { ok: true, path })
})

const shot = async name => page.screenshot({ path: join(outDir, `${name}.png`) })
const dialog = () => page.locator('.ov-md-import-dialog')
const fileInput = () => dialog().locator('input[type=file]')
const rows = () => dialog().locator('.ov-md-import-file')
const fileNames = () => dialog().locator('.ov-md-import-file-name').allInnerTexts()
const folderLabel = () => dialog().locator('.ov-md-import-folder .ov-select-label').innerText()
const primary = () => dialog().locator('.ov-dialog-button-primary')
const pick = async (entries) => {
  await fileInput().setInputFiles(entries)
  await page.waitForTimeout(150)
}
const textFile = (name, content) => ({
  name,
  mimeType: 'text/markdown',
  buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
})

/** Dismiss the onboarding dialog a fresh profile shows before the workspace. */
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
  await page.waitForTimeout(4500)
  // A fresh profile shows the first-run onboarding dialog, whose mask swallows
  // pointer events; clear it before clicking the Sidebar entry.
  await dismissDialogs()
  const entry = page.locator('button[aria-label="知识库"]').first()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      await dismissDialogs()
      await page.waitForTimeout(600)
    }
    await entry.click({ force: true })
    await page.waitForTimeout(1800)
    if (await page.locator('.ov-explorer').first().isVisible()) return
  }
  await page.locator('.ov-explorer').first().waitFor({ state: 'visible', timeout: 15_000 })
}

/** Open the import dialog from the explorer toolbar. */
async function openImport() {
  await page.locator('.ov-explorer-tools button[aria-label="导入 Markdown"]').click()
  await dialog().waitFor({ state: 'visible', timeout: 5_000 })
}

/** Run a palette command by typing `>query` and pressing Enter. */
async function runPaletteCommand(query, expectedLabel) {
  await page.keyboard.press('Control+p')
  await page.waitForTimeout(400)
  await page.locator('.ov-quick-input').fill(`>${query}`)
  await page.waitForTimeout(400)
  if (expectedLabel !== undefined) {
    const first = await page.locator('.ov-quick-item').first().innerText()
    assert.ok(first.includes(expectedLabel), `palette first entry was "${first}"`)
  }
  await page.keyboard.press('Enter')
}

/** Open one dropdown option by index; options render in folder order after the root. */
async function chooseFolder(index) {
  await dialog().locator('.ov-md-import-folder .ov-select-trigger').click()
  await dialog().locator('.ov-select-option').nth(index).click()
  await page.waitForTimeout(100)
}

try {
  await openVault()

  // The toolbar entry sits next to new note / new folder and is named for screen readers.
  const toolTitles = await page.locator('.ov-explorer-tools .ov-explorer-tool').evaluateAll(
    elements => elements.map(element => element.getAttribute('title')),
  )
  assert.deepEqual(toolTitles, ['新建笔记', '新建文件夹', '导入 Markdown', '全部折叠', '隐藏非 Markdown 文件（附件、脚本、依赖清单）'])
  const importButton = page.locator('.ov-explorer-tools button[aria-label="导入 Markdown"]')
  assert.equal(await importButton.count(), 1, 'import button should be unique')
  assert.equal(await importButton.getAttribute('title'), '导入 Markdown')

  // With no active note the dialog defaults to the vault root and starts empty.
  await openImport()
  assert.equal(await dialog().getAttribute('role'), 'dialog')
  assert.equal(await dialog().getAttribute('aria-modal'), 'true')
  assert.equal(await dialog().locator('.ov-dialog-title').innerText(), '导入 Markdown')
  assert.equal(await dialog().locator('.ov-md-import-empty').innerText(), '尚未选择文件')
  assert.equal(await rows().count(), 0)
  assert.equal(await primary().isDisabled(), true, 'import is disabled without files')
  assert.equal(await folderLabel(), '知识库根目录')
  const hintText = await dialog().innerText()
  assert.match(hintText, /同名文件将自动改名，不会覆盖/)
  assert.match(hintText, /仅导入 Markdown 文本/)
  await page.keyboard.press('Escape')
  await dialog().waitFor({ state: 'hidden' })

  // The command palette entry opens the same dialog; with no active note it
  // also defaults to the vault root.
  await runPaletteCommand('导入 Markdown 文件', '导入 Markdown 文件…')
  await dialog().waitFor({ state: 'visible', timeout: 5_000 })
  assert.equal(await folderLabel(), '知识库根目录')
  await page.keyboard.press('Escape')
  await dialog().waitFor({ state: 'hidden' })

  // Folder context menu: the existing create entries stay, and the import entry
  // targets the clicked folder.
  await page.locator(`.ov-dir[title="${FOLDER}"]`).click({ button: 'right' })
  const menu = page.locator('.ov-menu')
  await menu.waitFor({ state: 'visible', timeout: 5_000 })
  const dirMenuLabels = await menu.locator('.ov-menu-item').allTextContents()
  for (const wanted of ['在此新建笔记', '在此新建文件夹', '导入 Markdown 文件…']) {
    assert.ok(dirMenuLabels.some(label => label.includes(wanted)), `dir menu missing "${wanted}": ${dirMenuLabels.join(' | ')}`)
  }
  await menu.locator('.ov-menu-item', { hasText: '导入 Markdown 文件' }).click()
  await dialog().waitFor({ state: 'visible', timeout: 5_000 })
  assert.equal(await folderLabel(), FOLDER, 'dir menu should target the clicked folder')
  await page.keyboard.press('Escape')
  await dialog().waitFor({ state: 'hidden' })

  // Open an existing note inside the fixture folder; the toolbar dialog now
  // defaults to that note's folder.
  await page.locator(`.ov-dir[title="${FOLDER}"]`).click()
  await page.locator(`.ov-file[title="${EXISTING}"]`).waitFor({ state: 'visible' })
  await page.locator(`.ov-file[title="${EXISTING}"]`).click()
  await page.locator('.ov-doctab', { hasText: '已有笔记' }).first().waitFor({ state: 'visible', timeout: 10_000 })
  await page.getByText(BODY_MARKER).waitFor({ state: 'visible', timeout: 10_000 })
  await openImport()
  assert.equal(await folderLabel(), FOLDER, 'default folder should follow the active note')
  await shot('markdown-import-dialog')

  // Unsupported files are ignored with a notice and never enter the list.
  await pick([textFile('ignored.txt', 'plain text')])
  assert.equal(await rows().count(), 0)
  assert.match(await dialog().locator('.ov-dialog-error').innerText(), /已忽略不支持的文件：ignored\.txt/)
  assert.equal(await primary().isDisabled(), true)

  // Multi-select adds supported files in order with their sizes.
  await pick([
    textFile('已有笔记.md', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(UTF8_BODY, 'utf8')])),
    textFile('冲突.md', '# 冲突\n'),
    textFile('新笔记.markdown', GBK_TITLE),
    textFile('新笔记.md', '# 重复名\n'),
  ])
  assert.equal(await dialog().locator('.ov-dialog-error').count(), 0, 'valid selection clears the notice')
  assert.deepEqual(await fileNames(), ['已有笔记.md', '冲突.md', '新笔记.markdown', '新笔记.md'])
  assert.equal(await dialog().locator('.ov-md-import-count').innerText(), '已选 4 个')
  const sizes = await dialog().locator('.ov-md-import-file-size').allInnerTexts()
  for (const size of sizes) assert.match(size, /^\d+(\.\d+)? (B|KB|MB)$/, `unexpected size label: ${size}`)
  assert.equal(sizes[2], '11 B', 'GBK file size is its raw byte length')

  // Removing one row drops it from the list and leaves the rest.
  await pick([textFile('临时.md', '# 临时\n')])
  assert.equal(await rows().count(), 5)
  await dialog().locator('.ov-md-import-file', { hasText: '临时.md' }).locator('.ov-md-import-remove').click()
  assert.deepEqual(await fileNames(), ['已有笔记.md', '冲突.md', '新笔记.markdown', '新笔记.md'])

  // Dropping a Markdown file on the picker adds it to the list too.
  const dropTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['# 拖入\n'], '拖入.md', { type: 'text/markdown' }))
    return data
  })
  await dialog().locator('.ov-md-import-picker').dispatchEvent('drop', { dataTransfer: dropTransfer })
  await dialog().locator('.ov-md-import-file', { hasText: '拖入.md' }).waitFor({ state: 'visible' })
  assert.equal(await rows().count(), 5)
  await dialog().locator('.ov-md-import-file', { hasText: '拖入.md' }).locator('.ov-md-import-remove').click()
  assert.deepEqual(await fileNames(), ['已有笔记.md', '冲突.md', '新笔记.markdown', '新笔记.md'])

  // The folder picker lists the root and every tree folder; switching the
  // choice and back leaves the target folder on 导入测试.
  await dialog().locator('.ov-md-import-folder .ov-select-trigger').click()
  const options = await dialog().locator('.ov-select-option').allInnerTexts()
  assert.equal(options.length, 3, `folder options: ${options.join(' | ')}`)
  assert.ok(options[0].includes('知识库根目录'), options[0])
  assert.ok(options[1].includes(FOLDER), options[1])
  assert.ok(options[2].includes(SUBFOLDER), options[2])
  // Escape closes the open dropdown first and leaves the dialog in place.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  assert.equal(await dialog().locator('.ov-select-menu').count(), 0, 'Escape closes the folder list')
  assert.equal(await dialog().isVisible(), true, 'Escape inside the folder list keeps the dialog open')
  await dialog().locator('.ov-md-import-folder .ov-select-trigger').click()
  await dialog().locator('.ov-select-option').nth(2).click()
  await page.waitForTimeout(100)
  assert.equal(await folderLabel(), SUBFOLDER)
  await chooseFolder(1)
  assert.equal(await folderLabel(), FOLDER)

  // Import: collisions are suffixed, a refused create retries, and the dialog
  // closes on full success.
  await primary().click()
  await dialog().waitFor({ state: 'hidden', timeout: 15_000 })
  assert.deepEqual(creates, [
    `${FOLDER}/已有笔记 (2).md`,
    `${FOLDER}/冲突.md`,
    `${FOLDER}/冲突 (2).md`,
    `${FOLDER}/新笔记.md`,
    `${FOLDER}/新笔记 (2).md`,
  ])
  assert.deepEqual(saves, [
    { path: `${FOLDER}/已有笔记 (2).md`, content: UTF8_BODY_SAVED },
    { path: `${FOLDER}/冲突 (2).md`, content: '# 冲突\n' },
    { path: `${FOLDER}/新笔记.md`, content: '# 中文标题\n' },
    { path: `${FOLDER}/新笔记 (2).md`, content: '# 重复名\n' },
  ])
  assert.deepEqual(deletes, [], 'a full success deletes nothing')

  // The tree refreshes and the first imported note opens.
  await page.locator(`.ov-doctab`, { hasText: '已有笔记 (2)' }).first().waitFor({ state: 'visible', timeout: 10_000 })
  assert.ok(
    noteGets.includes(`${FOLDER}/已有笔记 (2).md`),
    `imported note was not opened: ${noteGets.join(' | ')}`,
  )
  await page.getByText('正文').waitFor({ state: 'visible', timeout: 10_000 })
  await page.locator(`.ov-file[title="${FOLDER}/已有笔记 (2).md"]`).waitFor({ state: 'visible', timeout: 10_000 })
  for (const path of [
    `${FOLDER}/冲突 (2).md`,
    `${FOLDER}/新笔记.md`,
    `${FOLDER}/新笔记 (2).md`,
  ]) {
    await page.locator(`.ov-file[title="${path}"]`).waitFor({ state: 'visible', timeout: 10_000 })
  }
  await shot('markdown-import-success')

  // Race guard: another writer creates a same-named note after the dialog's
  // tree snapshot (preflight must see it on disk), and a second path turns
  // non-empty right after create (post-create probe must keep it and retry).
  // Neither external note may be overwritten or deleted.
  await openImport()
  assert.equal(await folderLabel(), FOLDER)
  const raceCreatesBefore = creates.length
  const raceSavesBefore = saves.length
  externalWrite(`${FOLDER}/竞态.md`, 'ORIGINAL-RACE\n')
  await pick([
    textFile('竞态.md', 'IMPORTED-RACE\n'),
    textFile('后写.md', 'IMPORTED-LATE\n'),
  ])
  await primary().click()
  await dialog().waitFor({ state: 'hidden', timeout: 15_000 })
  assert.deepEqual(creates.slice(raceCreatesBefore), [
    `${FOLDER}/竞态 (2).md`,
    `${FOLDER}/后写.md`,
    `${FOLDER}/后写 (2).md`,
  ])
  assert.deepEqual(saves.slice(raceSavesBefore), [
    { path: `${FOLDER}/竞态 (2).md`, content: 'IMPORTED-RACE\n' },
    { path: `${FOLDER}/后写 (2).md`, content: 'IMPORTED-LATE\n' },
  ])
  assert.equal(notes.get(`${FOLDER}/竞态.md`), 'ORIGINAL-RACE\n', 'external note must not be overwritten')
  assert.equal(notes.get(`${FOLDER}/后写.md`), 'EXTERNAL-LATE\n', 'late external note must not be overwritten')
  assert.equal(notes.get(`${FOLDER}/竞态 (2).md`), 'IMPORTED-RACE\n')
  assert.equal(notes.get(`${FOLDER}/后写 (2).md`), 'IMPORTED-LATE\n')
  assert.equal(fileGets.includes(`${FOLDER}/竞态.md`), true, `preflight probe missing: ${fileGets.join(' | ')}`)
  assert.ok(
    fileGets.filter(path => path === `${FOLDER}/后写.md`).length >= 2,
    `post-create probe should re-read the path: ${fileGets.join(' | ')}`,
  )
  assert.deepEqual(deletes, [], 'race handling must not delete external files')
  await page.locator('.ov-doctab', { hasText: '竞态 (2)' }).first().waitFor({ state: 'visible', timeout: 10_000 })
  for (const path of [
    `${FOLDER}/竞态.md`,
    `${FOLDER}/竞态 (2).md`,
    `${FOLDER}/后写.md`,
    `${FOLDER}/后写 (2).md`,
  ]) {
    await page.locator(`.ov-file[title="${path}"]`).waitFor({ state: 'visible', timeout: 10_000 })
  }
  await shot('markdown-import-race-guard')

  // Partial failure: one save fails; its empty file is removed, the dialog
  // stays open with the failure list, and the succeeded file leaves the list.
  // It is opened from the command palette, which defaults to the active note's
  // folder.
  await runPaletteCommand('导入 Markdown 文件', '导入 Markdown 文件…')
  await dialog().waitFor({ state: 'visible', timeout: 5_000 })
  assert.equal(await folderLabel(), FOLDER, 'palette command should target the active note folder')
  await pick([textFile('成功.md', '# 成功\n'), textFile('失败.md', '# 失败\n')])
  await primary().click()
  await dialog().locator('.ov-md-import-failures').waitFor({ state: 'visible', timeout: 15_000 })
  assert.equal(await dialog().locator('.ov-md-import-failures-title').innerText(), '以下文件导入失败')
  assert.equal(await dialog().locator('.ov-md-import-summary').innerText(), '已导入 1 个，失败 1 个。')
  assert.equal(await dialog().locator('.ov-md-import-failure-name').innerText(), '失败.md')
  assert.equal(await dialog().locator('.ov-md-import-failure-reason').innerText(), '保存失败，已清理刚创建的空文件')
  assert.equal(await dialog().locator('.ov-md-import-failure-detail').innerText(), 'simulated save failure')
  assert.deepEqual(await fileNames(), ['失败.md'], 'succeeded files leave the list')
  assert.ok(creates.includes(`${FOLDER}/失败.md`), 'failed file was created before saving')
  assert.ok(creates.includes(`${FOLDER}/成功.md`), 'succeeded file was created')
  assert.deepEqual(deletes, [`${FOLDER}/失败.md`], 'a failed save deletes its empty note')
  assert.equal(files.has(`${FOLDER}/失败.md`.toLowerCase()), false, 'failed file is gone from the vault')
  assert.equal(files.has(`${FOLDER}/成功.md`.toLowerCase()), true, 'succeeded file stays in the vault')
  assert.equal(notes.has(`${FOLDER}/失败.md`), false, 'failed content was not written')
  assert.equal(notes.get(`${FOLDER}/成功.md`), '# 成功\n')
  await page.locator(`.ov-file[title="${FOLDER}/成功.md"]`).waitFor({ state: 'visible', timeout: 10_000 })
  assert.equal(await page.locator(`.ov-file[title="${FOLDER}/失败.md"]`).count(), 0, 'failed file is not in the tree')
  await shot('markdown-import-partial-failure')

  // Cancel closes the dialog once the batch settled.
  await dialog().locator('.ov-dialog-actions .ov-dialog-button', { hasText: '取消' }).click()
  await dialog().waitFor({ state: 'hidden' })

  // Clicking the backdrop dismisses the dialog; nothing is imported.
  await openImport()
  assert.equal(await folderLabel(), FOLDER)
  const createsBefore = creates.length
  await page.mouse.click(12, 12)
  await dialog().waitFor({ state: 'hidden' })
  assert.equal(creates.length, createsBefore, 'dismissing the dialog writes nothing')

  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({
    ok: true,
    creates,
    saves: saves.map(save => save.path),
    deletes,
    tree: [...files.values()],
    screenshots: outDir,
  }, null, 2))
} catch (error) {
  await shot('markdown-import-failure').catch(() => undefined)
  console.error('e2e-markdown-import: FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
