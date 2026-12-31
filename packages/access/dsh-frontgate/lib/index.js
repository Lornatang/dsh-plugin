// src/index.ts
import http2 from "node:http";
import https2 from "node:https";
import { randomBytes as randomBytes3 } from "node:crypto";
import { readFileSync as readFileSync2 } from "node:fs";

// src/config.ts
import z from "@deepseek-ai/schemastery";
var DEFAULTS = {
  listenHost: "127.0.0.1",
  listenPort: 3090,
  sessionDays: 7,
  title: "DeepSeek Harness",
  password: "",
  passwordHash: "",
  tlsCertFile: "",
  tlsKeyFile: "",
  publicOrigin: "",
  trustProxy: false,
  maxAttempts: 5,
  lockMinutes: 5,
  exchangeTimeoutMs: 5e3,
  maxConnectionsPerPeer: 64,
  maxPendingLoginsPerIp: 4,
  maxHttpRequestsPerSession: 32,
  upstreamHeaderTimeoutMs: 0,
  upstreamIdleTimeoutMs: 0,
  websocketHandshakeTimeoutMs: 1e4,
  upstreamCaFile: "",
  upstreamServerName: ""
};
var Config = z.object({
  listenHost: z.string().default(DEFAULTS.listenHost),
  listenPort: z.natural().max(65535).default(DEFAULTS.listenPort),
  sessionDays: z.natural().min(1).max(365).default(DEFAULTS.sessionDays),
  title: z.string().default(DEFAULTS.title),
  password: z.string().default(DEFAULTS.password),
  passwordHash: z.string().default(DEFAULTS.passwordHash),
  tlsCertFile: z.string().default(DEFAULTS.tlsCertFile),
  tlsKeyFile: z.string().default(DEFAULTS.tlsKeyFile),
  publicOrigin: z.string().default(DEFAULTS.publicOrigin),
  trustProxy: z.boolean().default(DEFAULTS.trustProxy),
  maxAttempts: z.natural().min(1).max(50).default(DEFAULTS.maxAttempts),
  lockMinutes: z.natural().min(1).max(1440).default(DEFAULTS.lockMinutes),
  exchangeTimeoutMs: z.natural().min(100).max(6e4).default(DEFAULTS.exchangeTimeoutMs),
  maxConnectionsPerPeer: z.natural().max(1024).default(DEFAULTS.maxConnectionsPerPeer),
  maxPendingLoginsPerIp: z.natural().min(1).max(128).default(DEFAULTS.maxPendingLoginsPerIp),
  maxHttpRequestsPerSession: z.natural().min(1).max(128).default(DEFAULTS.maxHttpRequestsPerSession),
  upstreamHeaderTimeoutMs: z.natural().max(36e5).default(DEFAULTS.upstreamHeaderTimeoutMs),
  upstreamIdleTimeoutMs: z.natural().max(36e5).default(DEFAULTS.upstreamIdleTimeoutMs),
  websocketHandshakeTimeoutMs: z.natural().min(100).max(36e5).default(DEFAULTS.websocketHandshakeTimeoutMs),
  upstreamCaFile: z.string().default(DEFAULTS.upstreamCaFile),
  upstreamServerName: z.string().default(DEFAULTS.upstreamServerName)
});

// src/auth.ts
import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
var COOKIE = "dsh_gate";
var TOKEN_VERSION = "v2";
var LEGACY_TOKEN_VERSION = "v1";
var isLegacyToken = (token) => token.startsWith(LEGACY_TOKEN_VERSION + ".");
var MAX_TOKEN_LENGTH = 256;
var MIN_PASSWORD_LENGTH = 12;
var SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, keylen: 32 });
var PASSWORD_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
var HASH_RE = /^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]{32,64}\$[0-9a-f]{32,128}$/;
var scryptMaxmem = (N, r) => Math.max(64 * 1024 * 1024, 256 * N * r);
var MAX_SCRYPT_WORK = 512 * 1024 * 1024;
function assertStrongPassword(password, source) {
  const length = [...String(password)].length;
  if (length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      "dsh-frontgate: " + source + " must be at least " + MIN_PASSWORD_LENGTH + " characters; got " + length
    );
  }
  return String(password);
}
function hashPassword(password, params = {}) {
  const { N = SCRYPT.N, r = SCRYPT.r, p = SCRYPT.p, keylen = SCRYPT.keylen } = params;
  const salt = randomBytes(16);
  const key = scryptSync(String(password), salt, keylen, { N, r, p, maxmem: scryptMaxmem(N, r) });
  return "scrypt$" + N + "$" + r + "$" + p + "$" + salt.toString("hex") + "$" + key.toString("hex");
}
function scryptAsync(password, salt, keylen, params) {
  return new Promise((resolve) => {
    scrypt(
      password,
      salt,
      keylen,
      { ...params, maxmem: scryptMaxmem(params.N, params.r) },
      (err, key) => resolve(err ? void 0 : key)
    );
  });
}
function parseStored(stored) {
  if (typeof stored !== "string") return void 0;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return void 0;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || N < 1024 || N > 1048576 || (N & N - 1) !== 0) return void 0;
  if (!Number.isInteger(r) || r < 1 || r > 32) return void 0;
  if (!Number.isInteger(p) || p < 1 || p > 4) return void 0;
  if (128 * N * r * p > MAX_SCRYPT_WORK) return void 0;
  let salt;
  let want;
  try {
    salt = Buffer.from(parts[4], "hex");
    want = Buffer.from(parts[5], "hex");
  } catch {
    return void 0;
  }
  if (salt.length < 8 || salt.length > 32 || want.length < 16 || want.length > 64) return void 0;
  return { N, r, p, salt, want };
}
function validPasswordHash(value) {
  return typeof value === "string" && HASH_RE.test(value) && parseStored(value) !== void 0;
}
async function verifyPassword(password, stored) {
  const parsed = parseStored(stored);
  if (!parsed) return false;
  const { N, r, p, salt, want } = parsed;
  const got = await scryptAsync(String(password), salt, want.length, { N, r, p });
  return got !== void 0 && got.length === want.length && timingSafeEqual(got, want);
}
function verifyPasswordSync(password, stored) {
  const parsed = parseStored(stored);
  if (!parsed) return false;
  const { N, r, p, salt, want } = parsed;
  try {
    const got = scryptSync(String(password), salt, want.length, { N, r, p, maxmem: scryptMaxmem(N, r) });
    return got.length === want.length && timingSafeEqual(got, want);
  } catch {
    return false;
  }
}
function randomPassword() {
  const bytes = randomBytes(16);
  let out = "";
  for (let i = 0; i < 16; i++) out += PASSWORD_ALPHABET[bytes[i] & 31];
  return out.slice(0, 4) + "-" + out.slice(4, 8) + "-" + out.slice(8, 12) + "-" + out.slice(12, 16);
}
var newSessionEpoch = () => randomBytes(16).toString("base64url");
function signToken(secret, pv, ttlSeconds) {
  const now = Math.floor(Date.now() / 1e3);
  const body = TOKEN_VERSION + "." + now + "." + (now + ttlSeconds) + "." + randomBytes(16).toString("base64url") + "." + pv;
  return body + "." + createHmac("sha256", secret).update(body).digest("base64url");
}
function verifyToken(secret, pv, token, expectedVersion = TOKEN_VERSION) {
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) return false;
  const parts = token.split(".");
  if (parts.length !== 6) return false;
  const [version, iat, exp, nonce, tokenPv, mac] = parts;
  if (version !== expectedVersion || tokenPv !== pv) return false;
  if (!/^[A-Za-z0-9_-]{22}$/.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(mac)) return false;
  const now = Math.floor(Date.now() / 1e3);
  const issued = Number(iat);
  const expires = Number(exp);
  if (!Number.isSafeInteger(issued) || !Number.isSafeInteger(expires)) return false;
  if (expires <= now || issued > now + 300) return false;
  const body = version + "." + iat + "." + exp + "." + nonce + "." + tokenPv;
  const want = createHmac("sha256", secret).update(body).digest();
  let got;
  try {
    got = Buffer.from(mac, "base64url");
  } catch {
    return false;
  }
  return got.length === want.length && got.toString("base64url") === mac && timingSafeEqual(got, want);
}
function sessionCookie(value, seconds, useTls) {
  const attrs = [COOKIE + "=" + value, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=" + seconds];
  if (useTls) attrs.push("Secure");
  return attrs.join("; ");
}
var clearCookie = (secure) => sessionCookie("", 0, secure);

// src/context.ts
function resolveLaunchUrl(ctx, baseUrl) {
  const base = new URL(baseUrl);
  const entries = [];
  ctx.emit(ctx.webServer, "webserver/entry-url", base.href, entries);
  for (const entry of entries) {
    const url = URL.parse(entry.url);
    if (!url || url.origin !== base.origin || url.pathname !== base.pathname || url.username || url.password || url.hash) continue;
    const tokens = url.searchParams.getAll("token");
    if (tokens.length === 1 && tokens[0]) return url;
  }
  throw new Error("DSH did not provide a local Web launch-token entry");
}
function resolveLogger() {
  const write = (message) => {
    process.stderr.write("[dsh-frontgate] " + message + "\n");
  };
  return { info: write, warn: write };
}

// src/http.ts
import { STATUS_CODES } from "node:http";
import { isIP } from "node:net";
var MAX_FORM = 4 * 1024;
var FORM_TIMEOUT = 8 * 1e3;
var intOr = (value, fallback, min, max) => {
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
function cookieValue(header, name2) {
  if (typeof header !== "string") return "";
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at !== -1 && part.slice(0, at).trim() === name2) return part.slice(at + 1).trim();
  }
  return "";
}
function clientIp(req, trustProxy) {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded) {
      const first = (forwarded.split(",")[0] ?? "").trim();
      if (isIP(first)) return first;
    }
  }
  return String(req.socket.remoteAddress || "").replace(/^::ffff:/, "") || "unknown";
}
function normalizePublicOrigin(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("invalid origin");
    return url.origin;
  } catch {
    throw new Error("dsh-frontgate: publicOrigin must be an HTTP(S) origin without a path, query, or credentials");
  }
}
function requestOrigin(req, publicOrigin, useTls) {
  const host = req.headers.host;
  if (typeof host !== "string" || !host || /[\s/@?#\\]/.test(host)) return void 0;
  try {
    const protocol = publicOrigin ? new URL(publicOrigin).protocol : useTls ? "https:" : "http:";
    const url = new URL(protocol + "//" + host);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return void 0;
    if (publicOrigin) {
      if (url.origin !== publicOrigin) return void 0;
    } else {
      const port = Number(url.port || (protocol === "https:" ? 443 : 80));
      if (port !== req.socket.localPort) return void 0;
      const local = (req.socket.localAddress ?? "").replace(/^::ffff:/i, "");
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      if (hostname === "localhost") {
        if (!isLoopbackHost(local)) return void 0;
      } else {
        const localFamily = isIP(local);
        if (!localFamily || !isIP(hostname)) return void 0;
        const canonical = (address) => new URL(`http://${isIP(address) === 6 ? `[${address}]` : address}`).hostname;
        if (canonical(hostname) !== canonical(local)) return void 0;
      }
    }
    return url.origin;
  } catch {
    return void 0;
  }
}
var hostMatchesPublicOrigin = (req, publicOrigin, useTls) => requestOrigin(req, publicOrigin, useTls) !== void 0;
function originMatchesHost(req, publicOrigin, useTls) {
  const expected = requestOrigin(req, publicOrigin, useTls);
  if (!expected) return false;
  const origin = req.headers.origin;
  if (origin === void 0) return true;
  try {
    const url = new URL(origin);
    return origin === url.origin && url.origin === expected;
  } catch {
    return false;
  }
}
function sameOrigin(req, publicOrigin, useTls) {
  const site = req.headers["sec-fetch-site"];
  if (site !== void 0 && site !== "same-origin" && site !== "none") return false;
  return originMatchesHost(req, publicOrigin, useTls);
}
function safeNext(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return "/";
  return value;
}
var ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
var escapeHtml = (text2) => String(text2).replace(/[&<>"']/g, (ch) => ENTITIES[ch] ?? ch);
var CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
var GATE_HEADERS = {
  "cache-control": "no-store",
  "content-security-policy": CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY"
};
var LOGIN_REFERRER_POLICY = "same-origin";
function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}
var html = (res, status, body) => send(res, status, { ...GATE_HEADERS, "referrer-policy": LOGIN_REFERRER_POLICY, "content-type": "text/html; charset=utf-8" }, body);
var json = (res, status, payload) => send(res, status, { ...GATE_HEADERS, "content-type": "application/json; charset=utf-8" }, JSON.stringify(payload));
var text = (res, status, body, extra = {}) => send(res, status, { ...GATE_HEADERS, "content-type": "text/plain; charset=utf-8", ...extra }, body);
var redirect = (res, location, status = 302) => send(res, status, { ...GATE_HEADERS, location }, "");
function rejectUpgrade(socket, status) {
  if (socket.destroyed) return;
  const timer = setTimeout(() => socket.destroy(), 1e3);
  timer.unref();
  socket.once("close", () => clearTimeout(timer));
  socket.end(
    "HTTP/1.1 " + status + " " + (STATUS_CODES[status] || "Error") + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    () => socket.destroy()
  );
}
function readForm(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    const complete = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(Buffer.concat(chunks).toString("utf8"));
    };
    const timer = setTimeout(() => {
      complete(new Error("timeout"));
      req.resume();
    }, FORM_TIMEOUT);
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_FORM) {
        complete(new Error("too large"));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => complete());
    req.on("error", complete);
    req.on("close", () => {
      if (!req.complete) complete(new Error("aborted"));
    });
  });
}
var isLoopbackHost = (host) => host === "localhost" || host === "::1" || /^127\./.test(host);
var connectHost = (hostname) => hostname.replace(/^\[/, "").replace(/\]$/, "");

// src/polyfill.ts
var POLYFILL = '<script data-dsh-frontgate>(function(){var c=globalThis.crypto;if(!c||typeof c.randomUUID==="function")return;c.randomUUID=function(){var b=c.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var s="";for(var i=0;i<16;i++)s+=(b[i]+256).toString(16).slice(1);return s.slice(0,8)+"-"+s.slice(8,12)+"-"+s.slice(12,16)+"-"+s.slice(16,20)+"-"+s.slice(20)}})();</script>';
function injectPolyfill(htmlText) {
  if (typeof htmlText !== "string" || htmlText.includes("data-dsh-frontgate")) return htmlText;
  const at = htmlText.indexOf("</head>");
  return at === -1 ? htmlText : htmlText.slice(0, at) + POLYFILL + htmlText.slice(at);
}

// src/proxy.ts
import http from "node:http";
import https from "node:https";
var HARNESS_COOKIE_TTL = 25 * 60 * 1e3;
var MAX_UPSTREAM_HTTP = 128;
var MAX_REUSE_IDLE_MS = 4e3;
var HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer"
];
var REQUEST_DROP = /* @__PURE__ */ new Set([
  ...HOP_HEADERS,
  "host",
  "origin",
  "cookie",
  "x-forwarded-for",
  "x-forwarded-proto",
  "x-forwarded-host"
]);
var RESPONSE_DROP = /* @__PURE__ */ new Set([...HOP_HEADERS, "set-cookie"]);
function connectionHeaders(value) {
  return new Set((Array.isArray(value) ? value.join(",") : value || "").split(",").map((part) => part.trim().toLowerCase()).filter(Boolean));
}
function filterHeaders(headers, drop) {
  const connection = connectionHeaders(headers.connection);
  const filtered = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!drop.has(key) && !connection.has(key)) filtered[key] = value;
  }
  return filtered;
}
function sendUpstreamError(res) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  text(res, 502, "dsh-frontgate: upstream unreachable\n");
}
function logRoute(url) {
  return /^\/(?:api|sidebar\/api|plugins)\/[a-z][\w.-]{0,63}(?=[/?#]|$)/i.exec(url ?? "")?.[0] ?? "/*";
}
function createProxy(options) {
  const {
    targetOrigin,
    publicProto,
    trustProxy,
    exchangeTimeoutMs,
    upstreamHeaderTimeoutMs,
    upstreamIdleTimeoutMs,
    websocketHandshakeTimeoutMs,
    upstreamCa,
    upstreamServerName,
    launchUrl,
    log
  } = options;
  const target = new URL(targetOrigin);
  const secureUpstream = target.protocol === "https:";
  const transport = secureUpstream ? https : http;
  const AgentClass = secureUpstream ? https.Agent : http.Agent;
  const upstreamAgent = new AgentClass({ keepAlive: true, maxSockets: MAX_UPSTREAM_HTTP, keepAliveMsecs: 1e3 });
  const reuseUntil = /* @__PURE__ */ new WeakMap();
  function trackIdle(response) {
    const socket = response.socket;
    const hint = /(?:^|,)\s*timeout\s*=\s*(\d+)\b/i.exec(String(response.headers["keep-alive"] ?? ""));
    const idleMs = hint ? Math.min(MAX_REUSE_IDLE_MS, Math.max(0, Number(hint[1]) - 1) * 1e3) : MAX_REUSE_IDLE_MS;
    response.once("end", () => reuseUntil.set(socket, performance.now() + idleMs));
  }
  function pooledAgent() {
    const now = performance.now();
    for (const sockets of Object.values(upstreamAgent.freeSockets)) {
      if (!sockets) continue;
      for (const socket of [...sockets]) {
        if (now < (reuseUntil.get(socket) ?? 0)) continue;
        socket.destroy();
        socket.emit("agentRemove");
      }
    }
    return upstreamAgent;
  }
  const tlsOptions = secureUpstream ? { ...upstreamCa ? { ca: upstreamCa } : {}, ...upstreamServerName ? { servername: upstreamServerName } : {} } : {};
  const upstreamAddress = {
    host: connectHost(target.hostname),
    port: Number(target.port) || (secureUpstream ? 443 : 80),
    ...tlsOptions
  };
  const exchanges = /* @__PURE__ */ new Set();
  let activeHttp = 0;
  function exchangeHarnessCookie() {
    const url = launchUrl(targetOrigin + "/");
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, cookie) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        exchanges.delete(req);
        if (error) reject(error);
        else resolve(cookie);
      };
      const req = transport.request({
        ...upstreamAddress,
        path: url.pathname + url.search,
        method: "GET",
        headers: { host: target.host, accept: "text/html" },
        agent: pooledAgent()
      }, (res) => {
        trackIdle(res);
        res.resume();
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 400) {
          finish(new Error("launch-token exchange returned " + res.statusCode));
          return;
        }
        const lines = res.headers["set-cookie"] || [];
        const cookie = lines.map((line) => line.split(";")[0]).filter(Boolean).join("; ");
        if (!cookie) finish(new Error("launch-token exchange returned " + res.statusCode + " without set-cookie"));
        else finish(void 0, cookie);
      });
      const timer = setTimeout(() => req.destroy(new Error("launch-token exchange timed out")), exchangeTimeoutMs);
      exchanges.add(req);
      req.on("error", (err) => finish(err));
      req.end();
    });
  }
  let harnessCache = { value: "", at: 0 };
  let harnessInflight = null;
  function invalidateHarnessCookie(cookie) {
    if (harnessCache.value === cookie) harnessCache = { value: "", at: 0 };
  }
  function harnessCookie() {
    if (harnessCache.value && Date.now() - harnessCache.at < HARNESS_COOKIE_TTL) return Promise.resolve(harnessCache.value);
    if (harnessInflight) return harnessInflight;
    harnessInflight = Promise.resolve().then(exchangeHarnessCookie).then((cookie) => {
      harnessCache = { value: cookie, at: Date.now() };
      return cookie;
    }).finally(() => {
      harnessInflight = null;
    });
    return harnessInflight;
  }
  function upstreamHeaders(req, cookie) {
    const out = filterHeaders(req.headers, REQUEST_DROP);
    out.host = target.host;
    if (req.headers.origin !== void 0) out.origin = target.origin;
    if (cookie) out.cookie = cookie;
    out["x-forwarded-for"] = clientIp(req, trustProxy);
    out["x-forwarded-proto"] = publicProto;
    out["x-forwarded-host"] = String(req.headers.host || "");
    return out;
  }
  function rewriteLocation(value) {
    const matchesOrigin = value.startsWith(targetOrigin);
    const path = matchesOrigin ? value.slice(targetOrigin.length) : value;
    if (path.startsWith("//") || path.startsWith("/\\")) return "/";
    if (!matchesOrigin) return value;
    if (!path || path.startsWith("?") || path.startsWith("#")) return "/" + path;
    return path.startsWith("/") ? path : value;
  }
  function forward(req, res, cookie) {
    if (activeHttp >= MAX_UPSTREAM_HTTP) {
      req.resume();
      text(res, 503, "dsh-frontgate: upstream is busy\n", { "retry-after": "1", connection: "close" });
      return;
    }
    activeHttp += 1;
    res.once("close", () => {
      activeHttp -= 1;
    });
    const started = Date.now();
    let headerTimer;
    let idleTimer;
    let timedOut = false;
    const clearTimers = () => {
      if (headerTimer) clearTimeout(headerTimer);
      if (idleTimer) clearTimeout(idleTimer);
      headerTimer = void 0;
      idleTimer = void 0;
    };
    const proxyReq = transport.request({
      agent: pooledAgent(),
      ...upstreamAddress,
      method: req.method,
      path: req.url,
      headers: upstreamHeaders(req, cookie)
    }, (proxyRes) => {
      trackIdle(proxyRes);
      if (headerTimer) clearTimeout(headerTimer);
      headerTimer = void 0;
      if (res.destroyed) {
        proxyRes.destroy();
        return;
      }
      const headers = filterHeaders(proxyRes.headers, RESPONSE_DROP);
      headers["cache-control"] = "private, no-store";
      if (headers.location !== void 0) headers.location = rewriteLocation(headers.location);
      const status = proxyRes.statusCode || 502;
      if (status === 401) invalidateHarnessCookie(cookie);
      res.writeHead(status, headers);
      const armIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        if (!upstreamIdleTimeoutMs) return;
        idleTimer = setTimeout(() => {
          if (proxyRes.isPaused() || res.writableNeedDrain) {
            armIdle();
            return;
          }
          timedOut = true;
          proxyRes.destroy(new Error("upstream response idle timeout"));
        }, upstreamIdleTimeoutMs);
      };
      proxyRes.on("data", armIdle);
      proxyRes.once("end", clearTimers);
      res.on("drain", armIdle);
      armIdle();
      proxyRes.pipe(res);
      proxyRes.on("error", () => {
        clearTimers();
        res.destroy();
      });
      const elapsed = Date.now() - started;
      if (status >= 400 || elapsed > 1e3) {
        log.info(req.method + " " + logRoute(req.url) + " " + status + " " + elapsed + "ms");
      }
    });
    if (upstreamHeaderTimeoutMs) {
      headerTimer = setTimeout(() => {
        timedOut = true;
        proxyReq.destroy(new Error("upstream response headers timeout"));
      }, upstreamHeaderTimeoutMs);
    }
    proxyReq.on("error", (err) => {
      clearTimers();
      if (res.destroyed) return;
      const elapsed = Date.now() - started;
      log.warn(`${(/* @__PURE__ */ new Date()).toISOString()} upstream error: ${err.message} ${req.method} ${logRoute(req.url)} ${elapsed}ms reused=${proxyReq.reusedSocket}`);
      if (timedOut && !res.headersSent) return text(res, 504, "dsh-frontgate: upstream timeout\n");
      sendUpstreamError(res);
    });
    res.on("close", () => {
      clearTimers();
      proxyReq.destroy();
    });
    req.pipe(proxyReq);
  }
  function forwardUpgrade(req, socket, head, cookie) {
    const requested = req.headers.upgrade;
    if (typeof requested !== "string" || !requested.trim()) {
      rejectUpgrade(socket, 400);
      return;
    }
    const headers = upstreamHeaders(req, cookie);
    headers.connection = "Upgrade";
    headers.upgrade = requested;
    const proxyReq = transport.request({
      agent: false,
      ...upstreamAddress,
      method: req.method,
      path: req.url,
      headers,
      maxHeaderSize: 16384
    });
    let backend;
    let finished = false;
    const pending = head.length ? [head] : [];
    let pendingBytes = head.length;
    const onPendingData = (chunk) => {
      pendingBytes += chunk.length;
      if (pendingBytes > 65536) {
        socket.destroy();
        proxyReq.destroy();
        return;
      }
      pending.push(chunk);
    };
    const onPendingEnd = () => {
      socket.destroy();
      proxyReq.destroy();
    };
    let connectTimer = setTimeout(() => fail(502, "connect timeout"), 1e4);
    const handshakeTimeout = upstreamHeaderTimeoutMs ? Math.min(upstreamHeaderTimeoutMs, websocketHandshakeTimeoutMs) : websocketHandshakeTimeoutMs;
    let headerTimer = setTimeout(() => fail(504, "response headers timeout"), handshakeTimeout);
    const clearTimers = () => {
      if (connectTimer) clearTimeout(connectTimer);
      if (headerTimer) clearTimeout(headerTimer);
      connectTimer = void 0;
      headerTimer = void 0;
    };
    const fail = (status, message) => {
      if (finished) return;
      finished = true;
      clearTimers();
      if (message) log.warn("websocket " + String(req.url || "/").split("?")[0] + ": " + message);
      rejectUpgrade(socket, status);
      proxyReq.destroy();
    };
    proxyReq.on("socket", (upstreamSocket) => {
      const connected = () => {
        if (connectTimer) clearTimeout(connectTimer);
        connectTimer = void 0;
      };
      upstreamSocket.once(secureUpstream ? "secureConnect" : "connect", connected);
    });
    proxyReq.once("response", (response) => {
      if (response.statusCode === 401) invalidateHarnessCookie(cookie);
      const status = response.statusCode === 101 ? 502 : response.statusCode || 502;
      response.destroy();
      fail(status);
    });
    proxyReq.once("upgrade", (response, upstreamSocket, responseHead) => {
      if (finished || socket.destroyed) {
        upstreamSocket.destroy();
        return;
      }
      const accepted = response.headers.upgrade;
      const connection = connectionHeaders(response.headers.connection);
      if (typeof accepted !== "string" || accepted.trim().toLowerCase() !== requested.trim().toLowerCase() || !connection.has("upgrade")) {
        upstreamSocket.destroy();
        fail(502, "invalid upgrade response");
        return;
      }
      finished = true;
      clearTimers();
      backend = upstreamSocket;
      socket.pause();
      socket.off("data", onPendingData);
      socket.off("end", onPendingEnd);
      const drop = /* @__PURE__ */ new Set([...RESPONSE_DROP, "content-length", ...connection]);
      const lines = ["HTTP/1.1 101 Switching Protocols", "Connection: Upgrade", "Upgrade: " + accepted];
      for (let i = 0; i + 1 < response.rawHeaders.length; i += 2) {
        const name2 = response.rawHeaders[i];
        if (!drop.has(name2.toLowerCase())) lines.push(name2 + ": " + response.rawHeaders[i + 1]);
      }
      socket.write(lines.join("\r\n") + "\r\n\r\n");
      if (responseHead.length) socket.write(responseHead);
      if (pendingBytes) backend.write(Buffer.concat(pending, pendingBytes));
      let backendEnded = false;
      backend.once("end", () => {
        backendEnded = true;
      });
      backend.on("error", () => socket.destroy());
      backend.on("close", () => {
        if (!backendEnded) socket.destroy();
      });
      backend.pipe(socket);
      socket.pipe(backend);
    });
    proxyReq.on("error", (err) => {
      if (socket.destroyed) {
        finished = true;
        clearTimers();
        return;
      }
      fail(502, err.message);
    });
    socket.on("error", () => {
      proxyReq.destroy();
      backend?.destroy();
    });
    socket.once("close", () => {
      clearTimers();
      if (backend) backend.destroy();
      else proxyReq.destroy();
    });
    socket.on("data", onPendingData);
    socket.once("end", onPendingEnd);
    socket.resume();
    proxyReq.end();
  }
  return {
    harnessCookie,
    forward,
    forwardUpgrade,
    destroy: () => {
      for (const request of exchanges) request.destroy(new Error("proxy stopped"));
      upstreamAgent.destroy();
    }
  };
}

// src/page.ts
function loginPage(title, next, error) {
  const action = "/__gate/login?next=" + encodeURIComponent(next);
  const message = error ? '<p class="err">' + escapeHtml(error) + "</p>" : "";
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="referrer" content="' + LOGIN_REFERRER_POLICY + '">',
    "<title>" + escapeHtml(title) + " - Sign in</title>",
    "<style>",
    "  :root{color-scheme:dark}",
    '  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e1014;color:#e6e8ee;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    "  form{width:min(360px,calc(100vw - 48px));padding:28px 26px 24px;border:1px solid #262b36;border-radius:14px;background:#151922;box-shadow:0 20px 60px rgba(0,0,0,.45)}",
    "  h1{margin:0 0 6px;font-size:16px;font-weight:600}",
    "  p{margin:0 0 18px;color:#8b93a5;font-size:12.5px}",
    "  .err{padding:9px 11px;margin:0 0 14px;border-radius:8px;background:rgba(240,92,92,.12);border:1px solid rgba(240,92,92,.3);color:#ff9b9b}",
    "  input{width:100%;box-sizing:border-box;padding:10px 12px;margin:0 0 14px;border-radius:9px;border:1px solid #2c3341;background:#0f131a;color:inherit;font:inherit;outline:none}",
    "  input:focus{border-color:#3f6df0;box-shadow:0 0 0 3px rgba(63,109,240,.18)}",
    "  button{width:100%;padding:10px 12px;border:0;border-radius:9px;background:#3f6df0;color:#fff;font:inherit;font-weight:600;cursor:pointer}",
    "  button:hover{background:#4b78ff}",
    "</style></head>",
    "<body>",
    '<form method="post" action="' + action + '">',
    "  <h1>" + escapeHtml(title) + "</h1>",
    "  <p>This instance is protected by a password gate. Enter the access password.</p>",
    "  " + message,
    '  <input type="password" name="password" placeholder="Password" autofocus autocomplete="current-password">',
    '  <button type="submit">Sign in</button>',
    "</form>",
    "</body></html>"
  ].join("\n");
}

// src/gate.ts
var MAX_TRACKED_CLIENTS = 1024;
var CHECK_CONCURRENCY = 2;
function createHandler(options) {
  const { runtime, harnessCookie, issueSession, validSession, revokeSession, forward, log } = options;
  const { title, passwordHash, sessionSeconds, maxAttempts, maxPendingLoginsPerIp, lockMs, trustProxy, useTls, publicOrigin, secureCookie } = runtime;
  const failures = /* @__PURE__ */ new Map();
  const clientsInFlight = /* @__PURE__ */ new Set();
  const pendingForms = /* @__PURE__ */ new Map();
  function lockRemaining(ip) {
    const now = Date.now();
    const entry = failures.get(ip);
    if (entry) {
      if (entry.expiresAt > now || clientsInFlight.has(ip)) return Math.max(0, entry.until - now);
      failures.delete(ip);
    }
    if (failures.size < MAX_TRACKED_CLIENTS) return 0;
    let earliest = Infinity;
    let oldestPartial = Infinity;
    let victim;
    for (const [client, failure] of failures) {
      const inFlight = clientsInFlight.has(client);
      if (failure.expiresAt <= now && !inFlight) {
        failures.delete(client);
        continue;
      }
      earliest = Math.min(earliest, failure.expiresAt);
      if (!inFlight && failure.until <= now && failure.expiresAt < oldestPartial) {
        oldestPartial = failure.expiresAt;
        victim = client;
      }
    }
    if (failures.size < MAX_TRACKED_CLIENTS) return 0;
    if (victim === void 0) return Math.max(1e3, earliest - now);
    failures.delete(victim);
    return 0;
  }
  function sessionOf(req) {
    const token = cookieValue(req.headers.cookie, COOKIE);
    return Boolean(token) && validSession(token);
  }
  async function handleLogin(req, res, search) {
    const next = safeNext(new URLSearchParams(search).get("next") || "/");
    if (req.method === "POST") {
      if (!sameOrigin(req, publicOrigin, useTls)) {
        req.resume();
        res.setHeader("connection", "close");
        return html(res, 403, loginPage(title, next, "Origin check failed."));
      }
      const declared = Number(req.headers["content-length"] || 0);
      if (declared > MAX_FORM) {
        req.resume();
        return text(res, 413, "request body too large\n", { connection: "close" });
      }
      const ip = clientIp(req, trustProxy);
      const wait = lockRemaining(ip);
      if (wait > 0) {
        req.resume();
        return text(res, 429, "too many attempts\n", { "retry-after": String(Math.ceil(wait / 1e3)), connection: "close" });
      }
      const pending = pendingForms.get(ip) ?? 0;
      if (pending >= maxPendingLoginsPerIp) {
        req.resume();
        return text(res, 429, "too many pending logins\n", { "retry-after": "1", connection: "close" });
      }
      pendingForms.set(ip, pending + 1);
      let form;
      try {
        form = await readForm(req);
      } catch (err) {
        if (res.destroyed) return;
        if (err.message === "too large") return text(res, 413, "request body too large\n", { connection: "close" });
        if (err.message === "timeout") return text(res, 408, "request timeout\n", { connection: "close" });
        return text(res, 400, "bad request\n", { connection: "close" });
      } finally {
        const count = pendingForms.get(ip) ?? 1;
        if (count <= 1) pendingForms.delete(ip);
        else pendingForms.set(ip, count - 1);
      }
      const remaining = lockRemaining(ip);
      if (remaining > 0) return text(res, 429, "too many attempts\n", { "retry-after": String(Math.ceil(remaining / 1e3)) });
      if (clientsInFlight.has(ip) || clientsInFlight.size >= CHECK_CONCURRENCY) {
        return text(res, 429, "busy, retry shortly\n", { "retry-after": "1" });
      }
      const previous = failures.get(ip);
      const failure = previous ?? { count: 0, until: 0, expiresAt: Date.now() + lockMs };
      if (!previous) failures.set(ip, failure);
      clientsInFlight.add(ip);
      let ok;
      try {
        ok = await verifyPassword(new URLSearchParams(form).get("password") || "", passwordHash);
      } catch (err) {
        if (!previous) failures.delete(ip);
        throw err;
      } finally {
        clientsInFlight.delete(ip);
      }
      if (!ok) {
        failure.count += 1;
        failure.expiresAt = Date.now() + lockMs;
        if (failure.count >= maxAttempts) {
          failure.count = 0;
          failure.until = failure.expiresAt;
        }
        log.info("login failed from " + ip);
        return html(res, 401, loginPage(title, next, "Wrong password."));
      }
      failures.delete(ip);
      if (res.destroyed) return;
      let token;
      try {
        token = issueSession();
      } catch (err) {
        log.warn("could not start session: " + err.message);
        return text(res, 503, "could not start session; retry later\n");
      }
      if (!token) return text(res, 429, "session limit reached; sign out of another session and retry\n");
      log.info("login from " + ip);
      res.setHeader("set-cookie", sessionCookie(token, sessionSeconds, secureCookie));
      return redirect(res, next, 303);
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      return text(res, 405, "method not allowed\n", { allow: "GET, POST" });
    }
    if (sessionOf(req)) return redirect(res, "/");
    return html(res, 200, loginPage(title, next, ""));
  }
  return async function handle(req, res) {
    const raw = req.url || "/";
    if (!raw.startsWith("/")) return text(res, 400, "bad request\n");
    const queryAt = raw.indexOf("?");
    const path = queryAt === -1 ? raw : raw.slice(0, queryAt);
    const search = queryAt === -1 ? "" : raw.slice(queryAt);
    if (path === "/__gate/health") return json(res, 200, { ok: true, service: "dsh-frontgate" });
    if (!hostMatchesPublicOrigin(req, publicOrigin, useTls)) return text(res, 403, "invalid host\n");
    if (path === "/__gate/login") return handleLogin(req, res, search);
    if (path === "/__gate/logout") {
      if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") {
        return text(res, 405, "method not allowed\n", { allow: "GET, HEAD, POST" });
      }
      if (!sameOrigin(req, publicOrigin, useTls)) return text(res, 403, "forbidden\n");
      const token2 = cookieValue(req.headers.cookie, COOKIE);
      if (token2 && validSession(token2)) {
        try {
          revokeSession(token2);
        } catch (err) {
          log.warn("could not revoke session: " + err.message);
          return text(res, 503, "could not sign out; retry later\n");
        }
      }
      res.setHeader("set-cookie", clearCookie(secureCookie));
      res.setHeader("clear-site-data", '"cache"');
      return redirect(res, "/__gate/login");
    }
    if (path.startsWith("/__gate/")) return text(res, 404, "not found\n");
    const isApi = path === "/api" || path.startsWith("/api/");
    const token = cookieValue(req.headers.cookie, COOKIE);
    const unauthorized = () => {
      if (isApi) {
        return json(res, 401, { error: "unauthorized", login: "/__gate/login" });
      }
      return redirect(res, "/__gate/login?next=" + encodeURIComponent(raw));
    };
    if (!token || !validSession(token)) return unauthorized();
    if (!sameOrigin(req, publicOrigin, useTls)) {
      log.warn("cross-origin request blocked: " + String(req.method) + " " + path);
      if (isApi) return json(res, 403, { error: "forbidden" });
      return text(res, 403, "forbidden\n");
    }
    if (!options.admit(req, res, token)) return;
    let cookie;
    try {
      cookie = await harnessCookie();
    } catch (err) {
      if (res.destroyed) return;
      log.warn("harness cookie exchange failed: " + err.message);
      return json(res, 503, { error: "harness_unavailable" });
    }
    if (req.aborted || res.destroyed || !res.writable) return;
    if (!validSession(token)) return unauthorized();
    forward(req, res, cookie, token);
  };
}

// src/state.ts
import { chmodSync, closeSync, fstatSync, fsyncSync, ftruncateSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { randomBytes as randomBytes2 } from "node:crypto";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
var MAX_REVOKED_SESSIONS = 1e4;
var MAX_REVOCATION_JOURNAL_BYTES = 256 * 1024;
function revocationPath(path) {
  return path + ".revocations";
}
function validRevokedSession(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && typeof value.digest === "string" && /^[A-Za-z0-9_-]{43}$/.test(value.digest) && Number.isSafeInteger(value.expires) && value.expires > 0;
}
function mergeRevocation(entries, entry, now) {
  if (!validRevokedSession(entry)) throw new Error("invalid revoked session");
  const { digest, expires } = entry;
  if (expires <= now) return;
  const previous = entries.get(digest);
  if (previous === void 0 && entries.size >= MAX_REVOKED_SESSIONS) {
    throw new Error("revocation store is full");
  }
  if (previous === void 0 || expires > previous) entries.set(digest, expires);
}
function revocationRecords(entries) {
  return Array.from(entries, ([digest, expires]) => ({ digest, expires }));
}
function readState(path, mustExist = false, now = Math.floor(Date.now() / 1e3), includeRevocations = true) {
  let data;
  try {
    data = readFileSync(path, "utf8");
  } catch (err) {
    if (!mustExist && err.code === "ENOENT") return {};
    throw new Error("dsh-frontgate: cannot read state file " + path, { cause: err });
  }
  try {
    const value = JSON.parse(data);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid state");
    const state = value;
    if (!validPasswordHash(state.passwordHash) || typeof state.secret !== "string" || state.secret.length < 64) {
      throw new Error("invalid credentials");
    }
    for (const epoch of [state.sessionEpoch, state.managedSessionEpoch]) {
      if (epoch !== void 0 && (typeof epoch !== "string" || !/^[A-Za-z0-9_-]{16,43}$/.test(epoch))) {
        throw new Error("invalid session epoch");
      }
    }
    if (state.revokedSessions !== void 0 && !Array.isArray(state.revokedSessions)) {
      throw new Error("invalid revoked sessions");
    }
    if (!includeRevocations) return state;
    const merged = /* @__PURE__ */ new Map();
    for (const entry of state.revokedSessions ?? []) mergeRevocation(merged, entry, now);
    let journal = "";
    try {
      journal = readFileSync(revocationPath(path), "utf8");
    } catch (err) {
      if (err.code !== "ENOENT") {
        throw new Error("dsh-frontgate: cannot read revocation journal for " + path, { cause: err });
      }
    }
    const complete = journal.slice(0, journal.lastIndexOf("\n") + 1);
    for (const line of complete.split("\n")) {
      if (!line) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        throw new Error("invalid revocation journal");
      }
      mergeRevocation(merged, entry, now);
    }
    state.revokedSessions = revocationRecords(merged);
    return state;
  } catch (err) {
    throw new Error("dsh-frontgate: invalid state file " + path + "; restore it from a backup before restarting", { cause: err });
  }
}
function tightenState(path) {
  let info;
  try {
    info = lstatSync(path);
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw new Error("dsh-frontgate: cannot inspect state file " + path, { cause: err });
  }
  if (!info.isFile()) throw new Error("dsh-frontgate: state file must be a regular file: " + path);
  if (process.platform === "win32") return true;
  if (typeof process.geteuid === "function" && info.uid !== process.geteuid()) {
    throw new Error("dsh-frontgate: state file must be owned by the service user: " + path);
  }
  try {
    chmodSync(path, 384);
  } catch (err) {
    if ((info.mode & 63) !== 0) {
      throw new Error("dsh-frontgate: cannot secure state file permissions for " + path, { cause: err });
    }
  }
  try {
    info = lstatSync(path);
  } catch (err) {
    throw new Error("dsh-frontgate: cannot inspect state file " + path, { cause: err });
  }
  if (!info.isFile() || (info.mode & 63) !== 0 || typeof process.geteuid === "function" && info.uid !== process.geteuid()) {
    throw new Error("dsh-frontgate: state file must be owner-only: " + path);
  }
  return true;
}
function pause(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const until = Date.now() + ms;
    while (Date.now() < until) {
    }
  }
}
function renameStateFile(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      const code = err.code;
      if (process.platform !== "win32" || attempt >= 4 || !["EPERM", "EACCES", "EBUSY"].includes(code ?? "")) throw err;
      pause(20);
    }
  }
}
function syncParent(path) {
  if (process.platform === "win32") return;
  let fd;
  try {
    fd = openSync(dirname(path), "r");
    fsyncSync(fd);
  } catch {
  } finally {
    if (fd !== void 0) {
      try {
        closeSync(fd);
      } catch {
      }
    }
  }
}
function writeState(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = path + "." + randomBytes2(12).toString("hex") + ".tmp";
  let fd;
  let failure;
  try {
    fd = openSync(temporary, "wx", 384);
    writeFileSync(fd, JSON.stringify(value, null, 2) + "\n");
    fsyncSync(fd);
    closeSync(fd);
    fd = void 0;
    renameStateFile(temporary, path);
    syncParent(path);
  } catch (err) {
    failure = err;
  } finally {
    if (fd !== void 0) {
      try {
        closeSync(fd);
      } catch (err) {
        if (failure === void 0) failure = err;
      }
    }
    try {
      unlinkSync(temporary);
    } catch (err) {
      if (err.code !== "ENOENT" && failure === void 0) failure = err;
    }
  }
  if (failure !== void 0) throw failure;
}
function completeJournalSize(fd, size) {
  const buffer = Buffer.allocUnsafe(Math.min(size, 4096));
  let end = size;
  while (end > 0) {
    const start2 = Math.max(0, end - buffer.length);
    const length = end - start2;
    if (readSync(fd, buffer, 0, length, start2) !== length) {
      throw new Error("could not read the revocation journal tail");
    }
    const newline = buffer.lastIndexOf(10, length - 1);
    if (newline !== -1) return start2 + newline + 1;
    end = start2;
  }
  return 0;
}
function appendRevocation(path, entry) {
  const journal = revocationPath(path);
  const record = Buffer.from(JSON.stringify(entry) + "\n");
  const existed = tightenState(journal);
  const fd = openSync(journal, existed ? "r+" : "wx+", 384);
  try {
    const fileSize = fstatSync(fd).size;
    const size = completeJournalSize(fd, fileSize);
    if (size + record.length > MAX_REVOCATION_JOURNAL_BYTES) return false;
    if (size !== fileSize) ftruncateSync(fd, size);
    try {
      if (writeSync(fd, record, 0, record.length, size) !== record.length) {
        throw new Error("incomplete revocation journal append");
      }
      fsyncSync(fd);
    } catch (err) {
      try {
        ftruncateSync(fd, size);
        fsyncSync(fd);
      } catch (rollbackError) {
        throw new AggregateError([err, rollbackError], "could not roll back the revocation journal");
      }
      throw err;
    }
    if (size === 0) syncParent(journal);
    return true;
  } finally {
    try {
      closeSync(fd);
    } catch {
    }
  }
}
function clearRevocationJournal(path) {
  const journal = revocationPath(path);
  try {
    unlinkSync(journal);
  } catch (err) {
    if (err.code === "ENOENT") return;
    throw new Error("dsh-frontgate: cannot remove revocation journal for " + path, { cause: err });
  }
  syncParent(journal);
}
function compactRevocations(path, base, entries) {
  writeState(path, { ...base, revokedSessions: entries });
  clearRevocationJournal(path);
}
function statePathFor(patchPath) {
  const file = patchPath ?? join(process.env.DSH_HOME || join(homedir(), ".dsh"), "profiles", "web", "cordis.patch.yml");
  return join(dirname(file), "data", "dsh-frontgate.json");
}
function hashFor(plain, state) {
  return state.passwordHash && verifyPasswordSync(plain, state.passwordHash) ? state.passwordHash : hashPassword(plain);
}

// src/state-lock.ts
import { closeSync as closeSync2, mkdirSync as mkdirSync2, openSync as openSync2 } from "node:fs";
import { dirname as dirname2 } from "node:path";
import { DatabaseSync } from "node:sqlite";
function openProfileDatabase(path) {
  mkdirSync2(dirname2(path), { recursive: true, mode: 448 });
  try {
    const fd = openSync2(path, "wx", 384);
    closeSync2(fd);
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  tightenState(path);
  return new DatabaseSync(path);
}
function acquireStateLock(statePath) {
  const database = openProfileDatabase(statePath + ".lock.sqlite");
  try {
    database.exec("PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE");
  } catch (err) {
    database.close();
    throw new Error("dsh-frontgate: cannot lock profile state; another gate may be running: " + statePath, { cause: err });
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    database.close();
  };
}

// src/sessions.ts
import { createHash } from "node:crypto";
var MAX_ACTIVE_SESSIONS = 1e4;
var nowSeconds = () => Math.floor(Date.now() / 1e3);
var tokenExpiry = (token) => Number(token.split(".")[2]);
var sessionDigest = (token) => createHash("sha256").update(token).digest("base64url");
function createSessionRegistry(path, epoch) {
  const database = openProfileDatabase(path + ".sessions.sqlite");
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY, epoch TEXT NOT NULL, expires INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires);
    `);
    database.prepare("DELETE FROM sessions WHERE epoch != ?").run(epoch);
    const prune = database.prepare("DELETE FROM sessions WHERE expires <= ?");
    const insert = database.prepare(`
      INSERT INTO sessions (digest, epoch, expires)
      SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM sessions) < ?
    `);
    const find = database.prepare("SELECT 1 FROM sessions WHERE digest = ? AND epoch = ? AND expires > ?");
    const remove = database.prepare("DELETE FROM sessions WHERE digest = ? AND epoch = ?");
    return {
      issue(digest, expires, now) {
        prune.run(now);
        return insert.run(digest, epoch, expires, MAX_ACTIVE_SESSIONS).changes === 1;
      },
      has: (digest, now) => find.get(digest, epoch, now) !== void 0,
      revoke: (digest) => remove.run(digest, epoch).changes === 1,
      close: () => database.close()
    };
  } catch (err) {
    database.close();
    throw err;
  }
}
function createSessionStore(path, state, ttlSeconds, onRevoke) {
  const secret = state.secret;
  const passwordHash = state.passwordHash;
  const managedEpoch = state.managedSessionEpoch;
  let legacyEpoch = state.sessionEpoch;
  let revoked = new Map((state.revokedSessions ?? []).map(({ digest, expires }) => [digest, expires]));
  const registry = createSessionRegistry(path, managedEpoch);
  function currentState(now, includeRevocations) {
    if (!tightenState(path)) throw new Error("state file is missing");
    const latest = readState(path, true, now, includeRevocations);
    if (latest.secret !== secret || latest.passwordHash !== passwordHash || latest.managedSessionEpoch !== managedEpoch || latest.sessionEpoch !== legacyEpoch) {
      throw new Error("state changed; restart the gate before changing sessions");
    }
    return latest;
  }
  const issue = () => {
    const now = nowSeconds();
    currentState(now, false);
    const token = signToken(secret, managedEpoch, ttlSeconds);
    return registry.issue(sessionDigest(token), tokenExpiry(token), now) ? token : void 0;
  };
  const valid = (token) => {
    if (!isLegacyToken(token)) {
      return verifyToken(secret, managedEpoch, token) && registry.has(sessionDigest(token), nowSeconds());
    }
    if (!verifyToken(secret, legacyEpoch, token, LEGACY_TOKEN_VERSION)) return false;
    const digest = sessionDigest(token);
    const expires = revoked.get(digest);
    if (expires === void 0) return true;
    if (expires > nowSeconds()) return false;
    revoked.delete(digest);
    return true;
  };
  function revokeLegacy(digest, expires, now, latest) {
    const next = new Map((latest.revokedSessions ?? []).map((entry2) => [entry2.digest, entry2.expires]));
    for (const [key, expiry] of revoked) mergeRevocation(next, { digest: key, expires: expiry }, now);
    if (!next.has(digest) && next.size >= MAX_REVOKED_SESSIONS) {
      const epoch = newSessionEpoch();
      writeState(path, { ...latest, sessionEpoch: epoch, revokedSessions: revocationRecords(next) });
      legacyEpoch = epoch;
      revoked = next;
      onRevoke(void 0);
      return;
    }
    const entry = { digest, expires };
    if (!appendRevocation(path, entry)) {
      compactRevocations(path, latest, revocationRecords(next));
      if (!appendRevocation(path, entry)) throw new Error("revocation journal is full after compaction");
    }
    mergeRevocation(next, entry, now);
    revoked = next;
    onRevoke(digest);
  }
  const revoke = (token) => {
    if (!valid(token)) return false;
    const legacy = isLegacyToken(token);
    const now = nowSeconds();
    const expires = tokenExpiry(token);
    if (expires <= now) return false;
    const latest = currentState(now, legacy);
    const digest = sessionDigest(token);
    if (legacy) {
      revokeLegacy(digest, expires, now, latest);
      return true;
    }
    if (!registry.revoke(digest)) return false;
    onRevoke(digest);
    return true;
  };
  return { issue, valid, revoke, close: registry.close };
}

// src/index.ts
var name = "dsh-frontgate";
var inject = ["webServer"];
function apply(ctx, config = {}) {
  const statePath = statePathFor(ctx.profileContext?.patchPath);
  const releaseStateLock = acquireStateLock(statePath);
  let closeSessions;
  const releaseProfile = () => {
    const close = closeSessions;
    closeSessions = void 0;
    try {
      close?.();
    } finally {
      releaseStateLock();
    }
  };
  try {
    return start(ctx, config, statePath, releaseProfile, (close) => {
      closeSessions = close;
    });
  } catch (err) {
    releaseProfile();
    throw err;
  }
}
function start(ctx, config, statePath, releaseProfile, bindSessionCleanup) {
  const logger = resolveLogger();
  const cfg = { ...DEFAULTS, ...config };
  const listenHost = String(cfg.listenHost);
  const listenPort = intOr(cfg.listenPort, DEFAULTS.listenPort, 0, 65535);
  const sessionSeconds = intOr(cfg.sessionDays, DEFAULTS.sessionDays, 1, 365) * 86400;
  const maxAttempts = intOr(cfg.maxAttempts, DEFAULTS.maxAttempts, 1, 50);
  const lockMs = intOr(cfg.lockMinutes, DEFAULTS.lockMinutes, 1, 1440) * 6e4;
  const exchangeTimeoutMs = intOr(cfg.exchangeTimeoutMs, DEFAULTS.exchangeTimeoutMs, 100, 6e4);
  const maxConnectionsPerPeer = intOr(cfg.maxConnectionsPerPeer, DEFAULTS.maxConnectionsPerPeer, 0, 1024);
  const maxPendingLoginsPerIp = intOr(cfg.maxPendingLoginsPerIp, DEFAULTS.maxPendingLoginsPerIp, 1, 128);
  const maxHttpRequestsPerSession = intOr(cfg.maxHttpRequestsPerSession, DEFAULTS.maxHttpRequestsPerSession, 1, 128);
  const upstreamHeaderTimeoutMs = intOr(cfg.upstreamHeaderTimeoutMs, DEFAULTS.upstreamHeaderTimeoutMs, 0, 36e5);
  const upstreamIdleTimeoutMs = intOr(cfg.upstreamIdleTimeoutMs, DEFAULTS.upstreamIdleTimeoutMs, 0, 36e5);
  const websocketHandshakeTimeoutMs = intOr(cfg.websocketHandshakeTimeoutMs, DEFAULTS.websocketHandshakeTimeoutMs, 100, 36e5);
  const useTls = Boolean(cfg.tlsCertFile || cfg.tlsKeyFile);
  if (useTls && !(cfg.tlsCertFile && cfg.tlsKeyFile)) {
    throw new Error("dsh-frontgate: tlsCertFile and tlsKeyFile must be set together");
  }
  const publicOrigin = normalizePublicOrigin(String(cfg.publicOrigin || ""));
  if (useTls && publicOrigin && !publicOrigin.startsWith("https://")) {
    throw new Error("dsh-frontgate: publicOrigin must use HTTPS when the gate serves TLS");
  }
  const publicProto = publicOrigin ? new URL(publicOrigin).protocol.slice(0, -1) : useTls ? "https" : "http";
  const tlsOptions = useTls ? { cert: readFileSync2(String(cfg.tlsCertFile)), key: readFileSync2(String(cfg.tlsKeyFile)) } : void 0;
  const stateExists = tightenState(statePath);
  const state = readState(statePath, stateExists);
  const configuredPassword = typeof cfg.password === "string" ? cfg.password : "";
  const envPassword = typeof process.env.DSH_FRONTGATE_PASSWORD === "string" ? process.env.DSH_FRONTGATE_PASSWORD : "";
  const envPasswordHash = process.env.DSH_FRONTGATE_PASSWORD_HASH || "";
  if (cfg.passwordHash && !validPasswordHash(cfg.passwordHash)) {
    throw new Error("dsh-frontgate: invalid passwordHash");
  }
  if (!cfg.passwordHash && !configuredPassword && envPasswordHash && !validPasswordHash(envPasswordHash)) {
    throw new Error("dsh-frontgate: invalid DSH_FRONTGATE_PASSWORD_HASH");
  }
  let passwordHash = "";
  let generatedPassword = "";
  if (typeof cfg.passwordHash === "string" && cfg.passwordHash) passwordHash = cfg.passwordHash;
  else if (configuredPassword) passwordHash = hashFor(assertStrongPassword(configuredPassword, 'the "password" option'), state);
  else if (envPasswordHash) passwordHash = envPasswordHash;
  else if (envPassword) passwordHash = hashFor(assertStrongPassword(envPassword, "DSH_FRONTGATE_PASSWORD"), state);
  else if (validPasswordHash(state.passwordHash)) passwordHash = state.passwordHash;
  if (!passwordHash) {
    generatedPassword = randomPassword();
    passwordHash = hashPassword(generatedPassword);
  }
  const passwordChanged = stateExists && state.passwordHash !== passwordHash;
  const secret = !passwordChanged && typeof state.secret === "string" && state.secret.length >= 64 ? state.secret : randomBytes3(32).toString("hex");
  const pv = !passwordChanged && typeof state.sessionEpoch === "string" ? state.sessionEpoch : newSessionEpoch();
  const managedEpoch = !passwordChanged && typeof state.managedSessionEpoch === "string" ? state.managedSessionEpoch : newSessionEpoch();
  const persistedState = {
    passwordHash,
    secret,
    sessionEpoch: pv,
    managedSessionEpoch: managedEpoch,
    createdAt: state.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
    revokedSessions: passwordChanged ? [] : state.revokedSessions ?? []
  };
  if (state.passwordHash !== passwordHash || state.secret !== secret || state.sessionEpoch !== pv || state.managedSessionEpoch !== managedEpoch) {
    writeState(statePath, persistedState);
    clearRevocationJournal(statePath);
  }
  if (generatedPassword) {
    logger.info("no password configured - generated a random one and saved its hash to " + statePath);
    logger.info("PASSWORD: " + generatedPassword);
    logger.info("save this password now; it will not be shown again");
  }
  const targetOrigin = ctx.webServer.getOrigin();
  const target = new URL(targetOrigin);
  if (listenPort !== 0 && listenPort === Number(target.port)) {
    throw new Error("dsh-frontgate: listenPort " + listenPort + " collides with the harness listener " + targetOrigin);
  }
  const active = /* @__PURE__ */ new Map();
  const httpBySession = /* @__PURE__ */ new Map();
  const sessions = createSessionStore(statePath, persistedState, sessionSeconds, (digest) => {
    for (const [connection, entry] of active) {
      if (digest === void 0 ? entry.legacy : entry.digest === digest) connection.destroy();
    }
  });
  bindSessionCleanup(sessions.close);
  const proxy = createProxy({
    targetOrigin,
    publicProto,
    trustProxy: Boolean(cfg.trustProxy),
    exchangeTimeoutMs,
    upstreamHeaderTimeoutMs,
    upstreamIdleTimeoutMs,
    websocketHandshakeTimeoutMs,
    upstreamCa: cfg.upstreamCaFile ? readFileSync2(String(cfg.upstreamCaFile)) : void 0,
    upstreamServerName: String(cfg.upstreamServerName || ""),
    launchUrl: (baseUrl) => resolveLaunchUrl(ctx, baseUrl),
    log: logger
  });
  const handler = createHandler({
    runtime: {
      title: cfg.title,
      passwordHash,
      sessionSeconds,
      maxAttempts,
      maxPendingLoginsPerIp,
      lockMs,
      trustProxy: Boolean(cfg.trustProxy),
      useTls,
      publicOrigin,
      secureCookie: publicProto === "https"
    },
    harnessCookie: proxy.harnessCookie,
    issueSession: sessions.issue,
    validSession: sessions.valid,
    revokeSession: sessions.revoke,
    admit: (req, res, token) => {
      const digest = sessionDigest(token);
      const count = httpBySession.get(digest) ?? 0;
      if (count >= maxHttpRequestsPerSession) {
        req.resume();
        text(res, 429, "too many requests for this session\n", { "retry-after": "1", connection: "close" });
        return false;
      }
      httpBySession.set(digest, count + 1);
      res.once("close", () => {
        const remaining = (httpBySession.get(digest) ?? 1) - 1;
        if (remaining <= 0) httpBySession.delete(digest);
        else httpBySession.set(digest, remaining);
      });
      return true;
    },
    forward: (req, res, cookie, token) => {
      if (!track(res, token)) return;
      proxy.forward(req, res, cookie);
    },
    log: logger
  });
  const requestListener = (req, res) => {
    if (publicProto === "https") res.setHeader("strict-transport-security", "max-age=31536000");
    handler(req, res).catch((err) => {
      logger.warn("handler error: " + (err instanceof Error && err.stack ? err.stack : String(err)));
      if (!res.headersSent) text(res, 500, "dsh-frontgate: internal error\n");
      else res.destroy();
    });
  };
  const serverOptions = { connectionsCheckingInterval: 5e3, headersTimeout: 1e4, requestTimeout: 3e4 };
  const server = tlsOptions ? https2.createServer({ ...tlsOptions, ...serverOptions }, requestListener) : http2.createServer(serverOptions, requestListener);
  server.maxConnections = 1024;
  const peers = /* @__PURE__ */ new Map();
  if (maxConnectionsPerPeer > 0) server.on("connection", (socket) => {
    const peer = String(socket.remoteAddress || "unknown").replace(/^::ffff:/, "");
    const count = peers.get(peer) ?? 0;
    if (count >= maxConnectionsPerPeer) {
      socket.destroy();
      return;
    }
    peers.set(peer, count + 1);
    socket.once("close", () => {
      const remaining = (peers.get(peer) ?? 1) - 1;
      if (remaining <= 0) peers.delete(peer);
      else peers.set(peer, remaining);
    });
  });
  let shuttingDown = false;
  function track(connection, token) {
    if (connection.destroyed) return false;
    const expiresAt = Number(token.split(".")[2]) * 1e3;
    const entry = { digest: sessionDigest(token), legacy: isLegacyToken(token) };
    active.set(connection, entry);
    const arm = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        connection.destroy();
        return;
      }
      entry.timer = setTimeout(arm, Math.min(remaining, 6e4));
      entry.timer.unref();
    };
    connection.once("close", () => {
      if (entry.timer) clearTimeout(entry.timer);
      active.delete(connection);
    });
    arm();
    return !connection.destroyed;
  }
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    try {
      const token = cookieValue(req.headers.cookie, COOKIE);
      if (!token || !sessions.valid(token)) {
        rejectUpgrade(socket, 401);
        return;
      }
      if (!sameOrigin(req, publicOrigin, useTls)) {
        logger.warn("websocket blocked: cross-origin upgrade from " + String(req.headers.origin || ""));
        rejectUpgrade(socket, 403);
        return;
      }
      if (!track(socket, token)) return;
      const chunks = head.length ? [head] : [];
      let pendingBytes = head.length;
      const onEarlyData = (chunk) => {
        pendingBytes += chunk.length;
        if (pendingBytes > 65536) {
          socket.destroy();
          return;
        }
        chunks.push(chunk);
      };
      const onEarlyEnd = () => {
        socket.destroy();
      };
      socket.on("data", onEarlyData);
      socket.once("end", onEarlyEnd);
      if (pendingBytes > 65536) {
        socket.destroy();
        return;
      }
      socket.resume();
      proxy.harnessCookie().then((cookie) => {
        if (shuttingDown || socket.destroyed || !sessions.valid(token)) return;
        socket.pause();
        socket.off("data", onEarlyData);
        socket.off("end", onEarlyEnd);
        proxy.forwardUpgrade(req, socket, Buffer.concat(chunks, pendingBytes), cookie);
      }).catch((err) => {
        if (socket.destroyed) return;
        logger.warn("websocket blocked: " + err.message);
        rejectUpgrade(socket, 503);
      });
    } catch (err) {
      logger.warn("upgrade error: " + err.message);
      socket.destroy();
    }
  });
  server.on("clientError", (_err, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    socket.destroy();
  });
  server.on("error", (err) => logger.warn("listener error: " + err.message));
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const connection of active.keys()) connection.destroy();
    proxy.destroy();
    const withConnections = server;
    if (typeof withConnections.closeAllConnections === "function") withConnections.closeAllConnections();
    server.close();
    releaseProfile();
  };
  ctx.effect(() => ctx.webServer.tapIndex(injectPolyfill), "dsh-frontgate: secure-context polyfill");
  let ready;
  ctx.effect(() => {
    ready = new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(listenPort, listenHost, () => {
        server.removeListener("error", reject);
        const address = server.address();
        const port = address && typeof address === "object" ? address.port : listenPort;
        logger.info("listening on " + (useTls ? "https" : "http") + "://" + listenHost + ":" + port + " -> " + targetOrigin);
        if (!isLoopbackHost(listenHost) && !useTls) {
          logger.warn("plaintext HTTP is exposed on " + listenHost + "; terminate TLS or use a VPN");
        }
        if (!isLoopbackHost(listenHost)) {
          logger.warn("use a dedicated hostname or IP: browser cookies are shared across ports");
        }
        if (cfg.trustProxy) {
          logger.warn("trustProxy is enabled; restrict access to this listener to trusted proxies; TCP peer limits apply to the proxy");
        }
        const bound = ctx.webServer.host;
        if (typeof bound === "string" && !isLoopbackHost(bound)) {
          logger.warn("harness is bound to " + bound + ", so it is reachable without this gate");
        }
        resolve();
      });
    });
    ready.catch((err) => {
      logger.warn("listen failed on " + listenHost + ":" + listenPort + ": " + err.message);
      shutdown();
    });
    return shutdown;
  }, "dsh-frontgate: listener");
  return {
    ready: () => ready ?? Promise.resolve(),
    address: () => server.address(),
    stop: shutdown
  };
}
export {
  Config,
  apply,
  hashPassword,
  inject,
  injectPolyfill,
  name,
  verifyPassword
};
