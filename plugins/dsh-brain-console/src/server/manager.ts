/** 管理器探活与拉起：宿主侧的 self-start 唯一入口。 */
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ServerResponse } from 'node:http'
import { effectiveConfig } from '../config.ts'
import { send } from './http.ts'

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * 探活 brain_manager。
 * @returns 是否健康
 */
export async function managerAlive(): Promise<boolean> {
  const config = effectiveConfig()
  if (config.managerUrl === '') return false
  try {
    const res = await fetch(`${config.managerUrl}/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

/**
 * 本进程内「正在启动管理器」的时刻。
 *
 * 管理器启动要恢复 7 个服务，约 30s 才在 :19998 上线；在这段窗口里连点两次按钮、
 * 或脚本与面板同时请求，会各 spawn 一个管理器（实测出现过双实例）。用这个时间戳
 * 在进程内去抖：窗口内的后续请求只回 202 starting，不再重复拉起。
 */
let managerStartingSince: number | null = null

/** 去抖窗口要覆盖管理器恢复服务的耗时。 */
const MANAGER_START_WINDOW_MS = 120_000

/**
 * 启动管理器（已运行直接返回；去抖窗口内返回 202）。
 * @param res - 宿主响应
 */
export async function startManager(res: ServerResponse): Promise<void> {
  const config = effectiveConfig()
  if (config.brainRoot === '') {
    send(res, 500, { error: 'Brain 根目录未配置：在面板设置页填写，或设置 BRAIN_ROOT / OBSIDIAN_VAULT' })
    return
  }
  if (await managerAlive()) {
    managerStartingSince = null
    send(res, 200, { running: true, started: false })
    return
  }
  const now = Date.now()
  if (managerStartingSince !== null && now - managerStartingSince < MANAGER_START_WINDOW_MS) {
    send(res, 202, { running: false, starting: true })
    return
  }
  managerStartingSince = now
  try {
    await spawnManager(res)
  } finally {
    managerStartingSince = null
  }
}

async function spawnManager(res: ServerResponse): Promise<void> {
  const config = effectiveConfig()
  const script = config.scriptPath
  // 优先用「带名字的 pythonw 副本」：任务管理器按 exe 的 FileDescription 显示进程名
  const named = config.namedLauncher
  const launcher = config.launcherPath
  const PYTHONW = config.pythonw
  if (!existsSync(script)) {
    send(res, 500, { error: `manager script missing (${script})` })
    return
  }
  if (existsSync(named)) {
    const logPath = config.logPath
    mkdirSync(dirname(logPath), { recursive: true })
    const fd = openSync(logPath, 'a')
    try {
      const child = spawn(named, [script], {
        detached: true,
        stdio: ['ignore', fd, fd],
        windowsHide: true,
        cwd: config.brainRoot,
        env: {
          ...process.env,
          PATH: `${PYTHONW.includes('\\') || PYTHONW.includes('/') ? `${dirname(PYTHONW)};` : ''}${process.env.PATH ?? ''}`,
        },
      })
      child.unref()
    } finally {
      closeSync(fd)
    }
  } else if (existsSync(launcher)) {
    const child = spawn(launcher, [PYTHONW, script], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: config.brainRoot,
    })
    child.unref()
  } else {
    send(res, 500, { error: `launcher or named python missing (${launcher})` })
    return
  }
  // 管理器启动要恢复上次状态（逐个拉起服务），给 60s
  for (let i = 0; i < 120; i++) {
    await sleep(500)
    if (await managerAlive()) {
      send(res, 200, { running: true, started: true })
      return
    }
  }
  send(res, 504, { error: 'manager did not become healthy within 60s' })
}
