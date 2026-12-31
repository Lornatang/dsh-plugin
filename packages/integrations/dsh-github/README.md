---
description: "GitHub tools for DSH with code search, pull requests, issues, Actions, approved writes and optional MCP discovery."
kind: "package-bundle"
---

# @lornatang/dsh-github

Requires DSH `>=0.4.0-rc.2`.

English | [中文](README.zh.md)

## Summary

`dsh-github` brings repository search, code review, issue triage, Actions debugging and publishing to DeepSeek Harness. The default profile provides 89 tools modeled on the GitHub connector in Codex. It connects directly to GitHub with your own credentials. You can also use GitHub’s hosted MCP server.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Install into the DSH profile where you want to use GitHub.

```text
dsh plugin --profile <name> add @lornatang/dsh-github
dsh plugin --profile <name> remove @lornatang/dsh-github
```

Versioned tarballs, when available, are listed in [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases). Restart DSH after adding or removing the bundle, then open Settings → GitHub in a Web profile.

### Connect GitHub

Choose **Connect with GitHub** to open GitHub in a browser. Enter the one-time code shown in DSH, review the requested permissions, and approve the application; DSH completes the connection automatically. This does not require `gh` or a manually created token. GitHub's device flow requires the short code; it is not a personal access token. Cancelling a pending authorization preserves and restores the previous connection.

Choose **Connect with GitHub CLI** after running `gh auth login` on the DSH host. The plugin reads the `github.com` token from `gh` and only remembers the connection method. In this mode a GitHub API GET that fails at the network layer can fall back to `gh api` under the same identity. Downloads, authorization refusals and writes are never retried through the CLI.

Alternatively, paste a GitHub personal access token into the password field and choose **Connect with token**. The bridge tests the connection before replacing the saved credential. It stores the token in an encrypted profile file; the settings page never returns it. Give the token the repository access and permissions needed for the requested work. If the connection fails, the previous saved credential is retained.

For a headless host, configure `credentialSource: env` and provide `GITHUB_TOKEN` to the DSH process, or set `credentialSource: gh` to use an already authenticated `gh`. The configured source takes precedence over the saved connection at startup.

### What you get

Settings → GitHub shows the active mode, account when available and tool count. Once connected, open the GitHub icon in the composer to insert an editable prompt about repository authentication, pull request review or a seven-day change summary. You decide when to send it.

The default tool names use `mcp__github__<name>`. The 48 reads return structured results. All 41 writes require DSH approval. Read-only mode and hosts without an approval hook omit write tools. GitHub still enforces your token and repository permissions.

| Task | Representative tools |
|---|---|
| Find a repository or read code | `list_repositories`, `search`, `fetch`, `fetch_file`, `compare_commits` |
| Triage issues | `search_issues`, `fetch_issue`, `update_issue`, `add_issue_labels` |
| Review changes | `get_pr_info`, `fetch_pr_patch`, `list_pull_request_review_threads`, `add_review_to_pr`, `resolve_review_thread` |
| Diagnose CI | `fetch_commit_workflow_runs`, `fetch_workflow_run_jobs`, `fetch_workflow_job_logs`, `download_workflow_artifact`, `rerun_failed_workflow_run_jobs` |
| Publish changes | `create_branch`, `create_blob`, `create_tree`, `create_commit`, `update_ref`, `create_pull_request`, `merge_pull_request` |

For a multi-file change, base the tree on the current commit and pass the old branch SHA as `expected_sha` to `update_ref`. GitHub checks the lease atomically. Re-read the branch after a conflict. Pass `expected_head_sha` when merging a reviewed PR.

**Upgrading an MCP profile** — The default endpoint and toolsets now select Codex-style arguments. Set `toolMode: mcp` before updating if your agents depend on MCP names such as `push_files` or the server’s `owner` and `repo` fields. A custom endpoint or toolset selection keeps MCP discovery in auto mode. Only use trusted servers. The bridge treats every MCP tool without `readOnlyHint: true` as a write.

### Credentials

The saved source and, when applicable, personal access or OAuth access and refresh tokens are stored in an AES-256-GCM envelope under `<profile>/data/`. Expiring OAuth access tokens are refreshed when needed. The file path is authenticated data. Decrypted sessions are type-checked on load and malformed fields are dropped. The 32-byte key comes from the operating-system credential store through `@napi-rs/keyring`, or from `DSH_GITHUB_ENCRYPTION_KEY` as standard Base64 for exactly 32 bytes. There is no plaintext fallback. On POSIX the file is restricted to `0600`, the data directory to `0700`, and symlinks, unsafe ownership and hard links are checked. On Windows, restrict the profile directory with ACLs. The reader also verifies that the opened file still matches the checked file.

For a headless host without an available credential store, set a persistent `DSH_GITHUB_ENCRYPTION_KEY` before saving a connection; keep the key and profile path across restarts. Disconnect removes the local encrypted file and keyring entry and unregisters tools; it does not revoke a GitHub token or sign out of `gh`. Use one DSH process per profile because this package does not coordinate concurrent writers.

### Configuration

The bundled row sets the defaults below. A profile can override them in its patch:

```yaml
# $DSH_HOME/profiles/web/cordis.patch.yml
- id: github
  config:
    serverName: github
    toolMode: auto
    url: 'https://api.githubcopilot.com/mcp/'
    toolsets: 'context,repos,issues,pull_requests,users,actions'
    readOnly: false
    credentialSource: saved
    oauthClientId: 'Ov23liyuutYTU29KMjVg'
    oauthScopes: ''
```

| Field | Default | Meaning |
|---|---|---|
| `serverName` | `github` | Tool namespace and credential identity; 1–64 letters, numbers, hyphens or underscores. |
| `toolMode` | `auto` | Use `codex` for the built-in catalog or `mcp` for server discovery. Explicit `codex` requires the default endpoint and toolsets. |
| `url` | `https://api.githubcopilot.com/mcp/` | GitHub MCP endpoint. HTTPS is required except for loopback HTTP. |
| `toolCallTimeoutMs` | `60000` | Connection, discovery and tool-call timeout in milliseconds. |
| `toolsets` | `context,repos,issues,pull_requests,users,actions` | Comma-separated toolsets passed in `X-MCP-Toolsets`. |
| `readOnly` | `false` | Register only read tools. MCP requests also send `X-MCP-Readonly: true`. |
| `credentialSource` | `saved` | `saved`, `env` (`GITHUB_TOKEN`), or `gh` (GitHub CLI). |
| `oauthClientId` | bundled app ID | Public client ID of the device-flow-enabled GitHub OAuth app. `DSH_GITHUB_OAUTH_CLIENT_ID` is used when this field is empty. |
| `oauthScopes` | `''` | Extra OAuth scopes requested on top of the defaults, comma- or space-separated (for example `project, read:packages`). Must be valid GitHub OAuth scope names. |

#### Browser sign-in setup for maintainers

The package includes the public Client ID of its registered OAuth app, so ordinary users do not need to register an app. To use a different app, register an OAuth app in GitHub Developer Settings, with this repository as its homepage and `http://127.0.0.1/callback` as its required callback URL, and enable **Device Flow**. The callback URL is not used by device flow. Override `oauthClientId` with that app's public Client ID, or set it to an empty string and provide `DSH_GITHUB_OAUTH_CLIENT_ID` to the DSH process. No client secret is needed for this flow. See [GitHub's device-flow documentation](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow).

The browser flow initially requests the OAuth scopes `repo`, `read:org`, `workflow`, `read:user`, `notifications`, `read:project`, `gist`, and `security_events`; `workflow` is required to create or update files under `.github/workflows`, `read:user` covers profile tools such as `get_me`, `notifications` covers the notifications toolset, `read:project` covers the projects toolset, `gist` covers the gists toolset, and `security_events` covers code-scanning, Dependabot, and secret-protection alerts. Set `oauthScopes` to request additional scopes such as `project`, `read:packages`, or `user:email`. Sessions authorized before a scope was requested must connect again once to grant it, and a refused workflow write shows the same reconnect guidance. These can grant broad access, including private repositories, subject to GitHub account and organization policies. GitHub shows the requested permissions before the user authorizes them. The settings page shows the credential source and the granted scopes while connected. If a tool needs another scope, the tool call fails with a message and the settings page shows the requested scopes with a **Reconnect now** button. Reconnect to review them on GitHub, then retry the operation. The plugin does not automatically retry writes, and DSH approval still applies.

MCP requests stay on the configured origin and do not follow redirects automatically. Browser authorization and token exchange use GitHub’s OAuth endpoints. MCP responses are limited to 16 MiB and discovery to 8 MiB, 100 pages and 1,000 tools. Connection-route request bodies are limited to 8 KiB and must arrive within 5 seconds. Structured output is validated in a bounded pool of isolated workers; a validator that cannot be stopped is abandoned without blocking later calls.

### Troubleshooting

- **Browser sign-in is unavailable** — check that the configured OAuth app client ID is present and device flow is enabled. Restart DSH after changing the profile configuration or process environment.
- **Refreshed credentials could not be saved** — keep DSH running and restore access to the profile's secure storage; the plugin retries saving on the next request. Closing DSH before the save succeeds may require browser authorization again.
- **GitHub CLI is unavailable or not authenticated** — install `gh` on the DSH host and run `gh auth login`, or use a personal access token.
- **Connection fails or tools are missing** — check network access to `api.github.com` or the configured MCP endpoint, account and organization policies, token permissions, selected toolsets, and the DSH log. Select a Connect button to retry.
- **Secure key storage is unavailable** — unlock the system credential store or set `DSH_GITHUB_ENCRYPTION_KEY` to a persistent Base64-encoded 32-byte key.
- **Stored credentials cannot be decrypted** — restore the original key and profile path, or remove the saved credential and reconnect.
- **A write is denied** — check DSH's approval channel and policies as well as the GitHub account or token permissions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The host authenticates the DSH owner and checks the request origin on the connection routes. The bridge verifies a GitHub identity or discovers MCP tools before saving a new connection. Disconnect cancels active requests, unregisters the tools and clears local credentials and temporary downloads.

| Source | Contents |
|---|---|
| `cordis.patch.yml` | Profile row and defaults. |
| `src/index.ts` | Host entry, route binding and approval policy. |
| `src/config.ts` | Configuration schema and defaults. |
| `src/bridge.ts` | Credentials, mode selection, connection lifecycle and tool registration. |
| `src/connector/` | Tool schemas, GitHub REST and GraphQL operations, result mapping and temporary downloads. |
| `src/oauth.ts` | GitHub device authorization and access-token refresh. |
| `src/transport.ts`, `src/response-limit.ts` | Origin restriction, headers and response limits. |
| `src/store.ts` | Encrypted credential file and host keyring. |
| `src/routes.ts` | Connection routes authenticated by the DSH host. |
| `src/output-validator.ts`, `src/output-validator-worker.ts` | Pooled, worker-isolated validation of structured output with bounded cleanup. |
| `src/client/index.tsx` | GitHub settings and composer actions. |
| `tests/*.test.mjs` | Connector contracts, API requests, MCP, credentials, lifecycle and approval tests. |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [GitHub REST API](https://docs.github.com/en/rest), [Git ref updates](https://docs.github.com/en/graphql/reference/git) and [review threads](https://docs.github.com/en/graphql/reference/pulls).
- [GitHub MCP Server](https://github.com/github/github-mcp-server) and [remote server configuration](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md).
- [GitHub personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
- [DeepSeek Harness configuration catalog](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/config-catalog.md).
- [CHANGELOG.md](CHANGELOG.md), [NOTICE](NOTICE), and [Apache-2.0 license](LICENSE).

-----

<a id="model-experience"></a>
## Model Experience

The model sees the registered GitHub tool names, descriptions and input schemas. Results are returned as tool content; the settings page and credentials are not part of the model prompt. Requests to change GitHub can trigger DSH approval.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **GitHub authorization policies** — GitHub may impose account, organization or MCP access restrictions on the bundled OAuth app.
- **One connection per profile row** — the Web routes use a fixed prefix, so the settings page assumes one GitHub bridge per profile.
- **Account visibility** — OAuth and personal tokens see repositories accessible to the current GitHub identity. [GitHub App installation endpoints](https://docs.github.com/en/rest/apps/installations) require a GitHub App user token. The plugin has no access to OpenAI's installation list or code indexing status. Index enrichment options are accepted for compatibility and no index status is inferred.
- **Files and limits** — Tool calls share a 16 MiB decoded response budget and a 100-request cap per invocation. Downloaded archives and attachments use local `file:` URIs on the DSH host. Copy needed files before disconnecting. At most 100 files and 128 MiB are kept per connection.
- **Server-defined MCP capabilities** — tool names, schemas and read-only hints can change; server hints are not a security boundary for an untrusted endpoint.
- **No automatic recovery guarantee** — if the connection closes or a request fails, reconnect from Settings or restart the configured headless source.
- **Credentials are tied to profile path and key** — moving the profile or changing the key makes saved state unreadable. Disconnect does not revoke upstream credentials.
- **Plain-text rendering** — non-text MCP content is represented by a type placeholder, not displayed as native media.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

`npm run build` cleans and compiles the host and client, then bundles the client into `lib/client.js`. `lib` is committed. `npm run typecheck` checks both TypeScript projects; `npm test` builds and runs the mock-backed tests. `npm run test:dsh` installs the packed bundle into a temporary real DSH profile, checks host authentication and the encrypted credential file, and exercises the settings and composer in Chrome when available. Set `DSH_TEST_BINARY` and `CHROME_PATH` for non-default locations. Node.js 22.19 or newer is required.

</details>
