window.__ModuleLoader__.load({id:"@lornatang/dsh-github",factory:(require)=>{
var module={exports:{}};var exports=module.exports;
"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.inject = exports.name = void 0;
exports.GithubSettings = GithubSettings;
exports.apply = apply;
const React = __importStar(require("react"));
const h = React.createElement;
const prefix = '/plugins/github';
const STATUS_TIMEOUT_MS = 10_000;
function GithubIcon({ size = 20 }) {
    return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'currentColor', 'aria-hidden': true }, h('path', { d: 'M8 1.3a6.665 6.665 0 0 1 5.413 10.56 6.677 6.677 0 0 1-3.288 2.432c-.333.067-.458-.142-.458-.316 0-.226.008-.942.008-1.834 0-.625-.208-1.025-.45-1.233 1.483-.167 3.042-.734 3.042-3.292a2.58 2.58 0 0 0-.684-1.792c.067-.166.3-.85-.066-1.766 0 0-.559-.184-1.834.683a6.186 6.186 0 0 0-1.666-.225c-.567 0-1.134.075-1.667.225-1.275-.858-1.833-.683-1.833-.683-.367.916-.134 1.6-.067 1.766a2.594 2.594 0 0 0-.683 1.792c0 2.55 1.55 3.125 3.033 3.292-.192.166-.367.458-.425.891-.383.175-1.342.459-1.942-.55-.125-.2-.5-.691-1.025-.683-.558.008-.225.317.009.442.283.158.608.75.683.941.133.376.567 1.092 2.242.784 0 .558.008 1.083.008 1.242 0 .174-.125.374-.458.316a6.662 6.662 0 0 1-4.559-6.325A6.665 6.665 0 0 1 8 1.3Z' }));
}
const listeners = new Set();
function publish(value) {
    for (const update of listeners)
        update(value);
}
const prompts = [
    ['Explain authentication', 'Use GitHub to explain this repository’s authentication flow. Trace the code and docs, including how credentials and tokens are handled.'],
    ['Review a pull request', 'Use GitHub to review this pull request. Summarize the changes, risks, and missing tests. Cite specific files and lines.'],
    ['Summarize the last 7 days', 'Use GitHub to summarize commits and merged pull requests from the last 7 days for stakeholders. Cover shipped changes, risks, and next steps.'],
];
function GithubShortcuts({ inputActions, useInput }) {
    const [ready, setReady] = React.useState(false);
    const [changed, setChanged] = React.useState(false);
    const menuId = React.useId();
    const menu = React.useRef(null);
    const span = React.useRef(null);
    const editable = useInput(input => input.phase === 'plain');
    React.useEffect(() => {
        let controller;
        let timer;
        const update = (value) => {
            controller?.abort();
            window.clearTimeout(timer);
            setReady(value.status === 'ready');
            if (value.status === 'connecting' || value.status === 'authorizing')
                timer = window.setTimeout(refresh, 3000);
        };
        const refresh = () => {
            controller?.abort();
            controller = new AbortController();
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(STATUS_TIMEOUT_MS)]);
            void api('/status', undefined, signal).then(value => { if (!signal.aborted)
                update(value); }).catch(() => undefined);
        };
        listeners.add(update);
        refresh();
        window.addEventListener('focus', refresh);
        return () => {
            controller?.abort();
            window.clearTimeout(timer);
            listeners.delete(update);
            window.removeEventListener('focus', refresh);
        };
    }, []);
    if (!ready)
        return null;
    const prepare = (event) => {
        const target = menu.current;
        if (!target)
            return;
        const rect = event.currentTarget.getBoundingClientRect();
        target.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 296)) + 'px';
        target.style.bottom = Math.max(8, window.innerHeight - rect.top + 6) + 'px';
        setChanged(false);
        span.current = inputActions.captureInsertion();
    };
    const insert = (text) => {
        const saved = span.current;
        // Insert after a selection. Never replace existing text, references or a newer revision.
        if (saved && inputActions.insertText((saved.end ? ' ' : '') + text, { ...saved, start: saved.end })) {
            menu.current?.hidePopover();
        }
        else
            setChanged(true);
    };
    return h(React.Fragment, null, h('button', { type: 'button', 'data-dsh-github-shortcuts': '', disabled: !editable, className: 'dsg-trigger', title: 'GitHub',
        'aria-label': 'GitHub prompts', popoverTarget: menuId, onClick: prepare }, h(GithubIcon, { size: 21 })), h('div', { ref: menu, id: menuId, popover: 'auto', 'data-dsh-github-prompts': '', className: 'dsg-prompts', role: 'group', 'aria-label': 'GitHub prompts' }, h('strong', null, 'GitHub'), ...prompts.map(([title, text]) => h('button', { key: title, type: 'button', title: text, onClick: () => insert(text) }, title)), changed ? h('div', { role: 'status' }, 'Draft changed. Reopen GitHub to try again.') : null));
}
if (typeof document !== 'undefined' && !document.querySelector('style[data-dsh-github]')) {
    const style = document.createElement('style');
    style.setAttribute('data-dsh-github', '');
    style.textContent = `
.dsg-trigger{display:inline-grid;place-items:center;border:0;color:inherit;background:transparent;width:30px;height:30px;cursor:pointer;border-radius:8px;padding:0;flex:none}
.dsg-trigger:hover,.dsg-prompts button:hover,.dsg-prompts button:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent)}
.dsg-trigger:disabled{opacity:.45;cursor:default}
.dsg-prompts{box-sizing:border-box;margin:0;inset:auto;width:min(288px,calc(100vw - 16px));max-height:65vh;padding:6px;border-radius:13px;border:1px solid color-mix(in srgb,currentColor 14%,transparent);color:var(--text-primary,CanvasText);background:var(--bg-popover,Canvas);box-shadow:0 6px 30px #0002;font:13px/1.45 system-ui}
.dsg-prompts strong,.dsg-prompts [role=status]{display:block;padding:7px 10px;opacity:.7;font-size:12px}
.dsg-prompts button{display:block;cursor:pointer;width:100%;border:0;background:transparent;text-align:left;border-radius:8px;padding:9px 10px;color:inherit;font:inherit}
.dsg-root{box-sizing:border-box;max-width:820px;margin:auto;padding:24px 28px 36px;font-size:14px;line-height:1.55;color:inherit}
.dsg-root *{box-sizing:border-box}.dsg-root h2,.dsg-root h3,.dsg-root p{margin:0}.dsg-head{display:flex;align-items:center;gap:14px;margin-bottom:24px}
.dsg-logo{display:grid;place-items:center;width:46px;height:46px;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:12px;font:700 23px system-ui;background:color-mix(in srgb,currentColor 4%,transparent)}
.dsg-title{font-size:23px;font-weight:700}.dsg-sub{opacity:.68;font-size:13px;margin-top:3px!important}.dsg-label{font-size:11px;letter-spacing:.09em;text-transform:uppercase;opacity:.6;margin-bottom:9px!important;font-weight:700}
.dsg-card{border:1px solid color-mix(in srgb,currentColor 15%,transparent);border-radius:13px;background:color-mix(in srgb,currentColor 2.5%,transparent);padding:18px}
.dsg-status{display:flex;align-items:center;gap:12px}.dsg-dot{width:10px;height:10px;border-radius:50%;background:#e6a23c;flex:none}.dsg-dot.ready{background:#2dbb87}.dsg-dot.error{background:#e15c5c}
.dsg-status-copy{flex:1;min-width:0}.dsg-status-copy strong{display:block}.dsg-count{font-size:12px;opacity:.65;white-space:nowrap}.dsg-note{font-size:13px;opacity:.7;margin-top:14px!important}
.dsg-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px}.dsg-button{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:7px 14px;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:9px;background:color-mix(in srgb,currentColor 5%,transparent);color:inherit;font:600 13px system-ui;text-decoration:none;cursor:pointer}
.dsg-button.primary{background:#4779ed;color:white;border-color:#4779ed}.dsg-button:disabled{opacity:.45;cursor:not-allowed}.dsg-button:focus-visible,.dsg-input:focus-visible{outline:2px solid #7196ff;outline-offset:2px}.dsg-error{margin-top:14px!important;padding:10px 12px;border-radius:9px;background:rgba(230,89,89,.1);color:#e56b6b;overflow-wrap:anywhere}
.dsg-auth{margin-top:16px;padding:14px;border:1px solid color-mix(in srgb,currentColor 15%,transparent);border-radius:9px}.dsg-code{display:inline-block;margin-top:8px;font:700 22px ui-monospace,monospace;letter-spacing:.08em;user-select:all}
.dsg-separator{border:0;border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);margin:20px 0}.dsg-input{width:100%;margin-top:8px;padding:9px 11px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px;background:transparent;color:inherit;font:inherit}.dsg-help{margin-top:18px!important;font-size:12px;opacity:.7}.dsg-help a{color:inherit}@media(max-width:640px){.dsg-root{padding:18px 16px 28px}.dsg-count{white-space:normal;text-align:right}}
`;
    document.head.appendChild(style);
}
async function api(path, body, signal) {
    const response = await fetch(prefix + path, body === undefined ? { method: 'GET', cache: 'no-store', signal } : {
        method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = await response.text();
    let value;
    try {
        value = text ? JSON.parse(text) : undefined;
    }
    catch {
        value = undefined;
    }
    if (!response.ok || !value?.ok)
        throw new Error(value?.error || `HTTP ${String(response.status)}`);
    return value;
}
function GithubSettings() {
    const [snapshot, setSnapshot] = React.useState();
    const [error, setError] = React.useState('');
    const [token, setToken] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [copied, setCopied] = React.useState(false);
    const statusRequest = React.useRef(null);
    const pendingAction = React.useRef(null);
    const cancelRefresh = React.useCallback(() => {
        const request = statusRequest.current;
        if (!request)
            return;
        statusRequest.current = null;
        window.clearTimeout(request.timer);
        request.controller.abort();
    }, []);
    const refresh = React.useCallback(async (replace = false) => {
        if (pendingAction.current || document.hidden)
            return;
        if (statusRequest.current) {
            if (!replace)
                return;
            cancelRefresh();
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            if (statusRequest.current !== request)
                return;
            cancelRefresh();
            setError('GitHub status request timed out');
        }, STATUS_TIMEOUT_MS);
        const request = { controller, timer };
        statusRequest.current = request;
        try {
            const value = await api('/status', undefined, controller.signal);
            if (statusRequest.current !== request)
                return;
            setSnapshot(value);
            publish(value);
            setError('');
        }
        catch (err) {
            if (statusRequest.current === request)
                setError(err instanceof Error ? err.message : 'Unable to load status');
        }
        finally {
            if (statusRequest.current === request) {
                window.clearTimeout(timer);
                statusRequest.current = null;
            }
        }
    }, [cancelRefresh]);
    React.useEffect(() => {
        // Pause background polling while the tab is hidden; refresh on return.
        let timer;
        const stop = () => {
            if (timer !== undefined) {
                window.clearInterval(timer);
                timer = undefined;
            }
            cancelRefresh();
        };
        const start = () => { if (timer === undefined) {
            void refresh();
            timer = window.setInterval(() => { void refresh(); }, 3000);
        } };
        const onVisibility = () => { if (document.hidden)
            stop();
        else
            start(); };
        if (!document.hidden)
            start();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            stop();
            pendingAction.current = null;
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [cancelRefresh, refresh]);
    const act = async (action, input) => {
        if (pendingAction.current)
            return;
        const request = Symbol();
        pendingAction.current = request;
        cancelRefresh();
        setBusy(true);
        setError('');
        try {
            const value = await api(`/${action}`, input);
            if (pendingAction.current !== request)
                return;
            setSnapshot(value);
            publish(value);
            if (action === 'connect')
                setToken('');
        }
        catch (err) {
            if (pendingAction.current === request)
                setError(err instanceof Error ? err.message : 'Connection failed');
        }
        finally {
            if (pendingAction.current === request) {
                pendingAction.current = null;
                setBusy(false);
            }
        }
    };
    const connectOAuth = () => { window.open('https://github.com/login/device', '_blank', 'noopener,noreferrer'); void act('connect', { source: 'oauth' }); };
    const copyCode = () => {
        const code = snapshot?.authorization?.userCode;
        if (!code || !navigator.clipboard)
            return;
        void navigator.clipboard.writeText(code).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => undefined);
    };
    const sourceLabels = { oauth: 'GitHub OAuth', token: 'personal access token', gh: 'GitHub CLI', env: 'GITHUB_TOKEN environment variable' };
    const status = snapshot?.status ?? 'loading';
    const labels = { loading: 'Loading', idle: 'Not connected', connecting: 'Connecting', authorizing: 'Waiting for GitHub authorization', ready: 'Connected', error: 'Connection failed' };
    const connecting = busy || status === 'connecting' || status === 'authorizing';
    return h('div', { className: 'dsg-root', 'data-dsh-github-settings': '' }, h('header', { className: 'dsg-head' }, h('div', { className: 'dsg-logo' }, h(GithubIcon, { size: 36 })), h('div', null, h('h2', { className: 'dsg-title' }, 'GitHub'), h('p', { className: 'dsg-sub' }, 'Review pull requests, triage issues, debug Actions and publish changes.'))), h('p', { className: 'dsg-label' }, 'Connection'), h('section', { className: 'dsg-card' }, h('div', { className: 'dsg-status', role: 'status', 'aria-live': 'polite' }, h('span', { className: `dsg-dot ${status}` }), h('div', { className: 'dsg-status-copy' }, h('strong', null, labels[status], status === 'ready' && snapshot?.login ? ' · @' + snapshot.login : ''), snapshot?.toolMode ? h('span', { className: 'dsg-sub' }, snapshot.toolMode === 'codex' ? 'GitHub API · Codex tools' : 'GitHub MCP') : null), h('span', { className: 'dsg-count' }, `${String(snapshot?.toolCount ?? 0)} tools available`)), h('p', { className: 'dsg-note' }, snapshot?.readOnly ? 'Read-only mode is enabled.' : 'Agents use your GitHub permissions. Write operations require approval.'), status === 'ready' && snapshot?.source ? h('p', { className: 'dsg-note' }, `Credential: ${sourceLabels[snapshot.source] ?? snapshot.source}${snapshot.scopes?.length ? ` · granted scopes: ${snapshot.scopes.join(', ')}` : ''}`) : null, error || snapshot?.error ? h('p', { className: 'dsg-error', role: 'alert' }, error || snapshot?.error) : null, snapshot?.warning ? h('p', { className: 'dsg-error', role: 'alert' }, snapshot.warning) : null, snapshot?.requiredScopes?.length ? h('div', { className: 'dsg-error', role: 'alert' }, h('p', null, `GitHub requires additional permissions: ${snapshot.requiredScopes.join(', ')}. Reconnect to review them on GitHub, then retry the operation.`), h('div', { className: 'dsg-actions' }, h('button', { className: 'dsg-button', disabled: connecting || !snapshot?.oauthAvailable, onClick: connectOAuth }, 'Reconnect now'))) : null, h('div', { className: 'dsg-actions' }, h('button', { className: 'dsg-button primary', disabled: connecting || !snapshot?.oauthAvailable, onClick: connectOAuth }, 'Connect with GitHub'), h('button', { className: 'dsg-button', disabled: connecting, onClick: () => { void act('connect', { source: 'gh' }); } }, 'Connect with GitHub CLI'), status !== 'idle' && status !== 'loading' ? h('button', { className: 'dsg-button', disabled: busy, onClick: () => { void act(status === 'authorizing' ? 'cancel' : 'disconnect', {}); } }, status === 'authorizing' ? 'Cancel' : 'Disconnect') : null, h('button', { className: 'dsg-button', disabled: busy, onClick: () => { void refresh(true); } }, 'Refresh status')), snapshot && !snapshot.oauthAvailable ? h('p', { className: 'dsg-note' }, 'Browser sign-in is unavailable. Ask the plugin administrator to configure it.') : null, status === 'authorizing' && snapshot?.authorization ? h('div', { className: 'dsg-auth' }, h('p', null, 'Enter this one-time code on GitHub, then approve the requested access:'), h('code', { className: 'dsg-code' }, snapshot.authorization.userCode), h('div', { className: 'dsg-actions' }, h('a', { className: 'dsg-button', href: 'https://github.com/login/device', target: '_blank', rel: 'noopener noreferrer' }, 'Open GitHub'), h('button', { className: 'dsg-button', onClick: copyCode }, copied ? 'Copied' : 'Copy code')), h('p', { className: 'dsg-note' }, 'The connection will continue automatically after authorization.')) : null, h('p', { className: 'dsg-note' }, 'GitHub CLI must be installed and signed in on the DSH host.'), h('hr', { className: 'dsg-separator' }), h('label', { htmlFor: 'dsg-token' }, 'Or use a GitHub personal access token'), h('input', { id: 'dsg-token', className: 'dsg-input', type: 'password', autoComplete: 'off', value: token, onChange: (event) => setToken(event.target.value) }), h('div', { className: 'dsg-actions' }, h('button', { className: 'dsg-button', disabled: connecting || !token.trim(), onClick: () => { void act('connect', { source: 'token', token }); } }, 'Connect with token')), h('p', { className: 'dsg-note' }, 'The token is encrypted in this profile using the host credential store.')), h('p', { className: 'dsg-help' }, h('a', { href: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens', target: '_blank', rel: 'noopener noreferrer' }, 'Learn about GitHub token permissions')));
}
exports.name = '@lornatang/dsh-github';
exports.inject = ['slots'];
function apply(ctx) {
    ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'github', order: 32, label: 'GitHub' }, GithubSettings));
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'github' }, GithubIcon));
    ctx.slots.inject('conversation.input.left', () => ctx.slots.register({ name: 'conversation.input.left', id: exports.name, order: 32 }, GithubShortcuts));
}

return module.exports;
}});
