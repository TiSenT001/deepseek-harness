/**
 * Outbound HTTP(S) for remote canvas links: proxy discovery from the environment
 * or the Windows system proxy, a bounded redirect chain, and the Node built-in
 * client used when a proxy is in play. Environment variables win over the
 * system proxy; loopback targets never leave the machine.
 * @module dsh-obsidian-vault/vault/proxy-fetch
 */
import { spawn } from 'node:child_process'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { connect as tlsConnect } from 'node:tls'
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http'
import type { SpawnOptions } from 'node:child_process'
import type { Duplex } from 'node:stream'

/** Wall-clock ceiling for one remote fetch, redirects included. */
const DEFAULT_TIMEOUT_MS = 15_000

/** Redirect hops followed before a chain is abandoned. */
const DEFAULT_MAX_REDIRECTS = 4

/** How long a Windows system-proxy lookup is reused. */
const WINDOWS_PROXY_CACHE_MS = 60_000

/** Per-user Internet Settings key holding the system proxy. */
const REGISTRY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'

/** How long one `reg query` subprocess may take. */
const REGISTRY_TIMEOUT_MS = 3_000

/** Hide the console window of a Windows child process (CREATE_NO_WINDOW). */
const CREATE_NO_WINDOW = 0x08000000

/**
 * Spawn options plus the Windows creation flag. Node 24 accepts the extra
 * field but its bundled types omit it; `windowsHide` remains the effective
 * windowless switch.
 */
type WindowlessSpawnOptions = SpawnOptions & { readonly creationflags?: number }

/** A resolved HTTP proxy endpoint. */
export interface ProxyEndpoint {
  /** Proxy origin, without credentials. */
  readonly url: URL
  /** `Proxy-Authorization` header value when the proxy URL named credentials. */
  readonly authorization?: string
}

/** Windows per-user proxy settings read from the registry. */
export interface WindowsSystemProxy {
  /** Whether the system proxy is enabled. */
  readonly enabled: boolean
  /** Raw `ProxyServer` value, either one host or per-scheme entries. */
  readonly server: string
  /** Raw `ProxyOverride` bypass list. */
  readonly bypass: string
}

/** Platform facts used to discover an outbound proxy; injectable for tests. */
export interface ProxyRuntime {
  /** Environment variables to read proxy settings from. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** Platform name; `win32` also reads the system proxy when the environment names none. */
  readonly platform: NodeJS.Platform
  /** Read the current Windows system proxy settings. */
  readonly systemProxy: () => Promise<WindowsSystemProxy | undefined>
}

/** One bounded redirect-following fetch. */
export interface RemoteFetchOptions {
  /** Request headers, without `Host` or proxy headers. */
  readonly headers?: Readonly<Record<string, string>>
  /** Largest accepted body in bytes; a larger response resolves to undefined. */
  readonly maxBytes: number
  /** Time limit in milliseconds for the whole redirect chain. Defaults to 15000. */
  readonly timeoutMs?: number
  /** Redirect hops allowed. Defaults to 4. */
  readonly maxRedirects?: number
  /** Reject a URL before it is requested, including every redirect target. */
  readonly acceptUrl?: (url: string) => boolean
  /** Proxy discovery override. */
  readonly runtime?: ProxyRuntime
  /** Extra TLS trust anchors for CONNECT tunnels. */
  readonly tlsCa?: string | Buffer
}

/** A completed 2xx response after redirects. */
export interface RemoteResponse {
  /** Final URL after redirects. */
  readonly url: string
  /** HTTP status of the final response. */
  readonly status: number
  /** Lower-case media type without parameters. */
  readonly contentType: string
  /** Response body bytes. */
  readonly bytes: Uint8Array
}

/** One response from a single hop, before redirect handling. */
interface HopResult {
  readonly status: number
  readonly location?: string
  readonly contentType: string
  readonly bytes: Uint8Array
}

/** Default discovery: the process environment, then the Windows registry. */
const DEFAULT_RUNTIME: ProxyRuntime = {
  get env() {
    return process.env
  },
  get platform() {
    return process.platform
  },
  systemProxy: () => readWindowsSystemProxyCached(),
}

/** Cached Windows proxy lookup: `undefined` means no usable registry settings. */
let windowsProxyCache: { readonly at: number; readonly value: WindowsSystemProxy | undefined } | undefined

/**
 * Parse a proxy URL, with or without a scheme. Credentials become a Basic
 * `Proxy-Authorization` header.
 * @param raw - proxy URL or `host:port` text.
 * @returns the endpoint, or undefined for an unsupported or malformed value.
 */
export function parseProxyUrl(raw: string): ProxyEndpoint | undefined {
  const text = raw.trim()
  if (text === '') return undefined
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (url.hostname === '') return undefined
  let authorization: string | undefined
  if (url.username !== '' || url.password !== '') {
    const user = decodePercent(url.username)
    const password = decodePercent(url.password)
    authorization = `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`
  }
  return {
    url: new URL(`${url.protocol}//${url.host}/`),
    ...(authorization === undefined ? {} : { authorization }),
  }
}

/**
 * Pick the proxy for one scheme from a Windows `ProxyServer` value, which is
 * either a single host or `scheme=host:port` entries separated by semicolons.
 * @param server - raw `ProxyServer` value.
 * @param protocol - target URL scheme.
 * @returns the endpoint, or undefined when that scheme has no HTTP proxy.
 */
export function parseWindowsProxyServer(server: string, protocol: 'http:' | 'https:'): ProxyEndpoint | undefined {
  const scheme = protocol === 'https:' ? 'https' : 'http'
  let fallback: string | undefined
  let chosen: string | undefined
  for (const part of server.split(';')) {
    const entry = part.trim()
    if (entry === '') continue
    const equals = entry.indexOf('=')
    if (equals < 0) {
      if (fallback === undefined) fallback = entry
      continue
    }
    const key = entry.slice(0, equals).trim().toLowerCase()
    if (key === scheme && chosen === undefined) chosen = entry.slice(equals + 1).trim()
  }
  return parseProxyUrl(chosen ?? fallback ?? '')
}

/**
 * Tell whether a target must bypass the proxy: loopback always does, and the
 * `NO_PROXY`/`ProxyOverride` patterns cover `*`, `<local>`, bare hosts, domain
 * suffixes, wildcards and optional ports.
 * @param target - absolute target URL.
 * @param noProxy - comma, semicolon or whitespace separated bypass list.
 * @param options - set `loopback: false` to rely on the list alone.
 * @returns true when the request must go direct.
 */
export function bypassesProxy(target: URL, noProxy: string, options: { readonly loopback?: boolean } = {}): boolean {
  const host = bareHost(target.hostname)
  if (options.loopback !== false && isLoopbackHost(host)) return true
  if (noProxy.trim() === '') return false
  const targetPort = target.port !== '' ? target.port : target.protocol === 'https:' ? '443' : '80'
  for (const raw of noProxy.split(/[,\s;]+/)) {
    const entry = raw.trim().toLowerCase()
    if (entry === '') continue
    if (entry === '*') return true
    if (entry === '<local>') {
      if (!host.includes('.') && isIP(host) === 0) return true
      continue
    }
    let value = entry.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/\/.*$/, '')
    let port: string | undefined
    if (value.startsWith('[')) {
      const close = value.indexOf(']')
      if (close > 0) {
        const rest = value.slice(close + 1)
        if (rest.startsWith(':')) port = rest.slice(1)
        value = value.slice(1, close)
      }
    } else {
      const colon = value.indexOf(':')
      if (colon > 0 && value.indexOf(':', colon + 1) < 0) {
        port = value.slice(colon + 1)
        value = value.slice(0, colon)
      }
    }
    if (port !== undefined && port !== '' && port !== targetPort) continue
    value = value.replace(/^\*\./, '').replace(/^\./, '')
    if (value === '') continue
    if (value.includes('*')) {
      const pattern = new RegExp(`^${value.split('*').map(escapeRegExp).join('.*')}$`)
      if (pattern.test(host)) return true
    } else if (host === value || host.endsWith(`.${value}`)) {
      return true
    }
  }
  return false
}

/**
 * Resolve the proxy for a target URL: scheme-specific environment variables
 * first, then the Windows system proxy when the environment names none.
 * @param target - absolute target URL.
 * @param runtime - discovery inputs; defaults to the process environment and registry.
 * @returns the proxy endpoint, or undefined for a direct request.
 */
export async function resolveProxy(target: URL, runtime: ProxyRuntime = DEFAULT_RUNTIME): Promise<ProxyEndpoint | undefined> {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return undefined
  const env = runtime.env
  const noProxy = envText(env, ['NO_PROXY', 'no_proxy']) ?? ''
  const rawProxy = envText(env, target.protocol === 'https:'
    ? ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']
    : ['HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'])
  if (rawProxy !== undefined) {
    // An environment proxy is authoritative for this scheme even when it is bypassed
    // or malformed; the system proxy is only consulted when the environment names none.
    if (bypassesProxy(target, noProxy)) return undefined
    return parseProxyUrl(rawProxy)
  }
  if (bypassesProxy(target, noProxy)) return undefined
  if (runtime.platform !== 'win32') return undefined
  const system = await runtime.systemProxy()
  if (system === undefined || !system.enabled) return undefined
  if (bypassesProxy(target, system.bypass)) return undefined
  return parseWindowsProxyServer(system.server, target.protocol)
}

/**
 * Read the Windows per-user proxy settings from the registry. The child process
 * is windowless so a lookup never flashes a console or steals focus.
 * @returns the settings, or undefined outside Windows or when the query fails.
 */
export async function readWindowsSystemProxy(): Promise<WindowsSystemProxy | undefined> {
  if (process.platform !== 'win32') return undefined
  try {
    const output = await queryRegistry()
    return parseRegistryOutput(output)
  } catch {
    return undefined
  }
}

/**
 * Read the Windows system proxy with a short cache, so repeated link imports do
 * not spawn a registry query each time.
 * @returns the cached or freshly read settings.
 */
export async function readWindowsSystemProxyCached(): Promise<WindowsSystemProxy | undefined> {
  const now = Date.now()
  if (windowsProxyCache !== undefined && now - windowsProxyCache.at < WINDOWS_PROXY_CACHE_MS) return windowsProxyCache.value
  const value = await readWindowsSystemProxy()
  windowsProxyCache = { at: Date.now(), value }
  return value
}

/**
 * Fetch a public HTTP(S) URL, following redirects and rejecting every hop the
 * caller does not accept. Uses the global `fetch` for direct requests and the
 * proxy tunnel or absolute-URI form when a proxy applies.
 * @param input - absolute HTTP(S) URL.
 * @param options - body limit, timeout, headers, redirect and proxy policy.
 * @returns the final 2xx response, or undefined for any failure.
 */
export async function fetchRemote(input: string, options: RemoteFetchOptions): Promise<RemoteResponse | undefined> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  const deadline = Date.now() + timeoutMs
  let current = input
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    let target: URL
    try {
      target = new URL(current)
    } catch {
      return undefined
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return undefined
    if (options.acceptUrl !== undefined && !options.acceptUrl(target.href)) return undefined
    const remaining = deadline - Date.now()
    if (remaining <= 0) return undefined
    const proxy = await resolveProxy(target, options.runtime ?? DEFAULT_RUNTIME)
    const result = proxy === undefined
      ? await fetchDirect(target, options, remaining)
      : await fetchThroughProxy(target, proxy, options, remaining)
    if (result === undefined) return undefined
    if (!isRedirect(result.status)) {
      if (result.status < 200 || result.status >= 300) return undefined
      return { url: target.href, status: result.status, contentType: result.contentType, bytes: result.bytes }
    }
    if (result.location === undefined || hop === maxRedirects) return undefined
    let next: URL
    try {
      next = new URL(result.location, target)
    } catch {
      return undefined
    }
    current = next.href
  }
  return undefined
}

/**
 * Fetch one hop without a proxy through the global `fetch`; redirects are
 * returned with their `Location` instead of followed.
 * @param target - target URL.
 * @param options - headers and body limit.
 * @param timeoutMs - remaining time budget.
 * @returns the hop result, or undefined on failure.
 */
async function fetchDirect(target: URL, options: RemoteFetchOptions, timeoutMs: number): Promise<HopResult | undefined> {
  try {
    const response = await fetch(target.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(1, timeoutMs)),
      headers: { ...(options.headers ?? {}) },
    })
    const status = response.status
    const location = response.headers.get('location') ?? undefined
    if (isRedirect(status)) {
      void response.body?.cancel().catch(() => undefined)
      return { status, ...(location === undefined ? {} : { location }), contentType: '', bytes: new Uint8Array(0) }
    }
    if (status < 200 || status >= 300) {
      void response.body?.cancel().catch(() => undefined)
      return undefined
    }
    const contentType = mediaTypeOf(response.headers.get('content-type'))
    const declared = Number(response.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > options.maxBytes) {
      void response.body?.cancel().catch(() => undefined)
      return undefined
    }
    const bytes = await readFetchBody(response, options.maxBytes)
    if (bytes === undefined || bytes.length === 0) return undefined
    return { status, contentType, bytes }
  } catch {
    return undefined
  }
}

/**
 * Read a `fetch` body incrementally, stopping as soon as it passes the limit.
 * @param response - the fetch response.
 * @param maxBytes - largest accepted body.
 * @returns the bytes, or undefined when oversized or unreadable.
 */
async function readFetchBody(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  if (response.body === null) return new Uint8Array(0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      total += next.value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return undefined
      }
      chunks.push(next.value)
    }
  } catch {
    return undefined
  }
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

/**
 * Fetch one hop through an HTTP proxy: absolute-URI requests for plain HTTP
 * targets, and a CONNECT tunnel followed by TLS for HTTPS targets. Redirects
 * are returned with their `Location` instead of followed.
 * @param target - target URL.
 * @param proxy - proxy endpoint.
 * @param options - headers and body limit.
 * @param timeoutMs - remaining time budget.
 * @returns the hop result, or undefined on failure.
 */
async function fetchThroughProxy(target: URL, proxy: ProxyEndpoint, options: RemoteFetchOptions, timeoutMs: number): Promise<HopResult | undefined> {
  return new Promise<HopResult | undefined>((resolve) => {
    let settled = false
    let active: ClientRequest | undefined
    const sockets = new Set<Duplex>()
    const finish = (result: HopResult | undefined): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      active?.destroy()
      for (const socket of sockets) socket.destroy()
      resolve(result)
    }
    const timer = setTimeout(() => finish(undefined), Math.max(1, timeoutMs))
    const baseHeaders: Record<string, string> = { ...(options.headers ?? {}) }
    const onResponse = (res: IncomingMessage): void => readNodeResponse(res, options.maxBytes, finish)

    if (target.protocol !== 'https:') {
      const headers: Record<string, string> = { ...baseHeaders, Host: target.host }
      if (proxy.authorization !== undefined) headers['Proxy-Authorization'] = proxy.authorization
      const request = proxyRequest(proxy, { method: 'GET', path: target.href, headers, agent: false }, onResponse)
      active = request
      request.on('error', () => finish(undefined))
      request.end()
      return
    }

    const targetPort = target.port === '' ? 443 : Number(target.port)
    const authority = `${target.hostname}:${targetPort}`
    const connectHeaders: Record<string, string> = { Host: authority }
    if (proxy.authorization !== undefined) connectHeaders['Proxy-Authorization'] = proxy.authorization
    const connect = proxyRequest(proxy, { method: 'CONNECT', path: authority, headers: connectHeaders, agent: false })
    active = connect
    connect.on('connect', (res: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (settled) {
        socket.destroy()
        return
      }
      if (res.statusCode !== 200) {
        socket.destroy()
        finish(undefined)
        return
      }
      sockets.add(socket)
      if (head.length > 0) socket.unshift(head)
      const host = bareHost(target.hostname)
      const tlsSocket = tlsConnect({
        socket,
        ...(isIP(host) === 0 ? { servername: host } : {}),
        ...(options.tlsCa === undefined ? {} : { ca: options.tlsCa }),
      })
      sockets.add(tlsSocket)
      tlsSocket.on('error', () => finish(undefined))
      tlsSocket.once('secureConnect', () => {
        if (settled) {
          tlsSocket.destroy()
          return
        }
        const headers: Record<string, string> = { ...baseHeaders, Host: target.host }
        const request = httpRequest({
          host,
          port: targetPort,
          method: 'GET',
          path: `${target.pathname}${target.search}`,
          headers,
          createConnection: () => tlsSocket,
        }, onResponse)
        active = request
        request.on('error', () => finish(undefined))
        request.end()
      })
    })
    connect.on('response', (res: IncomingMessage) => {
      res.resume()
      finish(undefined)
    })
    connect.on('error', () => finish(undefined))
    connect.end()
  })
}

/**
 * Collect a Node response under a size ceiling and hand the hop result to the
 * caller. Redirects are not followed here.
 * @param res - incoming response.
 * @param maxBytes - largest accepted body.
 * @param finish - settlement callback.
 */
function readNodeResponse(res: IncomingMessage, maxBytes: number, finish: (result: HopResult | undefined) => void): void {
  const status = res.statusCode ?? 0
  const location = headerText(res.headers.location)
  if (isRedirect(status)) {
    res.resume()
    finish({ status, ...(location === undefined ? {} : { location }), contentType: '', bytes: new Uint8Array(0) })
    return
  }
  if (status < 200 || status >= 300) {
    res.resume()
    finish(undefined)
    return
  }
  const contentType = mediaTypeOf(headerText(res.headers['content-type']))
  const declared = Number(headerText(res.headers['content-length']) ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) {
    res.destroy()
    finish(undefined)
    return
  }
  const chunks: Buffer[] = []
  let total = 0
  res.on('data', (chunk: Buffer) => {
    total += chunk.length
    if (total > maxBytes) {
      res.destroy()
      finish(undefined)
      return
    }
    chunks.push(chunk)
  })
  res.on('end', () => {
    if (total === 0) {
      finish(undefined)
      return
    }
    finish({ status, contentType, bytes: new Uint8Array(Buffer.concat(chunks, total)) })
  })
  res.on('error', () => finish(undefined))
  res.on('aborted', () => finish(undefined))
}

/**
 * Send one request to the proxy itself, as HTTP or HTTPS depending on the
 * proxy URL scheme.
 * @param proxy - proxy endpoint.
 * @param options - request fields without the proxy authority.
 * @param callback - response handler.
 * @returns the client request.
 */
function proxyRequest(
  proxy: ProxyEndpoint,
  options: Omit<RequestOptions, 'protocol' | 'hostname' | 'port'>,
  callback?: (res: IncomingMessage) => void,
): ClientRequest {
  const port = proxy.url.port === '' ? (proxy.url.protocol === 'https:' ? 443 : 80) : Number(proxy.url.port)
  const requestOptions: RequestOptions = {
    ...options,
    protocol: proxy.url.protocol,
    hostname: bareHost(proxy.url.hostname),
    port,
  }
  return proxy.url.protocol === 'https:' ? httpsRequest(requestOptions, callback) : httpRequest(requestOptions, callback)
}

/**
 * Run `reg query` for the Internet Settings key and return its output.
 * @returns the raw registry text.
 */
function queryRegistry(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const executable = process.env.SystemRoot === undefined ? 'reg.exe' : join(process.env.SystemRoot, 'System32', 'reg.exe')
    const options: WindowlessSpawnOptions = {
      windowsHide: true,
      creationflags: CREATE_NO_WINDOW,
      stdio: ['ignore', 'pipe', 'ignore'],
    }
    const child = spawn(executable, ['query', REGISTRY_KEY], options)
    let output = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('reg query timed out'))
    }, REGISTRY_TIMEOUT_MS)
    const stdout = child.stdout
    if (stdout !== null) {
      stdout.setEncoding('utf8')
      stdout.on('data', (chunk: string) => {
        output += chunk
      })
    }
    child.on('error', (error: Error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code: number | null) => {
      clearTimeout(timer)
      if (code === 0) resolve(output)
      else reject(new Error(`reg query exited with ${String(code)}`))
    })
  })
}

/**
 * Read `ProxyEnable`, `ProxyServer` and `ProxyOverride` out of `reg query` output.
 * @param output - registry text.
 * @returns the settings, or undefined when the values are incomplete.
 */
function parseRegistryOutput(output: string): WindowsSystemProxy | undefined {
  let enabled: boolean | undefined
  let server = ''
  let bypass = ''
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s+(\S+)\s+(REG_[A-Z_]+)\s+(.*)$/.exec(line)
    if (match === null) continue
    const name = match[1]
    const value = (match[3] ?? '').trim()
    if (name === 'ProxyEnable') enabled = parseDword(value) === 1
    else if (name === 'ProxyServer') server = value
    else if (name === 'ProxyOverride') bypass = value
  }
  if (enabled === undefined || server === '') return undefined
  return { enabled, server, bypass }
}

/**
 * Parse a `REG_DWORD` value written as hex or decimal.
 * @param value - registry value text.
 * @returns the number, or undefined when it is not numeric.
 */
function parseDword(value: string): number | undefined {
  const parsed = /^0x[0-9a-f]+$/i.test(value) ? Number.parseInt(value.slice(2), 16) : Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * First non-empty value among the given environment variable names.
 * @param env - environment variables.
 * @param names - candidate names in precedence order.
 * @returns the trimmed value, or undefined.
 */
function envText(env: Readonly<Record<string, string | undefined>>, names: readonly string[]): string | undefined {
  for (const name of names) {
    const value = env[name]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return undefined
}

/**
 * Normalize a header value that Node may deliver as an array.
 * @param value - raw header value.
 * @returns the first value, or undefined.
 */
function headerText(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Extract the lower-case media type from a `Content-Type` header.
 * @param value - raw header value.
 * @returns the media type without parameters, or an empty string.
 */
function mediaTypeOf(value: string | null | undefined): string {
  const first = (value ?? '').split(';')[0]
  return first?.trim().toLowerCase() ?? ''
}

/**
 * Strip the brackets a URL hostname keeps around an IPv6 literal.
 * @param host - URL hostname.
 * @returns the bare host.
 */
function bareHost(host: string): string {
  return host.replace(/^\[|\]$/g, '').toLowerCase()
}

/**
 * Decode a percent-encoded URL component, keeping the raw text when the
 * escapes are malformed.
 * @param value - encoded component.
 * @returns the decoded component.
 */
function decodePercent(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    // Keep the encoded credentials when they are not valid percent escapes.
    return value
  }
}

/**
 * Tell whether a host names this machine's loopback interface.
 * @param host - bare, lower-case host.
 * @returns true for loopback names and addresses.
 */
function isLoopbackHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host === '0.0.0.0') return true
  if (host.startsWith('127.') && isIP(host) === 4) return true
  return host.startsWith('::ffff:127.')
}

/**
 * Tell whether a status is a redirect this client follows.
 * @param status - HTTP status.
 * @returns true for 301, 302, 303, 307 and 308.
 */
function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}

/**
 * Escape a literal string for use inside a regular expression.
 * @param value - literal text.
 * @returns the escaped text.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
