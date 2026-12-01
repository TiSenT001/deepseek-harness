/** 宿主 API 路由：配置读写、管理器状态/启动、图谱代理。 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { effectiveConfig, saveConfig, type PanelConfig } from '../config.ts'
import { readJsonBody, send } from './http.ts'
import { managerAlive, startManager } from './manager.ts'
import { proxyGraph } from './graphProxy.ts'

/**
 * 创建 `/brain-console/api` 的 prefix handler。
 * @returns 宿主请求处理函数
 */
export function createApiHandler(): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname.endsWith('/config')) {
      if (req.method === 'POST') {
        const body = await readJsonBody(req)
        const result = saveConfig({
          brainRoot: typeof body.brainRoot === 'string' ? body.brainRoot : undefined,
          managerUrl: typeof body.managerUrl === 'string' ? body.managerUrl : undefined,
        })
        send(res, result.ok ? 200 : 400, result)
        return
      }
      const config: PanelConfig = effectiveConfig()
      send(res, 200, config)
      return
    }
    if (url.pathname.endsWith('/manager/status')) {
      send(res, 200, { running: await managerAlive() })
      return
    }
    if (url.pathname.endsWith('/manager/start') && req.method === 'POST') {
      await startManager(res)
      return
    }

    if (url.pathname.startsWith('/brain-console/api/graph/') && req.method === 'GET') {
      await proxyGraph(res, url)
      return
    }
    send(res, 404, { error: 'not found' })
  }
}
