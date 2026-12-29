# Changelog

## 0.1.27 - 2026-12-30

- Fix intermittent reconnect prompts after concurrent requests refresh and rotate OAuth credentials on Node.js 22.19.

## 0.1.26 - 2026-12-29

- Require DeepSeek Harness `>=0.4.0-rc.2` and update the development dependencies to match the rc.2 host.
- Reopen the Jira board in browser checks when a startup dialog interrupts navigation.

## 0.1.25 - 2026-12-26

- Require DeepSeek Harness `>=0.4.0-alpha.1`. Upgrade DSH before installing this release.
- Move the default Cloud connection to [Atlassian MCP v2](https://support.atlassian.com/atlassian-ai-gateway/docs/how-to-upgrade-from-atlassian-mcp-v1-to-atlassian-mcp-v2). Sign in again in Settings after upgrading. Custom, tenant-specific and self-hosted endpoints keep their settings.
- Discover the v2 Jira project and workflow tools and use the parameters advertised by the server.

## 0.1.24 - 2026-12-20

- Report the installed package version in the MCP handshake instead of a stale 0.1.15 identifier.
- Update the MCP SDK to 1.32.3 and test Cloud, self-hosted services and legacy settings migration on DSH 0.3.0-rc.4.

## 0.1.23 - 2026-12-15

- Align the build dependencies with DeepSeek Harness 0.3.0-rc.2 and verify compatibility with that release.

## 0.1.22 - 2026-12-14

- Align the build dependencies with DeepSeek Harness 0.3.0-rc.1 and verify Cloud MCP and self-hosted REST on that release.

## 0.1.21 - 2026-12-02

- Reclaim output validation workers after 60 seconds of inactivity.

## 0.1.20 - 2026-11-25

- Reuse credential writes, Jira search fallback state, and REST connection cleanup.

## 0.1.19 - 2026-11-23

- Remove unreachable connection settings branches and an unused icon from the Jira client.

## 0.1.18 - 2026-11-23

- Use host authentication for connector routes. Requires DeepSeek Harness 0.2.3-alpha.2 or newer.

## 0.1.17 - 2026-11-23

- Validate connector tool output in a worker and enforce limits on discovered tools and returned data.
- Clean up the connector and its registered tools if initialization fails.
- Publish from the shared repository using npm Trusted Publishing.

## 0.1.16 - 2026-11-21

- Move the source and release metadata to the shared dsh-plugin repository.

## 0.1.15 - 2026-11-19

- Serialize connection replacement and refresh the Jira site cache when the connection changes.
- Apply connection settings only after saving them and use the same Jira resource parser during connection and board loading.

## 0.1.14 - 2026-11-19

- Reuse the site resolved while connecting for the first Jira board render, removing a duplicate accessibleatlassianresources MCP round-trip; the board still falls back to its own lookup when the cached site is stale.

## 0.1.13 - 2026-11-19

- Remove a duplicated request-target pre-check left over from the route hardening; malformed URLs still receive the same 400 response.
- Share one loopback-host predicate between the OAuth callback and the browser helper instead of two copies.
- Drop the unused OAuth provider logger option, the unused board availability helper and a redundant board options type.

## 0.1.12 - 2026-11-18

- Re-arm the OAuth callback listener when authorization starts, so a callback port that becomes available after a failed bind no longer leaves the published redirect URI pointing at port 0.
- Publish the authorization URL only while a callback wait is armed, preventing a browser flow that would land on an unbound listener and fail with HTTP 400.
- Reset the observed token snapshot after a successful credential invalidation, so the built-in re-authorization no longer fails with a stale-credentials conflict.
- Hold the shared session lease until an in-flight token exchange settles instead of releasing it from the client error hook, avoiding a spurious invalid-session-lock failure.
- Validate the site label reported by the server before caching it.
- Reject malformed percent-encoded issue keys with a 400 response and bound request-body reads with a deadline.
- Reflect saved connection settings in the live configuration instead of only in the planner draft.
- Include a GitHub release archive; this release is also published to npm.

## 0.1.11 - 2026-11-17

- Invalidate the cached Jira site whenever the connection is replaced and deduplicate concurrent site lookups, so a reconnect can never serve data from the previous site.
- Reuse keep-alive connections for self-hosted REST requests and close the socket pool on reconnect, disconnect, and disposal.
- Scan Cloud SSE size limits with native buffer searches instead of a per-byte loop, and wake connection waiters on state changes instead of polling.
- Share one status poller between the settings and board client panels and skip re-renders when the snapshot is unchanged.
- Show a clear empty state on the Jira board for Confluence-only profiles instead of a missing-tool error.
- Expand issue keys and summaries literally in board handoff prompts.
- Destroy stored credentials when a configuration change points the profile at a different endpoint identity.
- Reject malformed request URLs and issue-key encodings with 400 responses, and bound request-body reads with a deadline.
- Bound the cross-process refresh lock even when toolCallTimeoutMs is configured very large.
- Include a GitHub release archive; this release is also published to npm.

## 0.1.10 - 2026-11-15

- Coordinate OAuth token rotation across processes sharing a profile, including delayed responses, shutdown, callback-port changes, and concurrent session updates.
- Include a GitHub release archive; npm is not published for this release.

## 0.1.8 - 2026-11-15

- Serialize rotating OAuth refreshes across concurrent MCP requests, preserve newer credentials after delayed responses, and cancel refreshes on disconnect.
- Include a GitHub release archive; npm is not published for this release.

## 0.1.7 - 2026-11-15

- Rewrite the README to the package-bundle documentation convention and add a
  Chinese translation; the package now ships `README.md` and `README.zh.md`.
- Publish `cordis.patch.yml` through the package `exports` map and include the
  Chinese README in the published files.
- Accept the bilingual language switcher in the documentation language check.

## 0.1.6

- Allow any DSH version in the package metadata and run integration checks against the selected host.

## 0.1.5

- Rename the package to `@lornatang/dsh-atlassian`, retaining existing profile
  settings and stored credentials when migrating from the previous package.
- Limit Cloud response bodies and individual streaming events to prevent
  excessive memory use from oversized responses.

## 0.1.4

- Keep the README focused on installation and everyday use, and remove an
  unavailable release download link.

## 0.1.3

- Support explicitly trusted self-signed server certificates in DSH Desktop
  while retaining certificate and hostname verification.
- Let users edit service URLs in Settings, with Atlassian Cloud selected when
  both URLs are blank.
- Refresh the English settings and Jira board interfaces for light and dark
  themes.

## 0.1.2

- Align the English README structure and configuration reference with the
  other DSH plugins.

## 0.1.1

- Add self-hosted Jira Server and Confluence Server/Data Center REST mode,
  with Basic or personal access token authentication and a Jira board.
- Verify TLS by default, allow a configured CA file, and require an explicit
  opt-in for HTTP endpoints.
- Restrict Cloud OAuth network requests to HTTPS and harden local credential
  file access.
- Provide an English interface and documentation.

## 0.1.0

- Connect DSH to the Atlassian remote MCP server with OAuth 2.1 and PKCE.
- Expose discovered tools to agents and provide a Jira board with issue details,
  filters, transitions and handoff to agent sessions.
- Isolate OAuth sessions by DSH profile, restrict local credential files, and
  require the DSH request fence for plugin endpoints.
- Provide prebuilt npm packaging and integration tests against DSH 0.2.2-rc.2.
