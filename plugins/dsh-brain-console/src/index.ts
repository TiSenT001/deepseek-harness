/**
 * Host half of dsh-brain-console.
 *
 * 浏览器半部直接调 brain_manager（127.0.0.1:19998）做启停；这里只补一个缺口：
 * **管理器自己没在跑时，浏览器没法拉起它**（面板是它的前端，循环依赖）。
 *
 * 因此宿主侧提供 `/brain-console/api/manager/start`：探活 → 未运行则 detached 拉起
 * 命名启动器（brain_manager.exe）→ 轮询到健康为止。这是"人工控制台"唯一允许的
 * 自启动动作，且必须由用户点击触发，不做开机自启。
 */
import { createApiHandler } from './server/routes.ts'
import type { RouteHost } from './server/http.ts'

export const name = 'dsh-brain-console'

// webServer 由 web-app bundle 提供，且是异步激活的；声明 inject 让 Cordis 等它就绪后
// 再调用 apply，避免在服务未就绪时访问 ctx.webServer 导致插件装载失败。
export const inject = ['webServer']

/**
 * 注册宿主 API（前缀 /brain-console/api）。
 * @param ctx - 宿主上下文
 */
export function apply(ctx: RouteHost): void {
  console.log('[brain-console] host apply: registering /brain-console/api')
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: '/brain-console/api',
        handler: createApiHandler(),
      }),
    'brain-console: manager routes',
  )
}
