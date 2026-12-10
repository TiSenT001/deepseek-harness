/** 神经图谱同源代理：浏览器请求宿主，宿主转发 brain_server :19995。 */
import type { ServerResponse } from 'node:http'
import { send } from './http.ts'

/** 图谱接口代理超时。 */
const GRAPH_PROXY_TIMEOUT_MS = 10_000

/**
 * 代理 `/brain-console/api/graph/*` 到 brain_server。
 * @param res - 宿主响应
 * @param url - 请求 URL
 */
export async function proxyGraph(res: ServerResponse, url: URL): Promise<void> {
  const base = process.env.BRAIN_API_URL ?? 'http://127.0.0.1:19995'
  const suffix = url.pathname.replace(/^\/brain-console\/api\/graph\//, '')
  if (suffix === '' || suffix.includes('..')) {
    send(res, 400, { error: 'bad graph path' })
    return
  }
  try {
    const answer = await fetch(`${base}/graph/${suffix}${url.search}`, {
      signal: AbortSignal.timeout(GRAPH_PROXY_TIMEOUT_MS),
    })
    const text = await answer.text()
    res.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type') ?? 'application/json; charset=utf-8' })
    res.end(text)
  } catch (error) {
    send(res, 502, { error: `图谱接口不可用：${error instanceof Error ? error.message : String(error)}` })
  }
}
