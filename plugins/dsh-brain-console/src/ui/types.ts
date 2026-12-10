/**
 * brain_manager 的数据类型：按领域拆分后统一再导出。
 *
 * 字段名保持与管理器 JSON 一致（snake_case），不在前端改写，避免两处维护。
 */
export * from './types/manager.ts'
export * from './types/backup.ts'
export * from './types/checkup.ts'
export * from './types/maintenance.ts'
