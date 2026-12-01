/**
 * brain_manager HTTP 客户端：按域拆分后统一再导出。
 *
 * 面板只通过这里读写管理器；地址默认本机 19998，可由宿主插件用
 * BRAIN_MANAGER_URL 覆盖并经 /brain-console/api/config 下发（启动时 setApiBase）。
 */
export * from './api/core.ts'
export * from './api/backups.ts'
export * from './api/health.ts'
