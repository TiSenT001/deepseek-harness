/**
 * Host system routes: launch the default program for a vault target and record
 * note-open telemetry. These stay separate from the vault and Pur route groups.
 * @module dsh-obsidian-vault/system-routes
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readJson, send } from './http.ts'
import { VaultFiles } from './vault/files.ts'
import { PUR_ASSETS_FOLDER } from './package-root.ts'
import { launchProgram, listOpenPrograms, resolveOpenTarget } from './system-open.ts'
import { logNoteOpen } from './routes-shared.ts'
import type { VaultRegistry } from './vault/registry.ts'

/**
 * Serve one `system/` or `note-open` route.
 * @param registry - live vault registry.
 * @param route - path below the API base.
 * @param request - incoming request.
 * @param response - open response.
 * @returns true when the route was consumed.
 */
export async function serveSystemRoute(
  registry: VaultRegistry,
  route: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<boolean> {
  switch (route) {
    case 'system/programs':
      send(response, 200, { programs: await listOpenPrograms() })
      return true
    case 'system/open': {
      const body = await readJson(request)
      const target = typeof body['target'] === 'string' ? body['target'] : ''
      const program = typeof body['program'] === 'string' ? body['program'] : 'default'
      if (target.length === 0) {
        send(response, 400, { error: 'target is required' })
        return true
      }
      const root = registry.active()?.path ?? registry.vault.status().root
      const absolute = await resolveOpenTarget(target, new VaultFiles(root), PUR_ASSETS_FOLDER)
      if (absolute === undefined) {
        send(response, 404, { error: 'open target not found', target })
        return true
      }
      if (!launchProgram(absolute, program)) {
        send(response, 500, { error: 'program failed to start', program })
        return true
      }
      send(response, 200, { ok: true, program })
      return true
    }
    case 'note-open': {
      const body = await readJson(request)
      const path = typeof body['path'] === 'string' ? body['path'] : ''
      if (path.length === 0) {
        send(response, 400, { error: 'path is required' })
        return true
      }
      void logNoteOpen(path)
      send(response, 200, { ok: true, path })
      return true
    }
    default:
      send(response, 404, { error: 'unknown route', route })
      return true
  }
}
