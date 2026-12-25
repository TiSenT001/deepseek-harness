/**
 * Proxy-aware remote fetch: environment and Windows system-proxy discovery,
 * bypass rules, HTTP absolute-URI requests, CONNECT tunnels, redirects, size
 * limits and timeouts, exercised against a local fake proxy and target server.
 * @module dsh-obsidian-vault/tests/vault-proxy-fetch
 */
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  bypassesProxy,
  fetchRemote,
  parseProxyUrl,
  parseWindowsProxyServer,
  resolveProxy,
} from '../src/vault/proxy-fetch.ts'
import type { ProxyRuntime, WindowsSystemProxy } from '../src/vault/proxy-fetch.ts'
import { fetchRemoteImage, isPublicRemoteUrl } from '../src/vault/remote-image.ts'

/** Tiny JPEG prefix: enough for magic-byte sniffing, never decoded here. */
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])

/** Page whose Open Graph tag puts content first, like Pinterest's markup. */
const PAGE_HTML = '<!doctype html><html><head><meta content="http://cdn.example.test/pic.jpg" data-app="true" name="og:image" property="og:image"/></head><body>pin</body></html>'

/** One request observed by the fake proxy. */
interface ProxyRecord {
  readonly method: string
  readonly url: string
  readonly headers: IncomingHttpHeaders
}

/** Proxy runtime built from an explicit environment; no registry access. */
function envRuntime(env: Record<string, string | undefined>, platform: NodeJS.Platform = 'win32'): ProxyRuntime {
  return { env, platform, systemProxy: async () => undefined }
}

/** Runtime whose Windows system proxy is a fixed value. */
function windowsRuntime(settings: WindowsSystemProxy | undefined): { runtime: ProxyRuntime; calls: () => number } {
  let calls = 0
  return {
    runtime: {
      env: {},
      platform: 'win32',
      systemProxy: async () => {
        calls += 1
        return settings
      },
    },
    calls: () => calls,
  }
}

/** Target request paths observed by the test server. */
const targetRequests: string[] = []
/** Proxy requests observed by the fake proxy. */
let proxyRequests: ProxyRecord[] = []
let targetServer: Server
let proxyServer: Server
let targetPort = 0
let proxyPort = 0

/** Send an HTML response. */
function sendHtml(res: ServerResponse, html: string): void {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(html)
}

/** Send a redirect response. */
function sendRedirect(res: ServerResponse, location: string): void {
  res.writeHead(302, { location })
  res.end()
}

/** Route one target request. */
function handleTarget(req: IncomingMessage, res: ServerResponse): void {
  const path = req.url ?? '/'
  targetRequests.push(path)
  switch (path) {
    case '/page':
      sendHtml(res, PAGE_HTML)
      return
    case '/pic.jpg':
    case '/photo.jpg':
      res.writeHead(200, { 'content-type': 'image/jpeg' })
      res.end(JPEG_BYTES)
      return
    case '/octet':
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.end(JPEG_BYTES)
      return
    case '/fake-image':
      res.writeHead(200, { 'content-type': 'image/jpeg' })
      res.end('<html><body>not a picture</body></html>')
      return
    case '/plain':
      sendHtml(res, '<html><body>no picture here</body></html>')
      return
    case '/private-og':
      sendHtml(res, '<meta property="og:image" content="http://127.0.0.1/secret.jpg">')
      return
    case '/redirect':
      sendRedirect(res, 'http://other.example.test/page')
      return
    case '/redirect-relative':
      sendRedirect(res, '/page')
      return
    case '/redirect-private':
      sendRedirect(res, `http://127.0.0.1:${targetPort}/page`)
      return
    case '/loop':
      sendRedirect(res, '/loop')
      return
    case '/big':
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.end(Buffer.alloc(4096, 0x61))
      return
    case '/big-declared':
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': '4096' })
      res.end(Buffer.alloc(4096, 0x61))
      return
    case '/slow':
      setTimeout(() => {
        if (!res.destroyed) {
          res.writeHead(200, { 'content-type': 'text/plain' })
          res.end('late')
        }
      }, 250)
      return
    default:
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('missing')
  }
}

/** Forward one absolute-URI proxy request to the local target server. */
function forwardThroughProxy(req: IncomingMessage, res: ServerResponse): void {
  proxyRequests.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers })
  let target: URL
  try {
    target = new URL(req.url ?? '')
  } catch {
    res.writeHead(400)
    res.end('absolute URI required')
    return
  }
  const upstream = httpRequest({
    host: '127.0.0.1',
    port: targetPort,
    path: `${target.pathname}${target.search}`,
    method: req.method ?? 'GET',
    headers: { ...req.headers, host: target.host },
  }, (upstreamRes) => {
    const chunks: Buffer[] = []
    upstreamRes.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    upstreamRes.on('end', () => {
      if (res.destroyed) return
      const body = Buffer.concat(chunks)
      const headers: Record<string, string> = {}
      const contentType = upstreamRes.headers['content-type']
      if (contentType !== undefined) headers['content-type'] = contentType
      const location = upstreamRes.headers.location
      if (location !== undefined) headers.location = location
      if (upstreamRes.headers['content-length'] !== undefined) headers['content-length'] = String(body.length)
      res.writeHead(upstreamRes.statusCode ?? 502, headers)
      res.end(body)
    })
  })
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502)
    res.end()
  })
  upstream.end()
}

before(async () => {
  targetServer = createServer(handleTarget)
  await new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', resolve))
  targetPort = (targetServer.address() as AddressInfo).port

  proxyServer = createServer(forwardThroughProxy)
  // A CONNECT tunnel cannot complete a TLS handshake without a test
  // certificate; record the request, accept the tunnel and close it so the
  // client fails fast and the tunnel path is still exercised.
  proxyServer.on('connect', (req, socket) => {
    proxyRequests.push({ method: 'CONNECT', url: req.url ?? '', headers: req.headers })
    socket.on('error', () => undefined)
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    socket.on('data', () => {
      socket.destroy()
    })
    setTimeout(() => socket.destroy(), 100)
  })
  await new Promise<void>((resolve) => proxyServer.listen(0, '127.0.0.1', resolve))
  proxyPort = (proxyServer.address() as AddressInfo).port
})

after(async () => {
  targetServer.closeAllConnections()
  proxyServer.closeAllConnections()
  await Promise.all([
    new Promise<void>((resolve) => targetServer.close(() => resolve())),
    new Promise<void>((resolve) => proxyServer.close(() => resolve())),
  ])
})

beforeEach(() => {
  proxyRequests = []
  targetRequests.length = 0
})

test('proxy URLs parse credentials into a Basic authorization header', () => {
  const proxy = parseProxyUrl('http://user:p%40ss@127.0.0.1:7897')
  assert.ok(proxy !== undefined)
  assert.equal(proxy.url.href, 'http://127.0.0.1:7897/')
  assert.equal(proxy.authorization, `Basic ${Buffer.from('user:p@ss', 'utf8').toString('base64')}`)
  assert.equal(parseProxyUrl('127.0.0.1:7897')?.url.href, 'http://127.0.0.1:7897/')
  assert.equal(parseProxyUrl('socks5://127.0.0.1:1080'), undefined)
  assert.equal(parseProxyUrl(''), undefined)
})

test('environment proxies are chosen per scheme with upper-case precedence', async () => {
  const https = await resolveProxy(new URL('https://www.pinterest.com/pin/1/'), envRuntime({
    HTTPS_PROXY: ' http://secure-proxy:8080 ',
    https_proxy: 'http://lower-proxy:8080',
    ALL_PROXY: 'http://all-proxy:9000',
    HTTP_PROXY: 'http://plain-proxy:8000',
  }))
  assert.equal(https?.url.href, 'http://secure-proxy:8080/')

  const plain = await resolveProxy(new URL('http://example.com/page'), envRuntime({
    HTTP_PROXY: 'http://plain-proxy:8000',
    HTTPS_PROXY: 'http://secure-proxy:8080',
  }))
  assert.equal(plain?.url.href, 'http://plain-proxy:8000/')

  const all = await resolveProxy(new URL('https://example.com/page'), envRuntime({ ALL_PROXY: 'http://all-proxy:9000' }))
  assert.equal(all?.url.href, 'http://all-proxy:9000/')

  const lower = await resolveProxy(new URL('http://example.com/page'), envRuntime({ http_proxy: 'http://lower-proxy:8000' }))
  assert.equal(lower?.url.href, 'http://lower-proxy:8000/')

  const blank = await resolveProxy(new URL('http://example.com/page'), envRuntime({
    HTTP_PROXY: '   ',
    http_proxy: 'http://lower-proxy:8000',
  }))
  assert.equal(blank?.url.href, 'http://lower-proxy:8000/')

  // An environment proxy that is set but unsupported stays authoritative: the
  // system proxy is not consulted for that scheme.
  const w = windowsRuntime({ enabled: true, server: '127.0.0.1:7897', bypass: '' })
  const unsupported = await resolveProxy(new URL('https://example.com/page'), {
    ...w.runtime,
    env: { HTTPS_PROXY: 'socks5://127.0.0.1:1080' },
  })
  assert.equal(unsupported, undefined)
  assert.equal(w.calls(), 0)
})

test('NO_PROXY and loopback bypass matching', async () => {
  const target = (url: string): URL => new URL(url)
  assert.equal(bypassesProxy(target('http://127.0.0.1/x'), ''), true)
  assert.equal(bypassesProxy(target('http://localhost/x'), ''), true)
  assert.equal(bypassesProxy(target('http://[::1]/x'), ''), true)
  assert.equal(bypassesProxy(target('http://example.com/x'), ''), false)
  assert.equal(bypassesProxy(target('http://example.com/x'), '*'), true)
  assert.equal(bypassesProxy(target('http://example.com/x'), 'example.com'), true)
  assert.equal(bypassesProxy(target('http://api.example.com/x'), 'example.com'), true)
  assert.equal(bypassesProxy(target('http://api.example.com/x'), '.example.com'), true)
  assert.equal(bypassesProxy(target('http://api.example.com/x'), '*.example.com'), true)
  assert.equal(bypassesProxy(target('http://notexample.com/x'), 'example.com'), false)
  assert.equal(bypassesProxy(target('http://example.com/x'), 'EXAMPLE.COM'), true)
  assert.equal(bypassesProxy(target('https://example.com/x'), 'example.com:443'), true)
  assert.equal(bypassesProxy(target('https://example.com/x'), 'example.com:8080'), false)
  assert.equal(bypassesProxy(target('http://127.0.0.2/x'), '127.*'), true)
  assert.equal(bypassesProxy(target('http://192.168.1.20/x'), '192.168.*'), true)
  assert.equal(bypassesProxy(target('http://intranet/x'), '<local>'), true)
  assert.equal(bypassesProxy(target('http://intranet.local/x'), '<local>'), false)

  const runtime = envRuntime({ HTTPS_PROXY: 'http://proxy:8080', NO_PROXY: 'example.com, .internal.test' })
  assert.equal(await resolveProxy(new URL('https://api.example.com/x'), runtime), undefined)
  assert.equal(await resolveProxy(new URL('https://build.internal.test/x'), runtime), undefined)
  assert.equal((await resolveProxy(new URL('https://other.test/x'), runtime))?.url.href, 'http://proxy:8080/')
})

test('Windows system proxy is used when the environment names none', async () => {
  const { runtime, calls } = windowsRuntime({
    enabled: true,
    server: '127.0.0.1:7897',
    bypass: 'localhost;127.*;10.*;172.16.*;*.local;<local>',
  })
  assert.equal((await resolveProxy(new URL('https://www.pinterest.com/pin/1/'), runtime))?.url.href, 'http://127.0.0.1:7897/')
  assert.equal((await resolveProxy(new URL('http://example.com/page'), runtime))?.url.href, 'http://127.0.0.1:7897/')
  assert.equal(await resolveProxy(new URL('https://api.corp.local/page'), runtime), undefined)
  assert.equal(await resolveProxy(new URL('http://127.0.0.1:3000/page'), runtime), undefined)
  // Loopback is bypassed before the registry is read; the three non-loopback
  // targets each consult the runtime once.
  assert.equal(calls(), 3, 'non-loopback targets consult the runtime once each')

  const disabled = windowsRuntime({ enabled: false, server: '127.0.0.1:7897', bypass: '' })
  assert.equal(await resolveProxy(new URL('https://example.com/'), disabled.runtime), undefined)

  const linux: ProxyRuntime = {
    env: {},
    platform: 'linux',
    systemProxy: async () => {
      throw new Error('linux must not read the registry')
    },
  }
  assert.equal(await resolveProxy(new URL('https://example.com/'), linux), undefined)

  // The environment wins over the system proxy.
  const envWins = await resolveProxy(new URL('https://example.com/'), {
    ...runtime,
    env: { HTTPS_PROXY: 'http://env-proxy:7000' },
  })
  assert.equal(envWins?.url.href, 'http://env-proxy:7000/')

  // NO_PROXY also bypasses the system proxy when the environment names no proxy.
  const bypassed = await resolveProxy(new URL('https://example.com/'), {
    ...runtime,
    env: { NO_PROXY: 'example.com' },
  })
  assert.equal(bypassed, undefined)
})

test('Windows per-scheme ProxyServer entries select the matching proxy', () => {
  const server = 'http=127.0.0.1:8001;https=127.0.0.1:8002;socks=127.0.0.1:1080'
  assert.equal(parseWindowsProxyServer(server, 'http:')?.url.href, 'http://127.0.0.1:8001/')
  assert.equal(parseWindowsProxyServer(server, 'https:')?.url.href, 'http://127.0.0.1:8002/')
  assert.equal(parseWindowsProxyServer('socks=127.0.0.1:1080', 'https:'), undefined)
  assert.equal(parseWindowsProxyServer('127.0.0.1:7897', 'https:')?.url.href, 'http://127.0.0.1:7897/')
})

test('plain HTTP targets are proxied as absolute URIs', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const response = await fetchRemote('http://example.test/page', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl })
  assert.ok(response !== undefined)
  assert.equal(response.status, 200)
  assert.equal(response.url, 'http://example.test/page')
  assert.ok(response.contentType.startsWith('text/html'))
  assert.ok(new TextDecoder().decode(response.bytes).includes('og:image'))
  assert.equal(proxyRequests.length, 1)
  assert.equal(proxyRequests[0]?.method, 'GET')
  assert.equal(proxyRequests[0]?.url, 'http://example.test/page')
  assert.deepEqual(targetRequests, ['/page'])
})

test('loopback targets bypass a configured environment proxy', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const response = await fetchRemote(`http://127.0.0.1:${targetPort}/page`, { maxBytes: 1024 * 1024, runtime })
  assert.ok(response !== undefined)
  assert.deepEqual(targetRequests, ['/page'])
  assert.equal(proxyRequests.length, 0)
})

test('redirects are followed and every hop is revalidated', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const followed = await fetchRemote('http://example.test/redirect', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl })
  assert.ok(followed !== undefined)
  assert.equal(followed.url, 'http://other.example.test/page')
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://example.test/redirect', 'http://other.example.test/page'])

  proxyRequests = []
  const relative = await fetchRemote('http://example.test/redirect-relative', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl })
  assert.ok(relative !== undefined)
  assert.equal(relative.url, 'http://example.test/page')
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://example.test/redirect-relative', 'http://example.test/page'])

  proxyRequests = []
  const privateHop = await fetchRemote('http://example.test/redirect-private', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl })
  assert.equal(privateHop, undefined)
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://example.test/redirect-private'], 'the private redirect target must never be requested')

  proxyRequests = []
  const loop = await fetchRemote('http://example.test/loop', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl, maxRedirects: 2 })
  assert.equal(loop, undefined)
  assert.equal(proxyRequests.length, 3, 'initial request plus two redirect hops')

  // A direct loopback redirect chain stays direct and still resolves relative locations.
  proxyRequests = []
  targetRequests.length = 0
  const direct = await fetchRemote(`http://127.0.0.1:${targetPort}/redirect-relative`, { maxBytes: 1024 * 1024, runtime, timeoutMs: 5000 })
  assert.ok(direct !== undefined)
  assert.equal(direct.url, `http://127.0.0.1:${targetPort}/page`)
  assert.deepEqual(targetRequests, ['/redirect-relative', '/page'])
  assert.equal(proxyRequests.length, 0)
})

test('oversized bodies are rejected, including streamed ones', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  assert.equal(await fetchRemote('http://example.test/big', { maxBytes: 1024, runtime, acceptUrl: isPublicRemoteUrl }), undefined)
  assert.equal(await fetchRemote('http://example.test/big-declared', { maxBytes: 1024, runtime, acceptUrl: isPublicRemoteUrl }), undefined)
  assert.equal(await fetchRemote(`http://127.0.0.1:${targetPort}/big`, { maxBytes: 1024, runtime }), undefined)
  const fits = await fetchRemote('http://example.test/big', { maxBytes: 8192, runtime, acceptUrl: isPublicRemoteUrl })
  assert.equal(fits?.bytes.length, 4096)
})

test('slow responses time out', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const started = Date.now()
  const timedOut = await fetchRemote('http://example.test/slow', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl, timeoutMs: 80 })
  assert.equal(timedOut, undefined)
  assert.ok(Date.now() - started < 2000, 'the timeout must resolve promptly')
})

test('proxy credentials reach absolute-URI and CONNECT requests', async () => {
  const runtime = envRuntime({
    HTTP_PROXY: `http://user:pass@127.0.0.1:${proxyPort}`,
    HTTPS_PROXY: `http://user:pass@127.0.0.1:${proxyPort}`,
  })
  const expected = `Basic ${Buffer.from('user:pass', 'utf8').toString('base64')}`
  const plain = await fetchRemote('http://example.test/page', { maxBytes: 1024 * 1024, runtime, acceptUrl: isPublicRemoteUrl })
  assert.ok(plain !== undefined)
  assert.equal(proxyRequests[0]?.headers['proxy-authorization'], expected)
  assert.equal(proxyRequests[0]?.headers.host, 'example.test')

  proxyRequests = []
  const denied = await fetchRemote('https://secure.test/pin/1', { maxBytes: 1024 * 1024, runtime, timeoutMs: 3000 })
  assert.equal(denied, undefined, 'a closed tunnel yields no response')
  assert.equal(proxyRequests.length, 1)
  assert.equal(proxyRequests[0]?.method, 'CONNECT')
  assert.equal(proxyRequests[0]?.url, 'secure.test:443')
  assert.equal(proxyRequests[0]?.headers['proxy-authorization'], expected)

  proxyRequests = []
  const explicitPort = await fetchRemote('https://secure.test:8443/pin/1', { maxBytes: 1024 * 1024, runtime, timeoutMs: 3000 })
  assert.equal(explicitPort, undefined)
  assert.equal(proxyRequests[0]?.url, 'secure.test:8443')
})

test('fetchRemoteImage captures a page image and a direct image through the proxy', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const pageImage = await fetchRemoteImage('http://example.test/page', { runtime })
  assert.ok(pageImage !== undefined)
  assert.equal(pageImage.contentType, 'image/jpeg')
  assert.deepEqual([...pageImage.bytes], [...JPEG_BYTES])
  assert.equal(pageImage.name, 'pic.jpeg')
  assert.equal(pageImage.sourceUrl, 'http://cdn.example.test/pic.jpg')
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://example.test/page', 'http://cdn.example.test/pic.jpg'])

  proxyRequests = []
  const direct = await fetchRemoteImage('http://files.example.test/photo.jpg', { runtime })
  assert.ok(direct !== undefined)
  assert.equal(direct.contentType, 'image/jpeg')
  assert.equal(direct.name, 'photo.jpeg')
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://files.example.test/photo.jpg'])

  proxyRequests = []
  const redirect = await fetchRemoteImage('http://example.test/redirect', { runtime })
  assert.ok(redirect !== undefined)
  assert.equal(redirect.sourceUrl, 'http://cdn.example.test/pic.jpg')
  assert.deepEqual(proxyRequests.map((entry) => entry.url), [
    'http://example.test/redirect',
    'http://other.example.test/page',
    'http://cdn.example.test/pic.jpg',
  ])
})

test('fetchRemoteImage sniffs images, rejects markup and needs a public image', async () => {
  const runtime = envRuntime({ HTTP_PROXY: `http://127.0.0.1:${proxyPort}` })
  const plain = await fetchRemoteImage('http://example.test/plain', { runtime })
  assert.equal(plain, undefined)

  proxyRequests = []
  const privateOg = await fetchRemoteImage('http://example.test/private-og', { runtime })
  assert.equal(privateOg, undefined)
  assert.deepEqual(proxyRequests.map((entry) => entry.url), ['http://example.test/private-og'])

  proxyRequests = []
  const mislabelled = await fetchRemoteImage('http://example.test/octet', { runtime })
  assert.ok(mislabelled !== undefined)
  assert.equal(mislabelled.contentType, 'image/jpeg')
  assert.equal(mislabelled.name, 'octet.jpeg')

  proxyRequests = []
  const fake = await fetchRemoteImage('http://example.test/fake-image', { runtime })
  assert.equal(fake, undefined)

  assert.equal(await fetchRemoteImage('http://127.0.0.1/page', { runtime }), undefined)
})
