import { randomUUID } from 'node:crypto';
import childProcess from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { limitResponse, MAX_RESPONSE_BYTES } from '../response-limit.js';
export const github = 'https://github.com';
const origin = 'https://api.github.com';
const acceptJson = 'application/vnd.github+json';
const utf8 = new TextDecoder('utf-8', { fatal: true });
export function part(value) {
    if (!value || value === '.' || value === '..' || /[\0\r\n\\]/.test(value))
        throw new Error('Invalid GitHub path segment');
    return encodeURIComponent(value);
}
export const pathOf = (value) => value.split('/').map(part).join('/');
export function repository(name) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(name))
        throw new Error('Expected a repository in owner/name format');
    return '/repos/' + pathOf(name);
}
export function webUrl(value) {
    if (/[\0-\x20\\]/.test(value))
        throw new Error('Invalid GitHub URL');
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port)
        throw new Error('Expected an HTTPS GitHub URL');
    return url;
}
export class GithubError extends Error {
    status;
    constructor(status, message) {
        super('GitHub ' + status + ': ' + message);
        this.status = status;
    }
}
// A session owns its private, random temporary directories. Downloads are never
// served by an unauthenticated web route or written to a model-selected path.
export class Downloads {
    #closed = false;
    #paths = new Set();
    #pending = new Set();
    #bytes = 0;
    save(bytes, name, mime, signal) {
        if (this.#closed || this.#bytes + bytes.length > 128 * 1024 * 1024 || this.#paths.size + this.#pending.size >= 100) {
            throw new Error('GitHub download session closed or full. Reconnect to start a new session.');
        }
        if (!/^[\p{L}\p{N}_. -]{1,150}$/u.test(name) || name === '.' || name === '..')
            throw new Error('Expected a plain download filename');
        this.#bytes += bytes.length;
        const write = (async () => {
            signal.throwIfAborted();
            const dir = await mkdtemp(join(tmpdir(), 'dsh-github-'));
            this.#paths.add(dir);
            const file = join(dir, name);
            await writeFile(file, bytes, { flag: 'wx', mode: 0o600, signal });
            signal.throwIfAborted();
            return { file_name: name, mime_type: mime, file_id: randomUUID(), download_url: pathToFileURL(file).href };
        })();
        this.#pending.add(write);
        return write.finally(() => this.#pending.delete(write));
    }
    async close() {
        this.#closed = true;
        await Promise.allSettled(this.#pending);
        await Promise.all([...this.#paths].map(path => rm(path, { recursive: true, force: true })));
        this.#paths.clear();
    }
}
function signedHost(host) {
    return /^(?:[\w-]+\.)+(?:blob\.core\.windows\.net|actions\.githubusercontent\.com)$/.test(host)
        || ['objects.githubusercontent.com', 'private-user-images.githubusercontent.com', 'user-images.githubusercontent.com',
            'release-assets.githubusercontent.com', 'github-production-user-asset-6210df.s3.amazonaws.com'].includes(host);
}
/** One bounded API budget per tool invocation, shared by pages and redirects. */
export class Api {
    token;
    signal;
    downloads;
    cli;
    #requests = 0;
    #remaining = MAX_RESPONSE_BYTES;
    constructor(token, signal, downloads, cli = false) {
        this.token = token;
        this.signal = signal;
        this.downloads = downloads;
        this.cli = cli;
    }
    // Only the explicitly selected CLI account can use this fallback. Keep the
    // original identity even if the active gh account changes after connecting.
    async #cliRead(url, token, accept) {
        const args = ['api', '--hostname', 'github.com', '--include', '--method', 'GET', '-H', 'Accept: ' + accept, url.pathname + url.search];
        const output = await new Promise((resolve, reject) => {
            childProcess.execFile('gh', args, {
                encoding: 'buffer', signal: this.signal, maxBuffer: this.#remaining + 65536, windowsHide: true,
                env: { ...process.env, GH_TOKEN: token, GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GH_DEBUG: '', GH_NO_UPDATE_NOTIFIER: '1' },
            }, (error, stdout) => {
                if (error)
                    reject(new Error('GitHub CLI read failed. Check connectivity and gh auth status.'));
                else
                    resolve(stdout);
            });
        });
        this.signal.throwIfAborted();
        const split = output.indexOf('\r\n\r\n');
        const bytes = output.subarray(split + 4);
        if (split < 0 || split > 65536 || bytes.length > this.#remaining)
            throw new Error('Invalid or oversized GitHub CLI response');
        const header = output.subarray(0, split).toString();
        if (!/^HTTP\/[\d.]+ 2\d\d\b/.test(header))
            throw new Error('GitHub CLI request failed');
        const headers = new Headers();
        const link = /^link:\s*(.+)$/im.exec(header)?.[1];
        if (link)
            headers.set('link', link);
        this.#remaining -= bytes.length;
        return { bytes, headers };
    }
    async #request(url, options, download = false) {
        const api = url.origin === origin;
        const asset = url.origin === github && /^\/user-attachments\/assets\/[\w-]+$/.test(url.pathname);
        if (!api && !(download && (asset || signedHost(url.hostname))))
            throw new Error('Untrusted GitHub download host');
        for (const [key, value] of Object.entries(options.query ?? {})) {
            if (value !== undefined)
                url.searchParams.set(key, String(value));
        }
        const headers = new Headers({ accept: options.accept ?? acceptJson });
        if (options.body !== undefined)
            headers.set('content-type', 'application/json');
        this.signal.throwIfAborted();
        if (api || asset)
            headers.set('authorization', 'Bearer ' + (typeof this.token === 'function' ? await this.token() : this.token));
        for (let redirects = 0;; redirects++) {
            this.signal.throwIfAborted();
            if (++this.#requests > 100 || this.#remaining <= 0)
                throw new Error('GitHub request budget exceeded. Narrow the selection.');
            let response;
            try {
                response = await globalThis.fetch(url, {
                    method: options.method ?? 'GET', body: JSON.stringify(options.body), signal: this.signal, redirect: 'manual', headers,
                });
            }
            catch (error) {
                this.signal.throwIfAborted();
                if (this.cli && api && !download && !options.method && typeof this.token === 'string' && error instanceof TypeError) {
                    return this.#cliRead(url, this.token, options.accept ?? acceptJson);
                }
                throw error;
            }
            if (response.status >= 300 && response.status < 400) {
                await response.body?.cancel();
                const location = response.headers.get('location');
                if (!download || !location || redirects >= 3)
                    throw new Error('Unexpected GitHub redirect');
                url = webUrl(location);
                if (!signedHost(url.hostname))
                    throw new Error('Untrusted GitHub download redirect');
                // Never forward bearer credentials, cookies or other request headers.
                headers.delete('authorization');
                continue;
            }
            const limited = await limitResponse(response, this.#remaining, () => undefined);
            const bytes = Buffer.from(await limited.arrayBuffer());
            this.#remaining -= bytes.length;
            this.signal.throwIfAborted();
            if (!response.ok) {
                let message = response.statusText || 'Request failed';
                try {
                    message = JSON.parse(bytes.toString()).message || message;
                }
                catch { /* Ignore non-JSON error bodies. */ }
                throw new GithubError(response.status, String(message));
            }
            return { bytes, headers: response.headers };
        }
    }
    #url(path) {
        if (!path.startsWith('/') || /[?#\\]/.test(path))
            throw new Error('Invalid GitHub endpoint');
        return new URL(origin + path);
    }
    async json(path, options = {}) {
        const { bytes } = await this.#request(this.#url(path), options);
        return (bytes.length ? JSON.parse(utf8.decode(bytes)) : {});
    }
    async text(path, accept, query) {
        return utf8.decode(await this.raw(path, accept, query));
    }
    async raw(path, accept, query) {
        return (await this.#request(this.#url(path), { accept, query })).bytes;
    }
    async download(path) {
        const { bytes, headers } = await this.#request(typeof path === 'string' ? this.#url(path) : path, { accept: '*/*' }, true);
        return { bytes, mime: headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream' };
    }
    async list(path, query = {}, key, limit = Infinity, accept) {
        const results = [];
        const size = query.per_page ?? Math.min(limit, 100);
        for await (const items of this.pages(path, { ...query, per_page: size }, key, accept)) {
            results.push(...items.slice(0, limit - results.length));
            if (results.length >= limit)
                break;
        }
        return results;
    }
    async *pages(path, query, key, accept) {
        for (let page = Number(query.page ?? 1);; page++) {
            const { bytes, headers } = await this.#request(this.#url(path), { query: { per_page: 100, ...query, page }, accept });
            const data = JSON.parse(utf8.decode(bytes));
            const items = key ? data[key] : data;
            if (!Array.isArray(items))
                throw new Error('Expected a GitHub result list');
            yield items;
            // Keep requests on the original path even if a Link header points elsewhere.
            if (!items.length || !/;\s*rel="next"/.test(headers.get('link') ?? ''))
                return;
        }
    }
    async graphql(query, variables) {
        const result = await this.json('/graphql', { method: 'POST', body: { query, variables } });
        if (result.errors?.length || !result.data)
            throw new Error(result.errors?.[0]?.message ?? 'GitHub GraphQL returned no data');
        return result.data;
    }
}
