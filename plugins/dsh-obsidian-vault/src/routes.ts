/**
 * The Chromium-facing JSON API: `/obsidian/api/*`. The route layer only
 * parses requests, rejects untrusted callers, and shapes responses; every
 * answer comes from the vault index.
 * @module dsh-obsidian-vault/routes
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readJson, send } from './http.ts'
import { API_BASE } from './protocol.ts'
import { serveBridgeRoute } from './bridge-endpoints.ts'
import { serveNoteSave } from './note-write.ts'
import { listHistory, readHistory, snapshotNote } from './history-store.ts'
import { serveConfigRoute } from './config-endpoints.ts'
import { servePluginRoute } from './plugin-endpoints.ts'
import { VaultFiles } from './vault/files.ts'
import { planAssetWrite } from './vault/asset-write.ts'
import { rewriteTag, validTagName } from './vault/tag-rewrite.ts'
import { renderPdf } from './pdf-export.ts'
import { PACKAGE_ROOT } from './package-root.ts'
import { servePurRoute } from './pur-routes.ts'
import { serveSystemRoute } from './system-routes.ts'
import { serveVaultRoute } from './vault-endpoints.ts'
import { readStoredViewMemory, writeStoredViewMemory } from './view-memory-store.ts'
import type { VaultRegistry } from './vault/registry.ts'
import { CONTENT_TYPES, dispositionOf, extensionOf } from './routes-shared.ts'
import type { RouteHost, TrustGate } from './routes-shared.ts'
import type { Settings } from './settings.ts'

export type { RouteHost } from './routes-shared.ts'

/**
 * Serve one browser bundle shipped in `lib/` as JavaScript.
 * @param response - the open response.
 * @param name - file name inside `lib/`.
 */
async function serveBundleScript(response: ServerResponse, name: string): Promise<void> {
  const source = await readFile(join(PACKAGE_ROOT, 'lib', name), 'utf8')
  response.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'no-cache',
  })
  response.end(source)
}


/**
 * Mount the vault API on the Web carrier.
 * @param host - plugin context exposes the carrier and the connection gate.
 * @param registry - live vault registry the routes read and switch.
 * @returns the disposer removing every route.
 */
export function mountVaultRoutes(host: RouteHost, registry: VaultRegistry, settings: Settings): () => void {
  const gate = host.get('connection') as TrustGate | undefined
  const handler = (request: IncomingMessage, response: ServerResponse): Promise<void> =>
    serve(host, registry, gate, settings, request, response)
  return host.webServer.register({ kind: 'prefix', path: API_BASE, handler })
}

async function serve(
  host: RouteHost,
  registry: VaultRegistry,
  gate: TrustGate | undefined,
  settings: Settings,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const rejection = gate?.requestRejection?.({ headers: request.headers })
  if (rejection !== undefined) {
    send(response, rejection, { error: 'forbidden' })
    return
  }
  const url = new URL(request.url ?? '/', 'http://localhost')
  const route = url.pathname.slice(API_BASE.length).replace(/^\//, '')
  try {
    if (route.startsWith('vault/')) {
      await serveVaultRoute(registry, route, request, response)
      return
    }
    if (route.startsWith('config/')) {
      await serveConfigRoute(registry, route, request, response)
      return
    }
    if (route.startsWith('plugins/')) {
      await servePluginRoute(registry, route, request, response)
      return
    }
    if (route.startsWith('bridge/')) {
      await serveBridgeRoute(registry, route, request, response)
      return
    }
    await dispatch(host, registry, route, url, request, response, settings)
  } catch (error) {
    send(response, 500, { error: error instanceof Error ? error.message : String(error) })
  }
}

async function dispatch(
  host: RouteHost,
  registry: VaultRegistry,
  route: string,
  url: URL,
  request: IncomingMessage,
  response: ServerResponse,
  settings: Settings,
): Promise<void> {
  if (route.startsWith('pur/')) {
    await servePurRoute(registry, settings, route, url, request, response)
    return
  }
  if (route.startsWith('system/') || route === 'note-open') {
    await serveSystemRoute(registry, route, request, response)
    return
  }
  const vault = registry.vault
  switch (route) {
    case 'worker.js': {
      // The layout worker lives beside the host bundle and is served as its own
      // script so the browser can construct a real Worker from it.
      await serveBundleScript(response, 'worker.js')
      return
    }
    case 'mermaid.js': {
      // The Mermaid bundle is several megabytes; the reading view injects it
      // only after finding a diagram.
      await serveBundleScript(response, 'mermaid.js')
      return
    }
    case 'status':
      send(response, 200, vault.status())
      return
    case 'view-memory': {
      if (request.method === 'POST') {
        const body = await readJson(request) as { readonly root?: unknown; readonly memory?: unknown }
        if (typeof body.root !== 'string' || body.root.length === 0) {
          send(response, 400, { error: 'root is required' })
          return
        }
        await writeStoredViewMemory(body.root, body.memory)
        send(response, 200, { ok: true })
        return
      }
      const root = url.searchParams.get('root') ?? ''
      send(response, 200, { memory: await readStoredViewMemory(root) ?? null })
      return
    }
    case 'tree':
      send(response, 200, { nodes: vault.tree() })
      return
    case 'note': {
      if (request.method === 'POST') {
        await serveNoteSave(vault, request, response)
        return
      }
      const path = url.searchParams.get('path') ?? ''
      const note = await vault.note(path)
      if (note === undefined) send(response, 404, { error: 'note not found', path })
      else send(response, 200, note)
      return
    }
    case 'history': {
      const pathParam = url.searchParams.get('path') ?? ''
      if (request.method === 'POST') {
        const body = await readJson(request)
        const path = typeof body['path'] === 'string' ? body['path'] : pathParam
        if (path.length === 0) {
          send(response, 400, { error: 'path is required' })
          return
        }
        const id = typeof body['id'] === 'string' ? body['id'] : ''
        const snapshot = await readHistory(vault.absoluteRoot, path, id)
        if (snapshot === undefined) {
          send(response, 404, { error: 'snapshot not found', path, id })
          return
        }
        const current = await vault.readSource(path)
        if (current !== undefined && current !== snapshot) {
          void snapshotNote(vault.absoluteRoot, path, current).catch(() => undefined)
        }
        const result = await vault.saveNote(path, snapshot)
        if (result.ok) send(response, 200, result)
        else send(response, result.status, result)
        return
      }
      if (pathParam.length === 0) {
        send(response, 400, { error: 'path is required' })
        return
      }
      const id = url.searchParams.get('id')
      if (id !== null) {
        const snapshot = await readHistory(vault.absoluteRoot, pathParam, id)
        if (snapshot === undefined) send(response, 404, { error: 'snapshot not found', path: pathParam, id })
        else send(response, 200, { content: snapshot })
        return
      }
      send(response, 200, { items: await listHistory(vault.absoluteRoot, pathParam) })
      return
    }
    case 'file': {
      const path = url.searchParams.get('path') ?? ''
      const file = await vault.file(path)
      if (file === undefined) send(response, 404, { error: 'file not found', path })
      else send(response, 200, file)
      return
    }
    case 'backlinks': {
      const path = url.searchParams.get('path') ?? ''
      send(response, 200, { items: vault.backlinksOf(path) })
      return
    }
    case 'unlinked': {
      const path = url.searchParams.get('path') ?? ''
      send(response, 200, { items: vault.unlinkedMentions(path) })
      return
    }
    case 'tags':
      send(response, 200, { items: vault.tags() })
      return
    case 'tags/rename': {
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return
      }
      const body = await readJson(request)
      const from = typeof body['from'] === 'string' ? validTagName(body['from']) : undefined
      const to = typeof body['to'] === 'string' ? validTagName(body['to']) : undefined
      if (from === undefined || to === undefined) {
        send(response, 400, { error: 'valid from and to tags are required' })
        return
      }
      const dryRun = body['dryRun'] === true
      const pending: Array<{ path: string; source: string; count: number }> = []
      let matches = 0
      for (const path of vault.paths) {
        const source = await vault.readSource(path)
        if (source === undefined) continue
        const rewrite = rewriteTag(source, from, to)
        if (rewrite.count === 0) continue
        pending.push({ path, source: rewrite.source, count: rewrite.count })
        matches += rewrite.count
      }
      if (dryRun) {
        send(response, 200, {
          files: pending.length,
          matches,
          changes: pending.slice(0, 20).map(change => ({ path: change.path, count: change.count })),
        })
        return
      }
      const failures: Array<{ path: string; error: string }> = []
      let files = 0
      for (const change of pending) {
        const result = await vault.saveNote(change.path, change.source)
        if (result.ok) files += 1
        else failures.push({ path: change.path, error: 'save rejected' })
      }
      send(response, 200, { files, matches, failures })
      return
    }
    case 'search': {
      const query = url.searchParams.get('q') ?? ''
      send(response, 200, { items: vault.search(query) })
      return
    }
    case 'graph': {
      const center = url.searchParams.get('center') ?? undefined
      const depth = Number(url.searchParams.get('depth') ?? '2')
      const query = url.searchParams.get('q') ?? undefined
      const tag = url.searchParams.get('tag') ?? undefined
      const flag = (name: string, fallback: boolean): boolean => {
        const value = url.searchParams.get(name)
        if (value === null) return fallback
        return value === '1' || value === 'true'
      }
      send(response, 200, vault.graph(center, Number.isFinite(depth) ? depth : 2, 400, {
        ...(query === undefined || query.length === 0 ? {} : { query }),
        ...(tag === undefined || tag.length === 0 ? {} : { tag }),
        includeUnresolved: flag('unresolved', true),
        includeAttachments: flag('attachments', true),
        includeTags: flag('tags', false),
      }))
      return
    }
    case 'create': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      const ok = await vault.create(path)
      send(response, ok ? 200 : 400, { ok, path })
      return
    }
    case 'rename': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      const name = typeof body['name'] === 'string' ? body['name'] : ''
      if (path.length === 0 || name.length === 0) {
        send(response, 400, { error: 'path and name are required' })
        return
      }
      try {
        await vault.rename(path, name)
        send(response, 200, { ok: true, path })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const status = /already exists/.test(message) ? 409 : /invalid name/.test(message) ? 400 : 500
        send(response, status, { error: message })
      }
      return
    }
    case 'delete': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      if (path.length === 0) {
        send(response, 400, { error: 'path is required' })
        return
      }
      await vault.remove(path)
      send(response, 200, { ok: true, path })
      return
    }
    case 'move': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      const to = typeof body['to'] === 'string' ? body['to'] : ''
      if (path.length === 0 || to.length === 0) {
        send(response, 400, { error: 'path and to are required' })
        return
      }
      try {
        const result = await vault.move(path, to)
        send(response, 200, { ok: true, ...result })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const status = /already exists/.test(message) ? 409 : /into itself/.test(message) ? 400 : 500
        send(response, status, { error: message })
      }
      return
    }
    case 'mkdir': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      if (path.length === 0) {
        send(response, 400, { error: 'path is required' })
        return
      }
      await vault.makeFolder(path)
      send(response, 200, { ok: true, path })
      return
    }
    case 'asset': {
      const path = url.searchParams.get('path') ?? ''
      const asset = await vault.readAsset(path)
      if (asset === undefined) {
        send(response, 404, { error: 'asset not found', path })
        return
      }
      const download = url.searchParams.get('download') === '1'
      response.writeHead(200, {
        'content-type': CONTENT_TYPES[extensionOf(path)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
        ...(download ? { 'content-disposition': dispositionOf(path) } : {}),
      })
      response.end(Buffer.from(asset))
      return
    }
    case 'asset/write': {
      // Pasted images land in the vault so a note can embed them with a normal
      // wikilink; the client sends a data URL, the Host owns the file name.
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return
      }
      const body = await readJson(request)
      const plan = planAssetWrite(body)
      if ('error' in plan) {
        send(response, 400, plan)
        return
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      await new VaultFiles(root).writeBytes(plan.path, plan.bytes)
      send(response, 200, { path: plan.path })
      return
    }
    case 'pdf': {
      // Export path: render the same standalone document the print window shows.
      if (request.method !== 'POST') {
        send(response, 405, { error: 'POST required' })
        return
      }
      const body = await readJson(request)
      const html = typeof body['html'] === 'string' ? body['html'] : ''
      if (html.length === 0) {
        send(response, 400, { error: 'html is required' })
        return
      }
      const host = request.headers.host ?? '127.0.0.1:3080'
      const origin = host.startsWith('http') ? host : `http://${host}`
      const paper = typeof body['paper'] === 'string' ? body['paper'] : undefined
      const orientation = body['orientation'] === 'portrait' || body['orientation'] === 'landscape'
        ? body['orientation']
        : undefined
      const margins = body['margins'] === 'default' || body['margins'] === 'narrow' || body['margins'] === 'wide' || body['margins'] === 'none'
        ? body['margins']
        : undefined
      const pdf = await renderPdf(html, request.headers.cookie, origin, {
        ...(paper === undefined ? {} : { paper }),
        ...(orientation === undefined ? {} : { orientation }),
        ...(margins === undefined ? {} : { margins }),
        ...(body['pageNumbers'] === true ? { pageNumbers: true } : {}),
        ...(body['backgrounds'] === false ? { backgrounds: false } : {}),
      })
      if (pdf === undefined) {
        send(response, 501, { error: 'pdf renderer unavailable' })
        return
      }
      response.writeHead(200, {
        'content-type': 'application/pdf',
        'content-disposition': 'attachment; filename="note.pdf"',
        'cache-control': 'no-store',
      })
      response.end(pdf)
      return
    }
    default:
      send(response, 404, { error: 'unknown route', route })
  }
}
