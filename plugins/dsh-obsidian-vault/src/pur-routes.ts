/**
 * Pur Studio routes: canvas settings, code nodes, images, import/export and
 * the standalone popout page. Kept apart from the note-workspace routes.
 * @module dsh-obsidian-vault/pur-routes
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readJson, send } from './http.ts'
import { CONTENT_TYPES, extensionOf } from './routes-shared.ts'
import { PACKAGE_ROOT, PLUGIN_DATA_FOLDER, PUR_ASSETS_FOLDER, SETTINGS_FILE } from './package-root.ts'
import { VaultFiles } from './vault/files.ts'
import { resolvePurImage } from './vault/pur-image.ts'
import { importNativePur, importZipPur, isZipPur, pictureSize } from './vault/pur-import.ts'
import { fetchRemoteImage, isPublicRemoteUrl } from './vault/remote-image.ts'
import { readPurImage } from './vault/pur-store.ts'
import { attachmentFolderFor, storeVaultBytes, storeVaultDataUrl } from './vault/pur-attachments.ts'
import { findEmbeddingNotes } from './vault/pur-embedders.ts'
import { externalizeCanvas } from './vault/pur-externalize.ts'
import { exportPurefToVault } from './vault/pur-export.ts'
import { parseStudioDocument } from './pur-kernel/index.ts'
import { mergeSettings, readSettingsPatch, settingsDialogOf, writeSettingsPatch } from './vault/plugin-settings.ts'
import { runCodeSnippet } from './vault/run-code.ts'
import { setForegroundWindowTopmost } from './vault/window-topmost.ts'
import { deleteCodeSnippet, readCodeSnippets, saveCodeSnippet } from './code-snippets.ts'
import type { CodeSnippet } from './code-snippets.ts'
import type { VaultIndex } from './vault/index.ts'
import type { VaultRegistry } from './vault/registry.ts'
import type { Settings } from './settings.ts'

/** Bundle the standalone popout page loads, shipped next to the workspace one. */
const POPOUT_BUNDLE = join(PACKAGE_ROOT, 'lib', 'popout.js')

/**
 * Serve one `pur/` route.
 * @param registry - live vault registry.
 * @param settings - plugin settings.
 * @param route - path below the API base.
 * @param url - parsed request URL.
 * @param request - incoming request.
 * @param response - open response.
 * @returns true when the route was consumed.
 */
export async function servePurRoute(
  registry: VaultRegistry,
  settings: Settings,
  route: string,
  url: URL,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<boolean> {
  const vault = registry.vault
  switch (route) {
    case 'pur/embedders': {
      const canvas = url.searchParams.get('canvas') ?? ''
      const file = url.searchParams.get('file') ?? ''
      if (canvas.length === 0 || file.length === 0) {
        send(response, 400, { error: 'canvas and file are required' })
        return true
      }
      const notes = await findEmbeddingNotes(vault, canvas, file)
      send(response, 200, { notes })
      return true
    }
    case 'pur/settings': {
      // The dialog's saved overrides win field by field over the Loader config.
      const stored = await readSettingsPatch(SETTINGS_FILE)
      const effective = mergeSettings(settings, stored)
      if (request.method === 'POST') {
        const body = await readJson(request)
        // A section submits only the fields it owns, so merge instead of
        // replacing: the canvas form and the vault/index form write the same file.
        const saved = await writeSettingsPatch(SETTINGS_FILE, { ...stored, ...body })
        send(response, 200, settingsDialogOf(mergeSettings(settings, saved)))
        return true
      }
      send(response, 200, settingsDialogOf(effective))
      return true
    }
    case 'pur/run-code': {
      const effective = mergeSettings(settings, await readSettingsPatch(SETTINGS_FILE))
      if (!effective.allowCodeExecution) {
        send(response, 403, { error: 'code execution is disabled in the plugin settings' })
        return true
      }
      const body = await readJson(request)
      const code = typeof body['code'] === 'string' ? body['code'] : ''
      const result = runCodeSnippet(code, body['inputs'], effective.runTimeoutMs)
      send(response, 200, result)
      return true
    }
    case 'pur/externalize': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      if (path.length === 0 || !/\.PurStudio$/i.test(path)) {
        send(response, 400, { error: 'path must name a .PurStudio document', path })
        return true
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      const files = new VaultFiles(root)
      const folder = attachmentFolderFor(path)
      let result: Awaited<ReturnType<typeof externalizeCanvas>>
      try {
        result = await externalizeCanvas({
          store: (name, bytes) => storeVaultBytes(files, name, bytes, folder),
          readLegacyAsset: id => readPurImage(PUR_ASSETS_FOLDER, id),
        }, {
          readText: candidate => files.readText(candidate).catch(() => undefined),
          writeText: (candidate, text) => files.writeText(candidate, text),
          exists: candidate => files.exists(candidate),
        }, path)
      } catch (error) {
        if (error instanceof Error && error.name === 'PurDocumentError') {
          send(response, 400, { error: 'canvas document is not valid', path })
          return true
        }
        throw error
      }
      if (result === undefined) {
        send(response, 404, { error: 'canvas not found', path })
        return true
      }
      send(response, 200, result)
      return true
    }
    case 'pur/fetch-image': {
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return true
      }
      const body = await readJson(request)
      const source = typeof body['url'] === 'string' ? body['url'] : ''
      if (!isPublicRemoteUrl(source)) {
        send(response, 400, { error: 'a public http(s) URL is required' })
        return true
      }
      const image = await fetchRemoteImage(source)
      if (image === undefined) {
        send(response, 502, { error: 'no image found at the URL' })
        return true
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      const folder = attachmentFolderFor(canvasTargetOf(body))
      const ref = await storeVaultBytes(new VaultFiles(root), image.name, image.bytes, folder)
      if (ref === undefined) {
        send(response, 400, { error: 'could not store the image' })
        return true
      }
      const size = pictureSize(image.bytes)
      send(response, 200, {
        ref,
        ...(size === undefined ? {} : { width: size.width, height: size.height }),
      })
      return true
    }
    case 'pur/store-image': {
      const body = await readJson(request)
      const name = typeof body['name'] === 'string' ? body['name'] : 'image.png'
      const dataUrl = typeof body['dataUrl'] === 'string' ? body['dataUrl'] : ''
      if (dataUrl.length === 0) {
        send(response, 400, { error: 'dataUrl is required' })
        return true
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      const folder = attachmentFolderFor(canvasTargetOf(body))
      const ref = await storeVaultDataUrl(new VaultFiles(root), name, dataUrl, folder)
      if (ref === undefined) {
        send(response, 400, { error: 'unsupported data URL' })
        return true
      }
      send(response, 200, { id: ref, ref })
      return true
    }
    case 'pur/asset': {
      const id = url.searchParams.get('id') ?? ''
      const bytes = await readPurImage(PUR_ASSETS_FOLDER, id)
      if (bytes === undefined) {
        send(response, 404, { error: 'asset not found', id })
        return true
      }
      response.writeHead(200, {
        'content-type': CONTENT_TYPES[extensionOf(id)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      })
      response.end(bytes)
      return true
    }
    case 'pur/image': {
      const canvas = url.searchParams.get('canvas') ?? ''
      const file = url.searchParams.get('file') ?? ''
      if (canvas.length === 0 || file.length === 0) {
        send(response, 400, { error: 'canvas and file are required' })
        return true
      }
      // Read through the file service, not the index: a canvas saved a moment ago
      // is not indexed yet but its references must still resolve.
      const root = registry.active()?.path ?? registry.vault.status().root
      const files = new VaultFiles(root)
      const image = await resolvePurImage({
        readText: path => files.readText(path).catch(() => undefined),
        readBytes: path => files.readBytes(path).catch(() => undefined),
        locate: fileName => locateVaultFile(vault, fileName),
      }, canvas, file)
      if (image === undefined) {
        send(response, 404, { error: 'pur image not found', canvas, file })
        return true
      }
      response.writeHead(200, { 'content-type': image.contentType, 'cache-control': 'no-cache' })
      response.end(image.bytes)
      return true
    }
    case 'pur/import': {
      const body = await readJson(request)
      const name = typeof body['name'] === 'string' ? body['name'] : 'canvas.pur'
      const data = typeof body['data'] === 'string' ? body['data'] : ''
      if (data.length === 0) {
        send(response, 400, { error: 'data is required' })
        return true
      }
      const bytes = Buffer.from(data, 'base64')
      const root = registry.active()?.path ?? registry.vault.status().root
      const files = new VaultFiles(root)
      const folder = attachmentFolderFor(canvasTargetOf(body))
      const store = async (entryName: string, entryBytes: Uint8Array): Promise<string | undefined> => {
        return storeVaultBytes(files, entryName, entryBytes, folder)
      }
      if (!isZipPur(bytes)) {
        // The native container stores each picture as a length-prefixed PNG or
        // JPEG; the scene coordinates stay unread, so the layout is approximate.
        const native = await importNativePur(bytes, store)
        send(response, 200, { elements: native.elements, unsupported: [], approximate: !native.placed, skipped: native.skipped })
        return true
      }
      const result = await importZipPur(bytes, store)
      send(response, 200, { elements: result.elements, unsupported: result.unsupported, approximate: false })
      return true
    }
    case 'pur/export-puref': {
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return true
      }
      const body = await readJson(request)
      const canvasPath = typeof body['path'] === 'string' ? body['path'] : ''
      const name = typeof body['name'] === 'string' ? body['name'] : ''
      let elements: ReturnType<typeof parseStudioDocument>['elements']
      try {
        elements = parseStudioDocument(JSON.stringify(body['document'] ?? {})).elements
      } catch {
        send(response, 400, { error: 'document must be a Pur Studio document' })
        return true
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      try {
        const result = await exportPurefToVault({
          root,
          assetsFolder: PUR_ASSETS_FOLDER,
          canvasPath,
          name,
          elements,
          locate: fileName => locateVaultFile(vault, fileName),
        })
        if (result === undefined) {
          send(response, 422, { error: 'canvas has nothing to export' })
          return true
        }
        send(response, 200, result)
      } catch (error) {
        const code = (error as { readonly code?: string }).code
        if (code === 'ERR_UNKNOWN_BUILTIN_MODULE' || (error instanceof Error && error.message.includes('node:sqlite'))) {
          send(response, 501, { error: 'PureRef export requires the Node.js built-in SQLite module' })
          return true
        }
        throw error
      }
      return true
    }
    case 'pur/code-nodes': {
      if (request.method === 'GET') {
        send(response, 200, { nodes: await readCodeSnippets(PLUGIN_DATA_FOLDER) })
        return true
      }
      // The snippet library is plugin data, never vault content, so these writes
      // stay out of the note index entirely.
      const body = await readJson(request)
      const action = body['action'] === 'delete' ? 'delete' : 'save'
      if (action === 'delete') {
        const id = typeof body['id'] === 'string' ? body['id'] : ''
        if (id.length === 0) {
          send(response, 400, { error: 'id is required' })
          return true
        }
        send(response, 200, { nodes: await deleteCodeSnippet(PLUGIN_DATA_FOLDER, id) })
        return true
      }
      const snippet = body['node']
      if (typeof snippet !== 'object' || snippet === null) {
        send(response, 400, { error: 'node is required' })
        return true
      }
      const node = snippet as CodeSnippet
      if (typeof node.id !== 'string' || typeof node.title !== 'string' || typeof node.code !== 'string') {
        send(response, 400, { error: 'node needs id, title and code' })
        return true
      }
      send(response, 200, { nodes: await saveCodeSnippet(PLUGIN_DATA_FOLDER, node) })
      return true
    }
    case 'pur/popout': {
      // A standalone window: the page carries its own token forward so the
      // bundle's asset requests stay authorised, and it loads the popout bundle
      // this plugin ships next to the workspace one.
      const documentPath = url.searchParams.get('path') ?? ''
      const token = url.searchParams.get('token') ?? ''
      if (documentPath.length === 0) {
        send(response, 400, { error: 'path is required' })
        return true
      }
      const html = [
        '<!doctype html>',
        '<html lang="zh">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<title>Pur Studio</title>',
        '<style>html,body,#root{margin:0;height:100%;background:#1e1e1e;color:#ddd;font-family:system-ui,sans-serif}</style>',
        '</head>',
        '<body><div id="root"></div>',
        `<script src="/obsidian/api/pur/popout-js${token === '' ? '' : `?token=${encodeURIComponent(token)}`}"></script>`,
        '</body>',
        '</html>',
      ].join('')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(html)
      return true
    }
    case 'pur/popout-js': {
      // The workspace bundle is loaded by the shell; the popout page is not, so
      // the host serves its bundle directly.
      let script: Buffer
      try {
        script = readFileSync(POPOUT_BUNDLE)
      } catch {
        send(response, 404, { error: 'popout bundle missing', path: POPOUT_BUNDLE })
        return true
      }
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' })
      response.end(script)
      return true
    }
    case 'pur/window-topmost': {
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return true
      }
      const body = await readJson(request)
      const pinned = body['pinned']
      if (typeof pinned !== 'boolean') {
        send(response, 400, { error: 'pinned must be a boolean' })
        return true
      }
      const expectedTitle = typeof body['title'] === 'string' ? body['title'] : ''
      const result = await setForegroundWindowTopmost(pinned, { expectedTitle })
      if (!result.ok) {
        const status = result.reason === 'unsupported' ? 501 : result.reason === 'os-error' ? 500 : 409
        send(response, status, { error: result.error })
        return true
      }
      send(response, 200, { pinned: result.pinned })
      return true
    }
    default:
      send(response, 404, { error: 'unknown route', route })
      return true
  }
}

/**
 * Find one vault file by base name, for canvases that live in a subfolder.
 * @param vault - index over the active vault.
 * @param fileName - base name including the extension.
 * @returns the vault-relative path, or undefined when the name is absent.
 */
function locateVaultFile(vault: VaultIndex, fileName: string): string | undefined {
  const walk = (nodes: ReadonlyArray<{ readonly kind: string; readonly path: string; readonly children?: readonly unknown[] }>): string | undefined => {
    for (const node of nodes) {
      if (node.kind === 'file') {
        if (node.path === fileName || node.path.endsWith(`/${fileName}`)) return node.path
        continue
      }
      const nested = walk((node.children ?? []) as ReadonlyArray<{ readonly kind: string; readonly path: string; readonly children?: readonly unknown[] }>)
      if (nested !== undefined) return nested
    }
    return undefined
  }
  return walk(vault.tree() as never)
}

/**
 * Canvas target of a request body: the `canvas` field wins, then a `path`
 * naming a `.PurStudio` document. Empty when the caller supplied neither, so
 * the attachment lands at the `附件/` root.
 * @param body - parsed request body.
 * @returns a canvas name or `.PurStudio` path, or an empty string.
 */
function canvasTargetOf(body: Record<string, unknown>): string {
  const canvas = typeof body['canvas'] === 'string' ? body['canvas'].trim() : ''
  if (canvas.length > 0) return canvas
  const path = typeof body['path'] === 'string' ? body['path'].trim() : ''
  return /\.PurStudio$/i.test(path) ? path : ''
}
