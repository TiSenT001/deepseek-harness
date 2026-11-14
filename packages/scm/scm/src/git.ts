/** Git commands in a Session's directory, under its permissions and execution world. */

import type { Context } from '@deepseek-ai/cordis'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SubprocessCollectedOutputs } from '@deepseek-ai/dsh-subprocess'
import { deadline } from '@deepseek-ai/dsh-timeout'

/** Resolved Git executable and process limits. */
export interface GitConfig {
  /** Git executable name or absolute path. */
  readonly command: string
  /** Deadline in milliseconds for one command. */
  readonly timeoutMs: number
  /** Termination grace period in milliseconds for each process. */
  readonly graceMs: number
  /** Maximum captured bytes per output stream. */
  readonly maxOutputBytes: number
}

/** Complete output of one Git command that exited with an allowed code. */
export interface GitOutput {
  readonly stdout: string
  readonly stderr: string
  readonly code: number
}

/** Runs one Git subcommand; a code outside `allowExitCodes` throws. */
export type Git = (args: readonly string[], allowExitCodes?: readonly number[], stdin?: string) => Promise<GitOutput>

/** Thrown when a command prints more than `maxOutputBytes`. */
export class GitOutputTooLarge extends Error {
  override name = 'GitOutputTooLarge'
}

/**
 * Clear inherited repository selectors; disable prompts, optional index writes,
 * and lazy object fetches of missing objects.
 */
const GIT_ENV: NodeJS.ProcessEnv = {
  ...Object.fromEntries([
    'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
    'GIT_CEILING_DIRECTORIES', 'GIT_PREFIX', 'GIT_SHALLOW_FILE', 'GIT_GRAFT_FILE',
    'GIT_REPLACE_REF_BASE', 'GIT_ATTR_SOURCE',
  ].map(key => [key, undefined])),
  GIT_TERMINAL_PROMPT: '0',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_NO_LAZY_FETCH: '1',
  LC_ALL: 'C',
}

/** Arguments before every subcommand: no index refresh writes, hooks, or filesystem monitor. */
const GIT_PREFIX = ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'] as const

/**
 * Bind the Git runner to one Session and directory.
 * @param ctx - context that provides `subprocess`, `sandbox`, and `sandboxPolicy`.
 * @param config - executable and process limits.
 * @param session - Session whose sandbox policy and execution world apply.
 * @param directory - working directory of every command.
 * @param signal - cancellation of every command.
 * @returns the runner.
 */
export function gitIn(ctx: Context, config: GitConfig, session: Session, directory: string, signal: AbortSignal): Git {
  const policy = ctx.sandboxPolicy.resolve({ session })
  return (args, allowExitCodes = [0], stdin) => runGit(
    ctx, config, policy, directory, args, signal, allowExitCodes, GIT_PREFIX, GIT_ENV, stdin,
  )
}

/**
 * Bind the GitHub CLI runner to one Session and directory.
 * @param ctx - context that provides `subprocess`, `sandbox`, and `sandboxPolicy`.
 * @param config - executable and process limits; pass `command: 'gh'`.
 * @param session - Session whose sandbox policy and execution world apply.
 * @param directory - working directory of every command.
 * @param signal - cancellation of every command.
 * @returns the runner.
 */
export function ghIn(ctx: Context, config: GitConfig, session: Session, directory: string, signal: AbortSignal): Git {
  const policy = ctx.sandboxPolicy.resolve({ session })
  return (args, allowExitCodes = [0], stdin) => runGit(
    ctx,
    config,
    policy,
    directory,
    args,
    signal,
    allowExitCodes,
    [],
    { GH_PROMPT_DISABLED: '1', LC_ALL: 'C' },
    stdin,
  )
}

/**
 * Run one command and collect both bounded streams.
 * @param ctx - context owning the subprocess and sandbox providers.
 * @param config - executable and process limits.
 * @param policy - sandbox policy of the calling Session.
 * @param cwd - working directory.
 * @param args - arguments after the fixed prefix.
 * @param signal - cancellation of the command.
 * @param allowedExitCodes - exit codes that resolve instead of throwing.
 * @param prefix - arguments before every subcommand.
 * @param env - environment overlay; undefined values delete the variable.
 * @param stdin - text written to the child's standard input, for commands that read a secret from it.
 * @returns the captured output and exit code.
 */
async function runGit(
  ctx: Context,
  config: GitConfig,
  policy: SandboxExecutionPolicy,
  cwd: string,
  args: readonly string[],
  signal: AbortSignal,
  allowedExitCodes: readonly number[],
  prefix: readonly string[] = GIT_PREFIX,
  env: NodeJS.ProcessEnv = GIT_ENV,
  stdin?: string,
): Promise<GitOutput> {
  using timeout = deadline(signal, config.timeoutMs, 'SCM_GIT_TIMEOUT')
  const program = await ctx.subprocess.resolveExecutable(config.command, undefined, timeout.signal)
  const command = [program, ...prefix, ...args]
  const argv = policy.mode === 'danger-full-access'
    ? command
    : (await ctx.sandbox.confine(command, { ...policy, mode: policy.mode }, timeout.signal)).argv
  timeout.signal.throwIfAborted()
  const child = ctx.subprocess.spawn({
    argv,
    cwd,
    env,
    signal: timeout.signal,
    graceMs: config.graceMs,
    stdio: {
      stdin: stdin === undefined ? 'ignore' : 'pipe',
      stdout: { maxBytes: config.maxOutputBytes },
      stderr: { maxBytes: config.maxOutputBytes },
    },
  })
  if (stdin !== undefined) child.stdin?.end(stdin)
  try {
    const outcome = await child.done
    timeout.signal.throwIfAborted()
    const captured = child.collected as Required<SubprocessCollectedOutputs>
    const stdout = captured.stdout.readFrom(0)
    const stderr = captured.stderr.readFrom(0)
    if (outcome.exitCode === null || !allowedExitCodes.includes(outcome.exitCode)) {
      throw new Error(`${config.command} ${args[0] ?? ''} failed (${outcome.signal ?? outcome.exitCode}): ${firstLine(stderr.text)}`)
    }
    if (stdout.lossy) throw new GitOutputTooLarge('git output exceeds maxOutputBytes')
    return { stdout: stdout.text, stderr: stderr.text, code: outcome.exitCode }
  } finally {
    child.terminate()
    await child.waitForExit()
  }
}

/**
 * First non-empty diagnostic line of a stream.
 * @param text - captured stream text.
 * @returns the line, or a placeholder when the stream was empty.
 */
export function firstLine(text: string): string {
  return text.split(/\r?\n/).map(line => line.trim()).find(line => line.length > 0) ?? 'no diagnostic'
}
