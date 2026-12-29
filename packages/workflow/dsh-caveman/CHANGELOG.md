# Changelog

## 0.1.21 - 2026-12-29

- Require DeepSeek Harness `>=0.4.0-rc.2` and update the development dependencies to match the rc.2 host.
- Create test agents through the DSH agent registry with explicit session IDs, model options and workspace metadata.

## 0.1.20 - 2026-12-26

- Require DeepSeek Harness `>=0.4.0-alpha.1`. Upgrade DSH before installing this release.
- Update DSH agent, tool and session dependencies. Verify that forked sessions exclude inherited usage with the DSH 0.4 session API.
- Recognize the DSH 0.4 `run_code` signatures for compression recovery and native recovery hints.
- Retain the verified Caveman 5.1.0 analyzer binaries for Linux, macOS and Windows on x64 and ARM64.

## 0.1.19 - 2026-12-20

- Refresh DSH build dependencies to 0.3.0-rc.4 and update the MCP client lockfile. Keep SDK 1.2.0 because SDK 2.0.0 omits the middleware entry point used for recoverable compression.

## 0.1.18 - 2026-12-15

- Verify the tool and session integrations with DeepSeek Harness 0.3.0-rc.2.

## 0.1.17 - 2026-12-14

- Update the tool and session integrations for DeepSeek Harness 0.3.0-rc.1.

## 0.1.16 - 2026-12-02

- Start the verified DSH proxy and skip individual fresh or cached replacements that do not shrink in UTF-8 so the rest of the batch can still be compressed.

## 0.1.15 - 2026-12-01

- Remove the Caveman Cloud setup skill from the DSH catalog and the npm package. Link to the upstream documentation for gateway setup.
- Sync Caveman source, CLI, and tested runtime binaries to 5.1.0.

## 0.1.14 - 2026-11-30

- Register compression and memory recovery tools before DSH selects a tool registry, restoring startup compatibility with DSH 0.2.3-alpha.3.

## 0.1.13 - 2026-11-25

- Reuse loopback configuration, preset checks, and skill and session helpers across the Caveman integration.

## 0.1.12 - 2026-11-25

- Sync the upstream Caveman source, CLI and tested runtime binaries to 4.2.0 while retaining DSH session analysis.
- Add opt-in Code-Mode to DSH through the official Caveman MCP gateway.
- Honor the upstream reinforcement setting while supplying the initial and changed mode rules.

## 0.1.11 - 2026-11-23

- Keep native events local to DSH on Windows and enforce resource limits on crew operations.
- Update the TypeScript and DSH development dependencies.
- Publish from the shared repository using npm Trusted Publishing.

## 0.1.10 - 2026-11-21

- Move the source and release metadata to the shared dsh-plugin repository.
- Download the session analyzer and its platform-specific binaries from the same repository as the bundle.

## 0.1.9 - 2026-11-19

- Recheck the runtime record before reusing cached health verification, so changed runtime identities cannot accept observations.
- Record fresh reads for native reuse when their file fingerprints still match.
- Preserve UTF-8 bytes and advance offline recovery by the exact byte range returned.

## 0.1.8 - 2026-11-19

- Record fresh reads for native reuse when their file fingerprints still match.
- Preserve UTF-8 bytes and advance offline recovery by the exact byte range returned.

## 0.1.7 - 2026-11-19

- Re-release of 0.1.6: the registry staged the 0.1.6 upload without exposing an approval record, so 0.1.6 could never be published. No code changed after 0.1.6.
- Keep the verified analyzer binaries attached to this release under the new version.

## 0.1.6 - 2026-11-19

- Compare endpoint host names instead of URL substrings when detecting provider hosts, so a crafted URL cannot satisfy a provider check by embedding a domain in its path (clears the js/incomplete-url-substring-sanitization findings).
- Override undici to 8.12.4 and @modelcontextprotocol/client to 2.4.0, clearing six Dependabot advisories.
- Keep the verified analyzer binaries attached to this release under the new version.

## 0.1.5 - 2026-11-19

- Cache the verified local runtime identity for one second per endpoint, so a tool call performs one health check instead of two while a runtime restart still invalidates sessions.
- Skip the second read-and-hash of a read tool input when the runtime response carries no ccr:// recovery context.
- Cache per-session surface manifests by content generation and node count, so unchanged surfaces are not re-hashed on every agent step.
- Keep the verified analyzer binaries attached to this release under the new version.

## 0.1.4 - 2026-11-19

- Restore the POSIX native-socket retry: a socket the runtime has not created yet is retried instead of disabling the call, while a replaced or foreign-owned path is still refused before any request is sent.
- Keep the verified analyzer binaries attached to this release under the new version.

## 0.1.3 - 2026-11-19

- Simplify the system-prompt and request-header hooks by dropping unused handler parameters; behavior is unchanged.
- Keep the verified analyzer binaries attached to this release under the new version.

## 0.1.2 - 2026-11-18

- Settle the block hook promise on timeout or abort, so a hung analyzer cannot stall tool execution.
- Count only successful edits against the Cavecrew builder budget and match file identities with platform-aware case folding.
- Bound retained compression originals to 64 entries and 8 MiB, and drop an entry once it has been restored.
- Report inherited-event statistics from the current session's own events instead of replaying the whole log.
- Require a configured analyzer binary to be executable, and require the native bridge socket to be a socket owned by the service user on POSIX.
- Open input-state files non-blocking so a FIFO cannot stall the pre-execution check.

## 0.1.1 - 2026-11-18

- Republish the DSH plugin with the verified analyzer binaries attached to the matching GitHub release.

## 0.1.0 - 2026-11-18

- Honor HTTP and HTTPS proxy settings when downloading verified analyzers.

- Keep native child-session observations available after transient hook failures.
- Read native responses promptly and allow bounded transport scheduling slack.
- Provide Caveman skills and session-specific response styles.
- Register Cavecrew investigator, builder, and reviewer presets and delegation tools.
- Support recoverable native tool-result compression and session usage reports.
- Analyze DSH session history and recover verified input from diagnostic locators.
- Merge child-agent observations into their parent session.
- Reduce repeated session scans and batch recoverable compression requests.
- Offer Blocks suggestions and Browse MCP tools.
- Provide an Auto model routing configuration and command-line entry.
