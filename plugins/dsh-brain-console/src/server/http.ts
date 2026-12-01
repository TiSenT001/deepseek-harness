/** 宿主 HTTP 辅助：路由宿主接口、JSON 响应与请求体解析。 */
import type { IncomingMessage, ServerResponse } from 'node:http'

export interface RouteHost {
  /** 注册一个随插件生命周期释放的 effect。 */
  effect(callback: () => (() => void) | void, label?: string): () => void
  readonly webServer: {
    register(route: {
      readonly kind: 'prefix'
      readonly path: string
      readonly handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
    }): () => void
  }
}

/**
 * 读取并解析 JSON 请求体（上限 8KB）。
 * @param req - 宿主请求
 * @returns 解析结果；空体/超限/坏 JSON 返回 {}
 */
export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk as Buffer)
    size += buffer.length
    if (size > 8 * 1024) break
    chunks.push(buffer)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/**
 * 写 JSON 响应。
 * @param res - 宿主响应
 * @param code - HTTP 状态码
 * @param body - 可序列化响应体
 */
export function send(res: ServerResponse, code: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(payload)
}
