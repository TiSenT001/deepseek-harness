/**
 * Windows always-on-top control for the popped-out Pur canvas window. Browsers
 * expose no API for a page to change its own window z-order, so the Host asks
 * Windows to pin or unpin the foreground window that invoked the popout menu
 * entry. Other platforms report the feature as unsupported.
 * @module dsh-obsidian-vault/vault/window-topmost
 */
import { spawn } from 'node:child_process'
import type { SpawnOptions } from 'node:child_process'

/** Wall-clock ceiling for one PowerShell helper run. */
const PIN_TIMEOUT_MS = 5_000

/** Hide the console window of the Windows helper process (CREATE_NO_WINDOW). */
const CREATE_NO_WINDOW = 0x08000000

/**
 * Spawn options plus the Windows creation flag. Node 24 accepts the extra
 * field but its bundled types omit it; `windowsHide` remains the windowless
 * switch.
 */
type WindowlessSpawnOptions = SpawnOptions & { readonly creationflags?: number }

/** Outcome of one foreground-window pin request. */
export type WindowPinResult =
  | { readonly ok: true; readonly pinned: boolean; readonly title: string }
  | {
    readonly ok: false
    readonly reason: 'unsupported' | 'no-window' | 'title-mismatch' | 'os-error'
    readonly error: string
  }

/** Captured result of one PowerShell process run. */
export interface PowerShellResult {
  /** Process exit code; 124 means the helper timed out. */
  readonly code: number
  /** Standard output, expected to end with one JSON object. */
  readonly stdout: string
  /** Standard error text, used when the helper fails before printing JSON. */
  readonly stderr: string
}

/** Injectable platform and process runner used by tests. */
export interface WindowPinOptions {
  /** Platform override; defaults to the running Host platform. */
  readonly platform?: NodeJS.Platform
  /** Page title the foreground window must contain; empty skips the check. */
  readonly expectedTitle?: string
  /** Process runner override; defaults to spawning Windows PowerShell. */
  readonly run?: (script: string, timeoutMs: number) => Promise<PowerShellResult>
}

/**
 * Build the PowerShell script that toggles the foreground window's topmost
 * state. The foreground window title must contain the page title when one is
 * supplied, so a focus change between the click and the request cannot pin an
 * unrelated window. The result is one compact JSON line.
 * @param pinned - desired always-on-top state.
 * @param expectedTitle - popout page title, or empty to skip the title check.
 * @returns the PowerShell source passed to `-EncodedCommand`.
 */
export function windowPinScript(pinned: boolean, expectedTitle: string): string {
  const expected = Buffer.from(expectedTitle, 'utf8').toString('base64')
  const target = pinned ? '[IntPtr](-1)' : '[IntPtr](-2)'
  return [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'try {',
    '  Add-Type -TypeDefinition @\'',
    'using System;',
    'using System.Runtime.InteropServices;',
    'using System.Text;',
    'public static class PurWindowTopmost {',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);',
    '  [DllImport("user32.dll", SetLastError = true)] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);',
    '  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)] private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);',
    '  [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)] private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);',
    '  public static long ExStyle(IntPtr hWnd) {',
    '    return IntPtr.Size == 8 ? GetWindowLongPtr64(hWnd, -20).ToInt64() : (long)GetWindowLong32(hWnd, -20);',
    '  }',
    '}',
    '\'@',
    `  $expected = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${expected}'))`,
    '  $handle = [PurWindowTopmost]::GetForegroundWindow()',
    '  if ($handle -eq [IntPtr]::Zero) {',
    "    @{ ok = $false; reason = 'no-window'; error = 'no foreground window' } | ConvertTo-Json -Compress",
    '    exit 1',
    '  }',
    '  $buffer = New-Object System.Text.StringBuilder 1024',
    '  [void][PurWindowTopmost]::GetWindowText($handle, $buffer, $buffer.Capacity)',
    '  $title = $buffer.ToString()',
    '  if ($expected.Length -gt 0 -and -not $title.Contains($expected)) {',
    "    @{ ok = $false; reason = 'title-mismatch'; error = ('foreground window title does not contain \"' + $expected + '\"') } | ConvertTo-Json -Compress",
    '    exit 1',
    '  }',
    `  $target = ${target}`,
    '  if (-not [PurWindowTopmost]::SetWindowPos($handle, $target, 0, 0, 0, 0, 0x0013)) {',
    '    $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()',
    "    @{ ok = $false; reason = 'os-error'; error = ('SetWindowPos failed (Win32 ' + $code + ')') } | ConvertTo-Json -Compress",
    '    exit 1',
    '  }',
    '  $style = [PurWindowTopmost]::ExStyle($handle)',
    '  $isPinned = (($style -band 0x8) -ne 0)',
    '  @{ ok = $true; pinned = $isPinned; title = $title } | ConvertTo-Json -Compress',
    '} catch {',
    "  @{ ok = $false; reason = 'os-error'; error = $_.Exception.Message } | ConvertTo-Json -Compress",
    '  exit 1',
    '}',
  ].join('\n')
}

/**
 * Parse the JSON object printed by the PowerShell helper. Unrelated lines are
 * ignored so a profile banner or a compiler warning cannot hide the result.
 * @param stdout - helper standard output.
 * @returns the structured result, or undefined when no valid result line exists.
 */
export function parseWindowPinOutput(stdout: string): WindowPinResult | undefined {
  const lines = stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    if (line === undefined) continue
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      continue
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) continue
    const record = value as Record<string, unknown>
    if (record['ok'] === true) {
      if (typeof record['pinned'] !== 'boolean') continue
      return {
        ok: true,
        pinned: record['pinned'],
        title: typeof record['title'] === 'string' ? record['title'] : '',
      }
    }
    if (record['ok'] === false) {
      const reason = record['reason']
      if (reason !== 'no-window' && reason !== 'title-mismatch' && reason !== 'os-error' && reason !== 'unsupported') continue
      return {
        ok: false,
        reason,
        error: typeof record['error'] === 'string' ? record['error'] : 'window pin failed',
      }
    }
  }
  return undefined
}

/**
 * Spawn Windows PowerShell with the encoded script and collect its output.
 * @param script - PowerShell source.
 * @param timeoutMs - wall-clock limit before the helper is killed.
 * @returns captured exit code and output.
 */
function runPowerShell(script: string, timeoutMs: number): Promise<PowerShellResult> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const options: WindowlessSpawnOptions = {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    creationflags: CREATE_NO_WINDOW,
  }
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-EncodedCommand',
      encoded,
    ], options)
    let stdout = ''
    let stderr = ''
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (result: PowerShellResult): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      resolve(result)
    }
    timer = setTimeout(() => {
      child.kill()
      finish({ code: 124, stdout, stderr: stderr === '' ? 'window pin helper timed out' : stderr })
    }, timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => { stdout += chunk })
    child.stderr?.on('data', (chunk: string) => { stderr += chunk })
    child.on('error', (error) => finish({ code: 1, stdout, stderr: error.message }))
    child.on('close', (code) => finish({ code: code ?? 1, stdout, stderr }))
  })
}

/**
 * Set or clear the always-on-top flag on the current foreground window.
 * @param pinned - true to pin the window above other windows, false to release it.
 * @param options - platform, expected title, and runner overrides for tests.
 * @returns the observed pinned state and foreground title, or a failure reason.
 */
export async function setForegroundWindowTopmost(pinned: boolean, options: WindowPinOptions = {}): Promise<WindowPinResult> {
  if ((options.platform ?? process.platform) !== 'win32') {
    return { ok: false, reason: 'unsupported', error: 'window pinning is only available on Windows' }
  }
  const script = windowPinScript(pinned, options.expectedTitle ?? '')
  const run = options.run ?? runPowerShell
  let result: PowerShellResult
  try {
    result = await run(script, PIN_TIMEOUT_MS)
  } catch (cause) {
    return { ok: false, reason: 'os-error', error: cause instanceof Error ? cause.message : String(cause) }
  }
  const parsed = parseWindowPinOutput(result.stdout)
  if (parsed !== undefined) return parsed
  const detail = result.stderr.trim() || result.stdout.trim() || `PowerShell exited with code ${result.code}`
  return { ok: false, reason: 'os-error', error: detail.slice(0, 400) }
}
