---
description: "在 dsh profile 中提供安全审计技能：指导式审查、单元与差异审查、六阶段覆盖驱动审计、结构化发现和报告校验器。"
kind: "package-bundle"
---

# @lornatang/dsh-security-audit

[English](README.md) | 中文

## 概要

`dsh-security-audit` 在 dsh profile 中注册一个安全审计技能。技能既能指导针对具体问题的安全审查，也能审查单个变更、起草威胁模型，并在明确请求时执行默认的脚本化单元审查或更深的六阶段代码库审计，产出覆盖账本、经独立检查的发现和报告。用 `add` 命令添加并重启 profile 后，可以调用 `/security-audit` 或直接请求安全审查。边界是：软件包提供说明、脚本和校验器；智能体、任务委派、工具以及执行目标代码所需的沙箱由宿主提供。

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

这一层提供一个技能及其文件。当前智能体决定如何遵循技能说明，profile 控制工具权限和可用子代理，宿主提供执行环境。请将它安装到需要使用该技能的会话所在 profile。

### 安装到 profile

```text
dsh plugin --profile <name> add @lornatang/dsh-security-audit
dsh plugin --profile <name> remove @lornatang/dsh-security-audit
```

预构建压缩包见新仓库的 [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases)，标签格式为 `dsh-security-audit-v<version>`。

`add` 命令将 bundle 组合进 profile。`package.json` 通过 `dsh.bundle.patch` 声明 `cordis.patch.yml`；该 patch 插入 `security-audit` 行并加载宿主入口。添加或移除后重启 DSH，让 profile 重新组合。需要 Node.js 22.19 或更高版本，以及提供兼容 `skills` 服务的 profile。上游脚本处理仓库时还需要 `git`；Python 3 是可选的，仅用于 OMP 源码读取边界工具及其测试。

在目标代码库中开启会话，提出具体安全问题、请求完整审计、请求审查一个变更，或调用 `/security-audit`。技能对具体问题和单项调查使用指导模式；只有明确要求审计、渗透测试、全面审查或报告产物时才启动完整审计。仅加载技能不会启动审计或创建文件。

### 你会得到

| 项目 | 来源 |
|---|---|
| 可由模型和用户调用的 `security-audit` 技能 | 宿主入口与提供方，`src/index.ts` 和 `src/skills.ts` |
| 审计说明与专项漏洞挖掘指南 | `skills/security-audit/*.md` |
| 脚本化单元审查流程与辅助脚本 | `skills/security-audit/UNIT-REVIEW.md`、`unit-review/*.cjs` 和 `unit-review/*.md` |
| 差异审查流程与辅助脚本 | `skills/security-audit/DIFF-REVIEW.md`、`diff-review/*.cjs` 和 `diff-review/*.md` |
| 威胁模型、任务委派、框架和组织的上下文指南 | `THREAT-MODEL.md`、`DELEGATION.md`、`FRAMEWORK-DEFAULTS.md`、`ORG-CONTEXT-TEMPLATE.md`、`prompt-parts.md` 及其辅助脚本 |
| 结构化发现 schema | `skills/security-audit/report-schema.json` |
| 发现与覆盖账本校验器 | `skills/security-audit/validate-findings.cjs` 和 `validate-coverage-ledger.cjs` |
| DSH 有界读取器与共享校验辅助 | `bounded-input.cjs`、`windows-safe-input.cjs` 和 `validation-helpers.cjs` |

技能主要有三种工作流：

- **单元审查（默认）。** 先由 `advise.cjs` 读取仓库并建议步骤；`unit-review/plan-units.cjs` 将文件划分为单元，每个单元由一名只读审查者处理；`merge-units.cjs` 写出 `FINAL-REPORT.md`、`final.json`、`findings.json`、SARIF 和 `baseline.json`。后续的二次检查、跨单元处理、生命周期、依赖检查、入口点、变体、历史和链式步骤遵循同一套脚本化流程。单元审查不执行目标代码，是默认的完整审计流程。
- **差异审查。** 针对单个变更（分支、Pull Request、Merge Request 或工作区），`diff-review/build-packet.cjs` 生成一个边界明确的提示，`diff-review/gate.cjs` 校验输出并生成评论与 SARIF/Code Quality 报告。可用于 CI 或会话；它不会运行六阶段。
- **六阶段审计。** 当用户点名要求，或需要沙箱复现、覆盖账本、独立验证或六阶段产物（`REPORT.md`、`FINDINGS-DETAIL.md`、`NEEDS-VALIDATION.md`、`findings.json` 和 `coverage-ledger.json`）时使用。它区分 `confirmed`、`needs_validation` 和 `rejected` 三种发现状态；已确认发现需要具体的信任边界违规和已证明的结果。有源码依据但被阻塞的线索保留为 `needs_validation`，并记录缺失事实与验证计划。六阶段审计的默认输出目录为目标仓库之外的 `~/security-audit-skill/<repo-name>/run-<N>`；父智能体负责共享文件，每个受委派的工作者使用独立的 scratch 与 artifact 目录。只有用户明确选择目标仓库内的输出目录，且父智能体确认该目录被版本控制忽略时，才允许写入仓库内部。

请求威胁模型时只生成一份草稿文件（`THREAT-MODEL.md`），不运行审计。六阶段审计中，`quick`、`standard` 和 `deep` profile 改变工作的广度与冗余度；默认为 `standard`。限定范围或 `quick` 审计必须说明覆盖不完整，智能体须报告覆盖缺口和预算限制。

也可以从已安装的技能目录直接运行校验器：

```text
node <skill-dir>/validate-findings.cjs [--repo <checkout>] [--unsafe-open] <output-dir>/findings.json
node <skill-dir>/validate-coverage-ledger.cjs [options] <output-dir>/coverage-ledger.json
```

`validate-findings.cjs` 检查 schema、发现不变量，并在提供 `--repo` 时检查 trace 和 evidence 位置指向检出目录内的普通文件且行号不超过文件行数。`validate-coverage-ledger.cjs` 检查单元状态、规范 ID、本地检查的 artifact 文件，并支持可选交叉检查：`--repo` 检查起始/已审查路径，`--findings` 核对指纹一致性，`--parent` 拒绝父智能体拥有的活跃工作，`--skill` 按随包 markdown 检查块名称。两个校验器都接受最大 5 MiB 的 UTF-8 JSON，拒绝重复对象键，限制嵌套深度、数组、对象字段和错误输出数量，并拒绝 UTF-8 字节顺序标记。校验通过只表示结构和记录的不变量满足要求，不会独立证明安全发现成立。

### 输入安全

两个校验器使用 DSH 有界输入读取器：

- 在提供 `O_NOFOLLOW` 和 `O_NONBLOCK` 的 POSIX 系统上，输入以非阻塞、不跟随符号链接的方式打开，检查是否为普通文件，并在字节上限内读取。
- 在 Windows 上，`windows-safe-input.cjs` 通过随包的原生 `@koromix/koffi-win32-*` 绑定固定目录与文件句柄，要求直接映射到本地卷，拒绝网络路径、设备名称、替代盘符路径和重解析点，并执行相同的字节上限与 UTF-8 解码。原生绑定缺失或不兼容时，校验器会安全拒绝输入。
- `--unsafe-open`（或 `SECURITY_AUDIT_UNSAFE_OPEN=1`）是显式选择加入：允许读取符号链接目标；在没有安全打开标志的非 Windows 平台上，打印警告后使用较弱的 `lstat`/`open`/`fstat` 一致性检查。未选择加入时校验器拒绝符号链接，并在不支持的平台上安全拒绝。Windows 原生句柄检查仍然生效；该选项不能绕过缺失的原生支持。

`--repo` 使用的源文件读取按原始字节统计行数，支持 CR、LF 和 CRLF 行尾，不会将最大 64 MiB 的源文件整体载入字符串。

### 凭证

软件包没有账号连接、凭证存储、API 端点或设置页面，也不会注册网络服务或收集凭证。智能体在审查期间使用的其他工具仍受宿主 profile 的配置与权限约束。依赖检查脚本只有在工作流中征得用户同意后才会访问公共注册表。

### 配置

bundle 自带以下 patch；没有声明插件专用配置字段：

```yaml
# cordis.patch.yml
- insert:
    - id: security-audit
      name: '@lornatang/dsh-security-audit'
```

该行需要宿主的 `skills` 服务。提供方向注册表提供 `security-audit` 名称、描述、调用策略和技能目录资源根路径。如果其他提供方也提供同名技能，由 DSH 注册表的优先级规则决定最终使用哪个定义。

### 故障排查

- **找不到技能** — 安装后重启 profile，确认其中包含 `skills` 服务，并检查 DSH 日志中是否有提供方失败或 `SKILL.md` 缺失。
- **加载了其他同名技能** — 检查当前工作区和作用域中的其他提供方，以及注册表的优先级规则。
- **Windows 校验器无法打开输入** — 使用直接映射到本地卷的路径，避开替代盘符、网络路径、设备名称和路径中的重解析点；确认已安装与宿主架构匹配的可选依赖。即使使用 `--unsafe-open` 也仍需要原生支持。
- **POSIX 平台缺少安全打开标志** — 在 Docker 或 WSL2 中运行；仅在接受较弱检查及其警告时传入 `--unsafe-open`。
- **校验器拒绝文档** — 根据报错检查 UTF-8 编码、5 MiB 输入上限，以及发现或覆盖账本的结构；带 UTF-8 字节顺序标记的输入和重复对象键会被拒绝。若 `--repo` 报错，请检查检出是否完整（稀疏检出和 Git LFS 指针可能缺少被引用的文件）。
- **本地复现无法满足沙箱控制** — 不要执行目标代码；将受影响线索保留为 `needs_validation`，并记录缺失的控制和安全验证计划。

-----

<a id="understand-the-implementation"></a>
## 理解实现

工作流、脚本和报告 schema 以 [Cloudflare security-audit-skill `15939b9`](https://github.com/cloudflare/security-audit-skill/tree/15939b9ecd55c2dcf402c1fb053d370ac94da467) 为基准，自基线 `c1c8a8c` 起同步了 68 个上游提交。DSH 使用自己的跨平台有界输入读取器和插件打包；上游的 `safe-open.cjs` 及其测试仍随技能提供，但 DSH 校验器使用 `bounded-input.cjs`/`windows-safe-input.cjs` 以保留原生 Windows 句柄保护。上游现在允许同一归档尝试内的检查共享 artifact，但仍拒绝跨尝试复用及复用验证者所有者；违反新归档尝试规则的旧账本可能校验失败。审计发现取决于宿主、模型和实际审查条件。

<details>
<summary>实现内幕 — 点击展开</summary>

bundle 在 `package.json` 中声明一个宿主入口，通过 `cordis.patch.yml` 挂载。模块以 `security-audit` 注册并注入 `skills`。`apply` 相对 `lib/index.js` 定位打包后的 `skills/` 目录，并在插件生命周期内注册提供方。

`createSkillProvider` 从技能 frontmatter 读取名称与描述，提供一个 source 为 `bundled`、provider 为 `dsh-security-audit`、rank 为 600 的候选项，同时允许模型和用户调用。加载候选项时读取正文，并把技能目录作为相对文件的资源根路径。文件缺失会使发现结果不完整；若文件在发现后消失，提供方会使目录缓存失效并返回无定义。释放插件时会注销提供方。

两个 CLI 校验器检查 JSON 结构及安全审计相关不变量。`bounded-input.cjs` 提供 POSIX `O_NOFOLLOW`/`O_NONBLOCK` 有界读取和符号链接拒绝，仅在 `--unsafe-open` 下使用带警告的较弱一致性检查回退，并为 `--repo` 提供有界行计数。Windows 上它委托给 `windows-safe-input.cjs`：通过 Koffi 确认直接映射到本地卷、固定目录与文件句柄、拒绝重解析点和非磁盘输入，并执行字节上限和 UTF-8 解码；原生绑定或安全路径检查不可用时安全拒绝输入。`validation-helpers.cjs` 在两个校验器之间共享 Unicode 检查、路径校验、诊断转义和带截断标记的错误列表。`safe-open.cjs` 作为上游技能资源和测试的一部分保留。

| 源文件 | 内容 |
|---|---|
| `cordis.patch.yml` | 这一层：一条 insert 行，行 id `security-audit`。 |
| `src/index.ts` | `apply`：定位技能目录并注册提供方。 |
| `src/skills.ts` | 技能元数据解析、发现、加载、资源根路径与缓存失效。 |
| `skills/security-audit/SKILL.md` | 操作模式、工作流选择、审计准备、安全规则、profile 和工作流。 |
| `skills/security-audit/UNIT-REVIEW.md`、`DIFF-REVIEW.md`、`THREAT-MODEL.md`、`DELEGATION.md` | 脚本化单元审查与差异审查流程、威胁模型格式和宿主委派指南。 |
| `skills/security-audit/advise.cjs`、`unit-review/*`、`diff-review/*`、`deps/*`、`delegate/*` | 仓库建议、提示包构建、规划、合并、跨单元与最终报告、差异校验门、依赖扫描和代理运行器。 |
| `skills/security-audit/*-*.md` | 专项漏洞挖掘指南和提示词片段。 |
| `skills/security-audit/report-schema.json` | 结构化发现 schema 与各状态分支。 |
| `skills/security-audit/validation-helpers.cjs` | 共享的 Unicode、路径、诊断和有界错误辅助。 |
| `skills/security-audit/bounded-input.cjs`、`windows-safe-input.cjs` | DSH 有界 POSIX 读取/行计数器和 Windows 原生句柄读取/行计数器。 |
| `skills/security-audit/validate-*.cjs` | 发现与覆盖校验、源码位置与交叉检查、限制及 CLI 入口。 |
| `skills/security-audit/safe-open.cjs`、`safe-git.cjs`、`target-files.cjs` | 上游安全打开、安全 git 和目标文件辅助，供技能脚本使用。 |
| `skills/security-audit/**/*.test.cjs` | 上游脚本与校验器测试，包括嵌套审查套件；不进入发布压缩包。 |
| `tests/*.test.mjs` | 注册表生命周期、平台行为、Windows 校验器回归和基准测试。 |
| `examples/sparse-checkout/create-fixture.sh` | 上游稀疏检出测试使用的夹具；不发布。 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [CHANGELOG.md](CHANGELOG.md) — 软件包发布历史。
- [scripts/verify-dsh.mjs](scripts/verify-dsh.mjs) — 将打包后的 bundle 安装到临时 profile、运行校验器并启动 DSH。
- [技能说明](skills/security-audit/SKILL.md) — 模式、执行边界、profile、证据规则和输出。
- [上游 Cloudflare security-audit-skill](https://github.com/cloudflare/security-audit-skill/tree/15939b9ecd55c2dcf402c1fb053d370ac94da467) — 源文档、容器工具包和 CI 示例。上游仓库级的 `containers/` 工具包未打进本包；Docker 指南请参考上游仓库。
- [DeepSeek Harness 配置目录](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/config-catalog.md) — bundle 行所遵循的加载器语义。
- [NOTICE](NOTICE) 和 [MIT 许可证](LICENSE) — 软件包声明和许可证。

-----

<a id="model-experience"></a>
## 模型体验

通过宿主的技能目录间接提供：当 `skill` 工具可见时，模型可以看到 `security-audit` 的名称与描述并加载说明。用户也可以直接调用 `/security-audit`；宿主会把说明和资源根路径提供给会话。软件包不另外注册工具定义。技能脚本由智能体通过宿主的 shell 工具运行，代理委派遵循宿主的子代理能力。

#### KV Cache 影响

技能目录属于会话上下文。添加或移除提供方、修改其摘要或加载技能正文，都会改变受影响的上下文。支持提示词缓存的模型提供方可以复用未变化的前缀；具体复用和失效行为取决于提供方与实际会话消息。本软件包不配置或测量缓存。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

这些限制说明技能对周围 profile 的要求，以及校验器能证明什么。

- **软件包提供说明和脚本，不是审计引擎** — 工作流如何执行取决于智能体、可用工具和宿主的委派能力。
- **完整审计需要独立子代理** — 脚本化单元审查和六阶段工作流会分配独立审查者、检查者和验证者；宿主不具备所需委派能力时，无法按原流程完成这些步骤。随包的 `delegate/run-agents.cjs` 是上游为无法启动子代理的宿主提供的回退；其支持的宿主和沙箱限制见 `DELEGATION.md`。
- **执行目标代码需要沙箱** — 宿主必须落实技能中的网络、环境、文件系统和资源控制；缺少控制时不得执行目标代码，受影响线索仍需验证。六阶段工作流的 artifact 提升还需要具备强文件系统语义的可信父端代码。
- **覆盖范围有边界** — 六阶段审计的 `quick` 或限定范围运行属于部分覆盖，预算也可能导致工作延后或运行未完成。报告必须说明这些缺口。
- **Windows 输入路径受限** — 校验器接受直接映射到本地卷的路径，拒绝替代盘符、网络路径、设备名称和重解析点，包括作为路径组件的重解析点。需要原生支持。
- **POSIX 回退较弱** — 在没有 `O_NOFOLLOW`/`O_NONBLOCK` 的平台上使用 `--unsafe-open` 依赖一致性复查并打印警告；只有在显式选择加入时才会读取符号链接目标。
- **上游仓库级附加内容未打包** — 上游 `containers/` 工具包、根目录的 `SECURITY.md`/`CONTRIBUTING.md` 以及仓库级示例不在此包中；这里仅包含技能目录、其测试夹具和包级文件。依赖检查需要网络访问和用户明确同意。
- **校验只检查结构** — schema、账本与交叉检查无法证明发现真实、审计覆盖了所有路径，或宿主提供了足够的沙箱。

<a id="dev-note"></a>
### 开发者注记

<details>
<summary>维护者工作上下文 — 点击展开</summary>

`npm run build` 清理 `lib`，并用 TypeScript 编译宿主入口与声明文件。`lib` 已提交，CI 运行 `git diff --exit-code -- lib`，因此修改源码后需要重新构建并提交。`npm run typecheck` 只检查、不产出文件。`npm test` 先构建，再运行注册表、校验器、平台和上游技能测试；嵌套的差异审查、单元审查、依赖和委派套件仅在 POSIX 宿主运行（与上游 CI 一致）；若 `python3` 可用，还会运行 Python OMP 源码边界测试。`prepack` 会运行该测试套件。`npm run test:dsh` 打包 bundle、安装到隔离 profile、运行安装后的两个校验器并启动 DSH。在 Windows 上，它会根据 `PATH` 中的 `dsh.cmd` 找到桌面宿主。可用 `DSH_TEST_EXECUTABLE` 和桌面宿主的 `DSH_TEST_ENTRY` 指定其他可执行入口。

`node scripts/benchmark-validation.mjs` 测量发现校验命令处理 1,000 条记录的时间，以及 Windows 上有大小限制的 4 MiB 文件读取时间。可传入另一个工作副本的 `skills/security-audit` 目录，在同一台机器上对比实现。

[盲测审查质量基准](benchmarks/review-quality/README.md) 使用简短的状态约束示例，衡量审查结论和源码引用的准确性。请在源代码工作副本中运行。

需要 Node.js 22.19 或更高版本。软件包将 `skills` 服务与 Cordis 声明为 peer，使用 `yaml` 读取 frontmatter，并将各平台的 Windows 原生绑定作为可选依赖。软件包不限制 DSH 版本号。技能脚本是无外部依赖的 Node.js 脚本，只按工作流说明调用 `git`（以及可选的 `python3`）。

</details>
