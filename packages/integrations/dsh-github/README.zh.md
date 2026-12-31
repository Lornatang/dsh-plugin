---
description: "为 DSH 提供 GitHub 代码搜索、PR 评审、Issue、Actions 和写操作审批，也支持 MCP 工具发现。"
kind: "package-bundle"
---

# @lornatang/dsh-github

需要 DSH `>=0.4.0-rc.2`。

[English](README.md) | 中文

## 概要

`dsh-github` 让 DeepSeek Harness 可以搜索仓库、评审代码、处理 Issue、排查 Actions 故障并提交变更。默认配置提供按 Codex GitHub 连接器设计的 89 个工具，使用你自己的凭据直连 GitHub。也可继续使用 GitHub 托管的 MCP 服务。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发者注记](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

安装到需要使用 GitHub 的 DSH profile。

```text
dsh plugin --profile <name> add @lornatang/dsh-github
dsh plugin --profile <name> remove @lornatang/dsh-github
```

如需版本化安装包，可查看 [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases)。添加或删除后重启 DSH，在 Web profile 中打开 Settings → GitHub。

### 连接 GitHub

选择 **Connect with GitHub**，在打开的 GitHub 页面输入 DSH 显示的一次性短验证码，检查并同意授权；之后 DSH 会自动完成连接。这种方式无需安装 `gh` 或手动创建个人令牌。GitHub 的设备授权需要输入短验证码，它不是个人访问令牌。取消待授权的请求会保留并恢复原有连接。

在 DSH 宿主安装 GitHub CLI 并执行 `gh auth login` 后，选择 **Connect with GitHub CLI**。插件从 `gh` 读取当前 `github.com` 令牌，只保存连接方式。通过 CLI 登录后，如果直接向 GitHub API 发出的 GET 请求遇到网络故障，插件可用同一账号的 `gh api` 继续读取。下载、权限拒绝和写操作均不会通过 CLI 重试。

也可以在密码框输入 GitHub 个人访问令牌并选择 **Connect with token**。桥接会先测试连接，再替换已保存的凭据；令牌以加密形式写入 profile，设置页不会回显。请根据需要授予对应仓库和操作权限。连接失败时，之前保存的凭据会保留。

无界面宿主可配置 `credentialSource: env`，并在 DSH 进程环境中提供 `GITHUB_TOKEN`；也可配置 `credentialSource: gh` 使用已登录的 GitHub CLI。启动时，显式配置的来源优先于已保存的连接。

### 你将获得

在设置 → GitHub 查看当前模式、可用工具数量和已识别的账号。连接后，点击输入框中的 GitHub 图标，可选择分析仓库鉴权、评审 PR 或生成最近七天的变更摘要。选中的提示会插入草稿，编辑完成后由你发送。

工具名默认使用 `mcp__github__<name>`。48 个只读工具会返回结构化结果，41 个写操作均需 DSH 审批。启用只读模式或宿主缺少审批钩子时，只注册读取工具。实际权限由 GitHub 账号、令牌和仓库策略决定。

| 任务 | 常用工具 |
|---|---|
| 查找仓库和阅读代码 | `list_repositories`、`search`、`fetch`、`fetch_file`、`compare_commits` |
| 处理 Issue | `search_issues`、`fetch_issue`、`update_issue`、`add_issue_labels` |
| 评审代码 | `get_pr_info`、`fetch_pr_patch`、`list_pull_request_review_threads`、`add_review_to_pr`、`resolve_review_thread` |
| 排查 CI | `fetch_commit_workflow_runs`、`fetch_workflow_run_jobs`、`fetch_workflow_job_logs`、`download_workflow_artifact`、`rerun_failed_workflow_run_jobs` |
| 提交和合并 | `create_branch`、`create_blob`、`create_tree`、`create_commit`、`update_ref`、`create_pull_request`、`merge_pull_request` |

多文件变更可基于当前提交构造 Git 树，并将原分支 SHA 作为 `expected_sha` 传给 `update_ref`。GitHub 会在更新时原子校验，发生冲突后请重新读取分支。合并已评审的 PR 时，可传入 `expected_head_sha` 校验所评审的版本。

**升级已有 MCP 配置** — 使用默认端点和工具集时会自动切换到 Codex 风格的参数。如果已有脚本依赖 `push_files` 或 MCP 的 `owner`、`repo` 参数，请在升级前设置 `toolMode: mcp`。自定义端点或工具集在自动模式下继续使用 MCP。请仅连接受信任的服务，所有缺少 `readOnlyHint: true` 的 MCP 工具均按写操作处理。

### 凭据

保存的来源以及个人访问令牌或 OAuth 访问令牌和刷新令牌（如有）以 AES-256-GCM 加密封装存入 `<profile>/data/`；有过期时间的 OAuth 访问令牌会在需要时刷新。文件路径作为附加认证数据。32 字节密钥来自 `@napi-rs/keyring` 接入的系统凭据存储，或来自 `DSH_GITHUB_ENCRYPTION_KEY`（标准 Base64 编码的 32 字节）。没有明文回退。POSIX 上文件权限为 `0600`、数据目录为 `0700`，并检查符号链接、目录属主和硬链接；Windows 上应使用 ACL 保护 profile 目录。读取器还会校验已打开文件与检查时的文件一致。

没有系统凭据存储的无界面宿主，在保存连接前需要设置持久的 `DSH_GITHUB_ENCRYPTION_KEY`，并在重启后保留相同密钥和 profile 路径。Disconnect 删除本地加密文件和 keyring 项并注销工具；它不会撤销 GitHub 令牌或退出 `gh`。本包没有协调多进程写入，请每个 profile 只运行一个 DSH 进程。

### 配置

随包提供的记录包含下列默认值，profile 可在补丁中覆盖：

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
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `serverName` | `github` | 工具前缀与凭据身份；1–64 个字母、数字、连字符或下划线。 |
| `toolMode` | `auto` | `codex` 使用内置工具，`mcp` 从服务端发现工具。显式选择 `codex` 时须保留默认端点和工具集。 |
| `url` | `https://api.githubcopilot.com/mcp/` | GitHub MCP 端点；除回环 HTTP 外必须使用 HTTPS。 |
| `toolCallTimeoutMs` | `60000` | 连接、发现和工具调用的超时毫秒数。 |
| `toolsets` | `context,repos,issues,pull_requests,users,actions` | 通过 `X-MCP-Toolsets` 传给服务端的逗号分隔工具集。 |
| `readOnly` | `false` | 只注册读取工具。MCP 模式还发送 `X-MCP-Readonly: true`。 |
| `credentialSource` | `saved` | `saved`、`env`（`GITHUB_TOKEN`）或 `gh`（GitHub CLI）。 |
| `oauthClientId` | 内置应用 ID | 已启用设备授权的 GitHub OAuth 应用公开 Client ID；为空时读取 `DSH_GITHUB_OAUTH_CLIENT_ID`。 |

#### 维护者配置浏览器授权

本包内置已注册 OAuth 应用的公开 Client ID，普通用户无需另行创建。如需使用其他应用，可在 GitHub Developer Settings 中创建 OAuth App，主页设为本仓库地址，必填的回调地址设为 `http://127.0.0.1/callback`，并启用 **Device Flow**。设备授权不会使用回调地址。将 `oauthClientId` 覆盖为该应用的公开 Client ID，或将其设为空并向 DSH 进程提供 `DSH_GITHUB_OAUTH_CLIENT_ID`；此流程不需要 Client Secret。详见 [GitHub 设备授权文档](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow)。

浏览器授权默认请求 `repo`、`read:org`、`workflow`、`read:user`、`notifications`、`read:project`、`gist` 和 `security_events`，还会请求 `oauthScopes` 中配置的附加范围。授权可能包含私有仓库的读写权限，实际权限受 GitHub 账号及组织策略限制。GitHub 会在确认前展示所请求的权限，连接后可在设置页查看已授权的范围。如果某个工具需要额外权限，设置页会显示所需范围和 **Reconnect now**。请重新连接并在 GitHub 上核对权限后再重试。写操作由用户重试，DSH 审批仍然生效。 [GitHub OAuth 权限范围](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps)

MCP 请求限定在配置端点的同源地址，且不会自动跟随重定向。浏览器授权和令牌交换使用 GitHub 的 OAuth 端点。MCP 响应体上限为 16 MiB；对服务器发送事件流，该上限按单个事件计算，而整体读取响应体（JSON 或文本）时另有 16 MiB 总量上限。工具发现上限为 8 MiB、100 页和 1000 个工具，并受统一的总时限约束。

### 排障

- **浏览器授权不可用**——检查配置的 OAuth 应用 Client ID 以及是否启用 Device Flow。修改 profile 配置或进程环境后重启 DSH。
- **刷新后的凭据无法保存**——保持 DSH 运行并恢复 profile 安全存储的访问；插件会在下次请求时重试保存。如果保存成功前关闭 DSH，可能需要重新进行浏览器授权。
- **GitHub CLI 不可用或未登录**——在 DSH 宿主安装 `gh` 并运行 `gh auth login`，或使用个人访问令牌。
- **连接失败或缺少工具**——检查到 `api.github.com` 或指定 MCP 端点的网络、账号与组织策略、令牌权限、所选工具集和 DSH 日志；点击连接按钮重试。
- **安全密钥存储不可用**——解锁系统凭据存储，或设置持久的 Base64 编码 32 字节 `DSH_GITHUB_ENCRYPTION_KEY`。
- **已存凭据无法解密**——恢复原密钥和 profile 路径，或删除已存凭据后重新连接。
- **写操作被拒绝**——检查 DSH 审批通道和策略，以及 GitHub 账号或令牌的权限。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内幕 — 点击展开</summary>

连接路由检查 DSH 所有者身份和请求来源。插件先验证 GitHub 身份或发现 MCP 工具，成功后再保存新连接。断开连接时会取消请求、注销工具并清理本地凭据及临时下载文件。

| 源文件 | 内容 |
|---|---|
| `cordis.patch.yml` | profile 记录与默认值。 |
| `src/index.ts` | 宿主入口、路由绑定和审批策略。 |
| `src/config.ts` | 配置 schema 与默认值。 |
| `src/bridge.ts` | 凭据、模式选择、连接生命周期和工具注册。 |
| `src/connector/` | 工具参数、GitHub REST 与 GraphQL 操作、结果转换和临时下载。 |
| `src/oauth.ts` | GitHub 设备授权与访问令牌刷新。 |
| `src/transport.ts`、`src/response-limit.ts` | 同源限制、请求头与响应限制。 |
| `src/store.ts` | 加密凭据文件与系统 keyring。 |
| `src/routes.ts` | 受 DSH 栅栏保护的连接路由。 |
| `src/output-validator.ts`、`src/output-validator-worker.ts` | 在 worker 中隔离校验结构化输出。 |
| `src/client/index.tsx` | GitHub 设置页和输入框快捷入口。 |
| `tests/*.test.mjs` | 连接器契约、API 请求、MCP、凭据、生命周期和审批测试。 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [GitHub REST API](https://docs.github.com/en/rest)、[Git 引用更新](https://docs.github.com/en/graphql/reference/git)和[评审讨论串](https://docs.github.com/en/graphql/reference/pulls)。
- [GitHub MCP Server](https://github.com/github/github-mcp-server) 与[远程服务配置](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md)。
- [GitHub 个人访问令牌](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)。
- [DeepSeek Harness 配置目录](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/config-catalog.md)。
- [CHANGELOG.md](CHANGELOG.md)、[NOTICE](NOTICE) 与 [Apache-2.0 许可证](LICENSE)。

-----

<a id="model-experience"></a>
## 模型体验

模型看到注册的 GitHub 工具名称、描述和输入 schema，结果作为工具内容返回；设置页和凭据不进入模型提示词。修改 GitHub 的请求可能触发 DSH 审批。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

- **GitHub 授权策略**——GitHub 可能对内置 OAuth 应用施加账号、组织或 MCP 访问限制。
- **每个 profile 行一个连接**——Web 路由使用固定前缀，设置页假定一个 profile 只有一个 GitHub 桥接。
- **账号可见范围** — OAuth 和个人访问令牌按当前 GitHub 身份查询可访问的仓库。[GitHub App 安装接口](https://docs.github.com/en/rest/apps/installations)需要对应的 GitHub App 用户令牌。插件无法读取 OpenAI 的安装列表和代码索引状态。为兼容调用会接受索引查询参数，不推断索引状态。
- **文件与限额** — 单次调用最多发出 100 个请求，解码后的响应总量上限为 16 MiB。下载的压缩包和附件使用 DSH 宿主上的本地 `file:` 地址。每个连接最多保留 100 个文件、共 128 MiB，需要长期保留的文件请在断开前另存。
- **MCP 能力由服务端定义**——工具名称、schema 与只读提示可能变化；不可信端点提供的提示不是安全边界。
- **不保证自动恢复**——连接关闭或请求失败时，可从设置页重新连接，或重启已配置的无界面来源。
- **凭据绑定 profile 路径与密钥**——移动 profile 或更换密钥会使保存状态无法读取；Disconnect 不撤销上游凭据。
- **文本渲染**——非文本 MCP 内容显示为类型占位符，不作为原生媒体展示。

<a id="dev-note"></a>
### 开发者注记

<details>
<summary>维护者工作上下文 — 点击展开</summary>

`npm run build` 清理并编译宿主和客户端，再将客户端打包为 `lib/client.js`；`lib` 提交到仓库。`npm run typecheck` 检查两个 TypeScript 工程；`npm test` 构建并运行模拟服务测试。`npm run test:dsh` 将打包结果安装进临时真实 DSH profile，检查宿主鉴权和加密凭据文件，并在 Chrome 可用时测试设置页和输入框。非默认位置可设置 `DSH_TEST_BINARY` 和 `CHROME_PATH`。要求 Node.js 22.19 或更高版本。

</details>
