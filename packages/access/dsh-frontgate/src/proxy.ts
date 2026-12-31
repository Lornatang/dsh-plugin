import http from 'node:http'
import https from 'node:https'
import type { IncomingHttpHeaders, IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { clientIp, connectHost, rejectUpgrade, text } from './http.ts'
import type { LogSink } from './context.ts'

/** How long an exchanged harness cookie is reused. */
const HARNESS_COOKIE_TTL = 25 * 60 * 1000
/** Keep admission bounded before requests reach the agent's internal queue. */
const MAX_UPSTREAM_HTTP = 128
/** Stay below the DSH listener's default five-second keep-alive hint. */
const MAX_REUSE_IDLE_MS = 4000

const HOP_HEADERS = [
  'connection', 'keep-alive', 'proxy-connection', 'proxy-authenticate',
  'proxy-authorization', 'transfer-encoding', 'upgrade', 'te', 'trailer',
]
const REQUEST_DROP = new Set([
  ...HOP_HEADERS, 'host', 'origin', 'cookie', 'x-forwarded-for', 'x-forwarded-proto', 'x-forwarded-host',
])
const RESPONSE_DROP = new Set([...HOP_HEADERS, 'set-cookie'])

/** Connection can name additional hop-by-hop headers, regardless of case. */
function connectionHeaders(value: string | string[] | undefined): Set<string> {
  return new Set((Array.isArray(value) ? value.join(',') : value || '')
    .split(',').map((part) => part.trim().toLowerCase()).filter(Boolean))
}

function filterHeaders(headers: IncomingHttpHeaders, drop: ReadonlySet<string>): IncomingHttpHeaders {
  const connection = connectionHeaders(headers.connection)
  const filtered: IncomingHttpHeaders = {}
  for (const [key, value] of Object.entries(headers)) {
    if (!drop.has(key) && !connection.has(key)) filtered[key] = value
  }
  return filtered
}

/** Options needed to reach and describe the harness listener. */
export interface ProxyOptions {
  /** Origin of the harness listener, for example http://127.0.0.1:3080. */
  targetOrigin: string
  /** Protocol the gate serves to browsers. */
  publicProto: 'http' | 'https'
  /** Honour forwarded headers from a proxy in front of the gate. */
  trustProxy: boolean
  /** Maximum time spent exchanging a launch token, including connection time. */
  exchangeTimeoutMs: number
  upstreamHeaderTimeoutMs: number
  upstreamIdleTimeoutMs: number
  websocketHandshakeTimeoutMs: number
  upstreamCa?: Buffer
  upstreamServerName: string
  /** Absolute entry URL with the harness launch token attached. */
  launchUrl(baseUrl: string): URL
  log: LogSink
}

/** Proxy surface used by the request and upgrade handlers. */
export interface Proxy {
  harnessCookie(): Promise<string>
  forward(req: IncomingMessage, res: ServerResponse, cookie: string): void
  forwardUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, cookie: string): void
  destroy(): void
}

function sendUpstreamError(res: ServerResponse): void {
  if (res.headersSent) {
    res.destroy()
    return
  }
  text(res, 502, 'dsh-frontgate: upstream unreachable\n')
}

/** Keep the route family and operation, omitting IDs, query strings and arbitrary paths. */
function logRoute(url: string | undefined): string {
  return /^\/(?:api|sidebar\/api|plugins)\/[a-z][\w.-]{0,63}(?=[/?#]|$)/i.exec(url ?? '')?.[0] ?? '/*'
}

/** Build the proxy for one harness origin. */
export function createProxy(options: ProxyOptions): Proxy {
  const { targetOrigin, publicProto, trustProxy, exchangeTimeoutMs, upstreamHeaderTimeoutMs,
    upstreamIdleTimeoutMs, websocketHandshakeTimeoutMs, upstreamCa, upstreamServerName, launchUrl, log } = options
  const target = new URL(targetOrigin)
  const secureUpstream = target.protocol === 'https:'
  const transport = secureUpstream ? https : http
  const AgentClass = secureUpstream ? https.Agent : http.Agent
  const upstreamAgent = new AgentClass({ keepAlive: true, maxSockets: MAX_UPSTREAM_HTTP, keepAliveMsecs: 1000 })
  const reuseUntil = new WeakMap<Socket, number>()

  function trackIdle(response: http.IncomingMessage): void {
    const socket = response.socket
    const hint = /(?:^|,)\s*timeout\s*=\s*(\d+)\b/i.exec(String(response.headers['keep-alive'] ?? ''))
    const idleMs = hint ? Math.min(MAX_REUSE_IDLE_MS, Math.max(0, Number(hint[1]) - 1) * 1000) : MAX_REUSE_IDLE_MS
    response.once('end', () => reuseUntil.set(socket, performance.now() + idleMs))
  }

  // The gate and core share an event loop. After a stall, a request can run
  // before pending socket timeouts, so check idle age synchronously at checkout.
  function pooledAgent(): http.Agent {
    const now = performance.now()
    for (const sockets of Object.values(upstreamAgent.freeSockets)) {
      if (!sockets) continue
      for (const socket of [...sockets]) {
        if (now < (reuseUntil.get(socket) ?? 0)) continue
        socket.destroy()
        // Detach immediately, before the asynchronous close event.
        socket.emit('agentRemove')
      }
    }
    return upstreamAgent
  }

  const tlsOptions = secureUpstream
    ? { ...(upstreamCa ? { ca: upstreamCa } : {}), ...(upstreamServerName ? { servername: upstreamServerName } : {}) }
    : {}
  const upstreamAddress = {
    host: connectHost(target.hostname),
    port: Number(target.port) || (secureUpstream ? 443 : 80),
    ...tlsOptions,
  }
  const exchanges = new Set<http.ClientRequest>()
  let activeHttp = 0

  /** One GET / with the launch token; the response carries the harness cookie. */
  function exchangeHarnessCookie(): Promise<string> {
    const url = launchUrl(targetOrigin + '/')
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error: Error | undefined, cookie?: string): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        exchanges.delete(req)
        if (error) reject(error)
        else resolve(cookie!)
      }
      const req = transport.request({
        ...upstreamAddress,
        path: url.pathname + url.search,
        method: 'GET',
        headers: { host: target.host, accept: 'text/html' },
        agent: pooledAgent(),
      }, (res) => {
        trackIdle(res)
        res.resume()
        // Only a successful bootstrap may hand out a harness cookie: a 4xx/5xx
        // error or login page can still set one, and caching it would serve
        // that page's cookie to every later session for HARNESS_COOKIE_TTL.
        const status = res.statusCode ?? 0
        if (status < 200 || status >= 400) {
          finish(new Error('launch-token exchange returned ' + res.statusCode))
          return
        }
        const lines = res.headers['set-cookie'] || []
        const cookie = lines.map((line) => line.split(';')[0]).filter(Boolean).join('; ')
        if (!cookie) finish(new Error('launch-token exchange returned ' + res.statusCode + ' without set-cookie'))
        else finish(undefined, cookie)
      })
      const timer = setTimeout(() => req.destroy(new Error('launch-token exchange timed out')), exchangeTimeoutMs)
      exchanges.add(req)
      req.on('error', (err) => finish(err))
      req.end()
    })
  }

  // Harness launch cookie, exchanged server-side; the browser never sees it.
  let harnessCache = { value: '', at: 0 }
  let harnessInflight: Promise<string> | null = null

  function invalidateHarnessCookie(cookie: string): void {
    if (harnessCache.value === cookie) harnessCache = { value: '', at: 0 }
  }

  function harnessCookie(): Promise<string> {
    if (harnessCache.value && Date.now() - harnessCache.at < HARNESS_COOKIE_TTL) return Promise.resolve(harnessCache.value)
    if (harnessInflight) return harnessInflight
    // Start in a microtask so synchronous URL/request errors cannot leave a
    // rejected promise cached after its cleanup has already run.
    harnessInflight = Promise.resolve()
      .then(exchangeHarnessCookie)
      .then((cookie) => {
        harnessCache = { value: cookie, at: Date.now() }
        return cookie
      })
      .finally(() => {
        harnessInflight = null
      })
    return harnessInflight
  }

  function upstreamHeaders(req: IncomingMessage, cookie: string): OutgoingHttpHeaders {
    const out = filterHeaders(req.headers, REQUEST_DROP)
    out.host = target.host
    if (req.headers.origin !== undefined) out.origin = target.origin
    if (cookie) out.cookie = cookie
    out['x-forwarded-for'] = clientIp(req, trustProxy)
    out['x-forwarded-proto'] = publicProto
    out['x-forwarded-host'] = String(req.headers.host || '')
    return out
  }

  function rewriteLocation(value: string): string {
    const matchesOrigin = value.startsWith(targetOrigin)
    const path = matchesOrigin ? value.slice(targetOrigin.length) : value
    // Browsers resolve both slash forms as a new authority.
    if (path.startsWith('//') || path.startsWith('/\\')) return '/'
    if (!matchesOrigin) return value
    if (!path || path.startsWith('?') || path.startsWith('#')) return '/' + path
    // A matching prefix can still belong to a different authority.
    return path.startsWith('/') ? path : value
  }

  function forward(req: IncomingMessage, res: ServerResponse, cookie: string): void {
    if (activeHttp >= MAX_UPSTREAM_HTTP) {
      req.resume()
      text(res, 503, 'dsh-frontgate: upstream is busy\n', { 'retry-after': '1', connection: 'close' })
      return
    }
    activeHttp += 1
    res.once('close', () => { activeHttp -= 1 })
    const started = Date.now()
    let headerTimer: NodeJS.Timeout | undefined
    let idleTimer: NodeJS.Timeout | undefined
    let timedOut = false
    const clearTimers = (): void => {
      if (headerTimer) clearTimeout(headerTimer)
      if (idleTimer) clearTimeout(idleTimer)
      headerTimer = undefined
      idleTimer = undefined
    }
    const proxyReq = transport.request({
      agent: pooledAgent(),
      ...upstreamAddress,
      method: req.method,
      path: req.url,
      headers: upstreamHeaders(req, cookie),
    }, (proxyRes) => {
      trackIdle(proxyRes)
      if (headerTimer) clearTimeout(headerTimer)
      headerTimer = undefined
      if (res.destroyed) { proxyRes.destroy(); return }
      const headers = filterHeaders(proxyRes.headers, RESPONSE_DROP)
      // A browser must not reuse authenticated data after the gate session ends.
      headers['cache-control'] = 'private, no-store'
      if (headers.location !== undefined) headers.location = rewriteLocation(headers.location)
      const status = proxyRes.statusCode || 502
      if (status === 401) invalidateHarnessCookie(cookie)
      res.writeHead(status, headers)
      const armIdle = (): void => {
        if (idleTimer) clearTimeout(idleTimer)
        if (!upstreamIdleTimeoutMs) return
        idleTimer = setTimeout(() => {
          if (proxyRes.isPaused() || res.writableNeedDrain) { armIdle(); return }
          timedOut = true
          proxyRes.destroy(new Error('upstream response idle timeout'))
        }, upstreamIdleTimeoutMs)
      }
      proxyRes.on('data', armIdle)
      proxyRes.once('end', clearTimers)
      res.on('drain', armIdle)
      armIdle()
      proxyRes.pipe(res)
      proxyRes.on('error', () => { clearTimers(); res.destroy() })
      const elapsed = Date.now() - started
      if (status >= 400 || elapsed > 1000) {
        log.info(req.method + ' ' + logRoute(req.url) + ' ' + status + ' ' + elapsed + 'ms')
      }
    })
    if (upstreamHeaderTimeoutMs) {
      headerTimer = setTimeout(() => {
        timedOut = true
        proxyReq.destroy(new Error('upstream response headers timeout'))
      }, upstreamHeaderTimeoutMs)
    }
    proxyReq.on('error', (err: Error) => {
      clearTimers()
      if (res.destroyed) return
      const elapsed = Date.now() - started
      log.warn(`${new Date().toISOString()} upstream error: ${err.message} ` +
        `${req.method} ${logRoute(req.url)} ${elapsed}ms reused=${proxyReq.reusedSocket}`)
      if (timedOut && !res.headersSent) return text(res, 504, 'dsh-frontgate: upstream timeout\n')
      sendUpstreamError(res)
    })
    res.on('close', () => { clearTimers(); proxyReq.destroy() })
    req.pipe(proxyReq)
  }

  /** Parse and filter the handshake before splicing a successful upgrade. */
  function forwardUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, cookie: string): void {
    const requested = req.headers.upgrade
    if (typeof requested !== 'string' || !requested.trim()) {
      rejectUpgrade(socket, 400)
      return
    }
    const headers = upstreamHeaders(req, cookie)
    headers.connection = 'Upgrade'
    headers.upgrade = requested
    const proxyReq = transport.request({
      agent: false,
      ...upstreamAddress,
      method: req.method,
      path: req.url,
      headers,
      maxHeaderSize: 16384,
    })
    let backend: Duplex | undefined
    let finished = false
    const pending = head.length ? [head] : []
    let pendingBytes = head.length
    const onPendingData = (chunk: Buffer): void => {
      pendingBytes += chunk.length
      if (pendingBytes > 65536) { socket.destroy(); proxyReq.destroy(); return }
      pending.push(chunk)
    }
    const onPendingEnd = (): void => { socket.destroy(); proxyReq.destroy() }
    let connectTimer: NodeJS.Timeout | undefined = setTimeout(() => fail(502, 'connect timeout'), 10000)
    const handshakeTimeout = upstreamHeaderTimeoutMs
      ? Math.min(upstreamHeaderTimeoutMs, websocketHandshakeTimeoutMs) : websocketHandshakeTimeoutMs
    let headerTimer: NodeJS.Timeout | undefined = setTimeout(() => fail(504, 'response headers timeout'), handshakeTimeout)
    const clearTimers = (): void => {
      if (connectTimer) clearTimeout(connectTimer)
      if (headerTimer) clearTimeout(headerTimer)
      connectTimer = undefined
      headerTimer = undefined
    }
    const fail = (status: number, message?: string): void => {
      if (finished) return
      finished = true
      clearTimers()
      if (message) log.warn('websocket ' + String(req.url || '/').split('?')[0] + ': ' + message)
      rejectUpgrade(socket, status)
      proxyReq.destroy()
    }
    proxyReq.on('socket', (upstreamSocket) => {
      const connected = (): void => { if (connectTimer) clearTimeout(connectTimer); connectTimer = undefined }
      upstreamSocket.once(secureUpstream ? 'secureConnect' : 'connect', connected)
    })
    proxyReq.once('response', (response) => {
      if (response.statusCode === 401) invalidateHarnessCookie(cookie)
      const status = response.statusCode === 101 ? 502 : response.statusCode || 502
      response.destroy()
      fail(status)
    })
    proxyReq.once('upgrade', (response, upstreamSocket, responseHead) => {
      if (finished || socket.destroyed) { upstreamSocket.destroy(); return }
      const accepted = response.headers.upgrade
      const connection = connectionHeaders(response.headers.connection)
      if (typeof accepted !== 'string' || accepted.trim().toLowerCase() !== requested.trim().toLowerCase() || !connection.has('upgrade')) {
        upstreamSocket.destroy()
        fail(502, 'invalid upgrade response')
        return
      }
      finished = true
      clearTimers()
      backend = upstreamSocket
      socket.pause()
      socket.off('data', onPendingData)
      socket.off('end', onPendingEnd)
      const drop = new Set([...RESPONSE_DROP, 'content-length', ...connection])
      const lines = ['HTTP/1.1 101 Switching Protocols', 'Connection: Upgrade', 'Upgrade: ' + accepted]
      for (let i = 0; i + 1 < response.rawHeaders.length; i += 2) {
        const name = response.rawHeaders[i]!
        if (!drop.has(name.toLowerCase())) lines.push(name + ': ' + response.rawHeaders[i + 1]!)
      }
      socket.write(lines.join('\r\n') + '\r\n\r\n')
      if (responseHead.length) socket.write(responseHead)
      if (pendingBytes) backend.write(Buffer.concat(pending, pendingBytes))
      let backendEnded = false
      backend.once('end', () => { backendEnded = true })
      backend.on('error', () => socket.destroy())
      backend.on('close', () => { if (!backendEnded) socket.destroy() })
      backend.pipe(socket)
      socket.pipe(backend)
    })
    proxyReq.on('error', (err: Error) => {
      if (socket.destroyed) { finished = true; clearTimers(); return }
      fail(502, err.message)
    })
    socket.on('error', () => { proxyReq.destroy(); backend?.destroy() })
    socket.once('close', () => {
      clearTimers()
      if (backend) backend.destroy()
      else proxyReq.destroy()
    })
    // Read and bound early frames while the upstream handshake is pending.
    // A paused socket would otherwise hide a client's FIN indefinitely.
    socket.on('data', onPendingData)
    socket.once('end', onPendingEnd)
    socket.resume()
    proxyReq.end()
  }

  return {
    harnessCookie,
    forward,
    forwardUpgrade,
    destroy: () => {
      for (const request of exchanges) request.destroy(new Error('proxy stopped'))
      upstreamAgent.destroy()
    },
  }
}
