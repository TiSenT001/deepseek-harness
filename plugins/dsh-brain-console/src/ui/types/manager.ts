/** brain_manager 的受管单元与概览类型；字段名保持管理器 JSON 的 snake_case。 */
export interface Unit {
  /** 单元名，同时是启停接口的路径参数 */
  name: string
  /** 分组标题，直接用于面板分段 */
  group: string
  /** 一句话说明 */
  desc: string
  /** 相对 brain 根目录的入口脚本 */
  script: string
  /** 监听端口；无端口的单元为 null */
  port: number | null
  /** 持久意愿：管理器下次启动时是否恢复该单元 */
  enabled: boolean
  /** 进程是否在跑 */
  running: boolean
  /** 进程是否响应健康探测 */
  healthy: boolean
  /** 管理器给出的状态文本：运行中 / 已停止 / 异常 */
  state: string
  /** 进程在跑但健康探测失败时的原因（「连接被拒绝」「探测超时」等）；健康时为 null */
  health_error?: string | null
  /** 管理器子进程意外退出时的退出码；在跑或人工停止时为 null */
  last_exit_code?: number | null
  /** 崩溃后被自动恢复的次数（来自 /auto-recover 计数） */
  auto_restarts?: number
  /** 启动顺序依赖的单元名（先启依赖） */
  depends?: string[]
  /** 启动参数（展示用） */
  args?: string[]
  /** 启动时间文本，形如 `2026-11-07 17:00:30`；未运行为 null */
  started_at: string | null
  /** 进程号；部分状态不回报 */
  pid?: number
  /** 父进程号 */
  ppid?: number | null
  /** 是否 brain_manager 的直接子进程（退出时由管理器的 atexit 回收） */
  child_of_manager?: boolean
}

/** `/status` 概览：只读观察值。 */
export interface Overview {
  db_size_mb: number | null
  edges: number | null
  notes: number | null
  sessions: number | null
  failure_edges: number | null
  last_backup: { at: string | null; size_mb: number | null }
}

/** `/actions/backups` 里的一个快照。 */

export type UnitAction = 'start' | 'stop' | 'restart'

/** `/units/start-batch` 的结果：管理器侧批量启动，一次返回成败两队。 */
export interface BatchStartResult {
  ok: boolean
  group: string
  started: string[]
  failed: { name: string; error: string }[]
}

/** `/units/stop-batch` 的结果：管理器侧批量停止。 */
export interface BatchStopResult {
  ok: boolean
  group: string
  stopped: string[]
  failed: { name: string; error: string }[]
}

/** `/units/restart-batch` 的结果：管理器侧批量重启。 */
export interface BatchRestartResult {
  ok: boolean
  group: string
  restarted: string[]
  failed: { name: string; error: string }[]
}

