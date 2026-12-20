# 从 Node 迁移到 Bun 与 AOT 分发

## 状态

- 状态：仓库内迁移和 Windows 本地验证已完成（2026-12-20），待远端原生 CI 和首次发布验证。
- 范围：工具链迁移、npm 发布形态、GitHub Release AOT 二进制、安装与卸载脚本、skill 安装说明
- 性质：工程与分发迁移；不改 CLI 行为、记账逻辑和输出契约
- 用途：实施与交接依据。以下规格已合并 2026-12-20 的评审决定，优先于此前实验记录。

## 目标

1. 开发、测试、类型检查、构建全部切到 Bun。
2. npm 发布一份 Bun JS bundle，继续使用包名 `@enderliquid/tavily-cli`，命令名 `tavily-cli`。
3. GitHub Releases 发布各平台 AOT 独立二进制，供不想安装 Bun 或追求最低内存的用户使用。
4. 提供幂等的 Windows PowerShell 5.1 安装/卸载脚本，以及 macOS/Linux POSIX sh 安装/卸载脚本。
5. skill 安装使用 `npx skills add EnderLiquid/tavily-cli -g`，与二进制安装分开。

## 已确认决策

| 项 | 决策 |
|---|---|
| 主分发渠道 | GitHub Releases 的 AOT 独立二进制 |
| 辅助分发渠道 | npm 的 Bun JS bundle（要求用户安装 Bun >= 1.5） |
| npm 多平台分包 | 暂不做，等出现明确需求再考虑 |
| 包管理器渠道 | 暂不做 Scoop bucket 和 Homebrew tap |
| 下载地址覆盖变量 | 不做 `TAVILY_CLI_DOWNLOAD_BASE`；脚本尊重系统代理和 `HTTPS_PROXY` / `https_proxy` |
| 安装脚本 | Windows：`install.ps1`（兼容 PowerShell 5.1）；macOS/Linux：`install.sh`（POSIX sh） |
| 卸载脚本 | Windows：`uninstall.ps1`；macOS/Linux：`uninstall.sh` |
| 重跑安装 | 等价于升级：默认取最新 Release，也支持固定版本；同版本重复安装为幂等跳过 |
| 二进制位置 | 不额外设置自定义环境变量；把安装目录加入用户 PATH（即“写进环境变量”的落地方式） |
| 数据目录 | `TAVILY_CLI_HOME` / `~/.tavily-cli` 是配置与状态目录，安装脚本不修改 |
| 卸载数据 | 默认保留 `~/.tavily-cli`；只有显式 `--purge` / `-Purge` 才删除 |
| 首次支持的平台 | Windows x64、Linux x64（glibc）、macOS arm64、macOS x64 |
| skill | 仓库已有 `skills/tavily/SKILL.md` 与 `references/cli.md`；安装用 `npx skills add EnderLiquid/tavily-cli -g`，独立于二进制安装 |
| lint / format | 阶段内继续用 Biome，不切 `bun lint` / `bun fmt` |
| 发布方式 | 合法的版本 tag 触发构建，验证通过自动发布 GitHub Release，不设置人工审批。npm 单独发布。本次只准备仓库内容，不推 tag、不操作远端、不发布包 |
| 验收边界 | 直接在本仓库构建、验证；本机全局命令迁移单列后续待办，不纳入本任务验收 |
| 进程级测试 | CI 只做少量离线产物烟测，不重复做多进程并发、完整 CLI 矩阵或 HTTP 集成测试 |

## 已验证事实（Bun 1.5.0，Windows x64）

以下结论来自 2026-12-19/20 在本仓库的实测，避免新会话重复调查：

- 迁移前 `bun check --no-script --aot ./src/bin.ts` 检查 183 个文件、0 类型错误；迁移后增加版本来源 `package.json`，共 184 个文件。
  - 依赖内部的预期警告：`@tavily/core` 的 `createRequire` 动态 require（TS100096）、可选依赖 `kerberos` 与 `supports-color` 未安装（TS100151）、`follow-redirects` 运行时编译 1 个正则。
- `bun compile ./src/bin.ts` 成功，构建约 1.3 秒；Windows 产物约 85 MiB（88.5 MB）。
- `bun compile --trim` 约 77 MiB，仅裁掉 5.9 MB；`axios` / `function-bind` 的运行时 `new Function` 阻止进一步裁剪，运行时峰值内存与普通 AOT 相同。
- `bun compile --no-compile-runtime` 产出约 9.1 MiB 的 `.aot` 程序，需用 `bun --aot-program-file <文件>` 运行；要求运行端 Bun 版本与构建时一致。
- 编译产物冒烟测试通过（使用本地 mock HTTP 服务，不发起真实 API 调用）：
  - `--version`、`--help`
  - `keys add/list/remove`，`config.json` / `state.json` 的锁与原子写入
  - 5 个进程并发 `keys add`，`proper-lockfile` 加锁全部成功
  - `usage --sync`、`search`、`extract`、`map`、`crawl --output-dir`
  - 文本/JSON 输出和退出码正常
- `bun test` 与 `bun test --aot` 均跑通现有测试：71 通过，0 失败，265 次断言。
  - Bun 1.5 原生兼容 `import ... from "vitest"`，测试文件不需要改。
  - 评审纠正：此前类型探针实际解析到了外层 `node_modules/vitest`。移除该包后须显式引入 `bun-types/vitest`，并在无旧依赖的环境复验。
- 基准（Windows，25 次中位数，详见当时临时脚本 `.agents/temp/bench/bench.py` 与 `results.md`）：
  - 启动 `--version`：Node 24 `157.0 ms / 72.7 MB`；Bun JIT `108.0 ms / 33.8 MB`；Bun AOT `63.4 ms / 21.9 MB`。
  - `usage --json`（3000 个 key）：Node `167.6 ms / 77.8 MB`；Bun AOT `64.3 ms / 27.7 MB`。
  - 这是单进程离线测量；不能将工作集差值直接乘以并发数当作实际节省的物理内存。提交内存两者接近，JIT 测的是旧 tsup 产物。
- 项目代码没有运行时动态加载、资产读取、内置对象替换或 `__dirname` 依赖；业务源码无需修改，只调整入口和版本来源。
- 本机 Bun 1.5.0 已通过 Scoop 安装（`main` 桶已快进到上游）；新会话先确认 `bun --version` 为 `1.5.0`。

## 迁移改动清单

### 1. 工程配置

`package.json`：

```json
{
  "bin": {
    "tavily-cli": "dist/cli.js"
  },
  "engines": {
    "bun": ">=1.5.0"
  },
  "files": [
    "dist",
    "skills"
  ],
  "scripts": {
    "dev": "bun --no-env-file run src/bin.ts",
    "test": "bun test",
    "test:aot": "bun test --aot",
    "typecheck": "bun check --no-script",
    "lint": "biome check",
    "check": "biome check && bun check --no-script && bun test",
    "check:aot": "bun check --no-script --aot ./src/bin.ts && bun test --aot",
    "build": "bun build ./src/bin.ts --target=bun --external kerberos --outfile dist/cli.js",
    "build:aot": "bun compile ./src/bin.ts --outfile release/tavily-cli",
    "prepare": "bun run build"
  }
}
```

- 运行时依赖不变：`commander`、`@tavily/core`、`proper-lockfile`。
- 移除开发依赖：`tsup`、`tsx`、`vitest`、`typescript`、`@types/node`。
- 新增开发依赖：`@types/bun`。
- 保留开发依赖：`@biomejs/biome`、`@types/proper-lockfile`。
- `build:aot` 输出到 `release/`，不能放到 `dist/`，否则会被 npm 的 `files` 打进包。
- `check` 是同名项目脚本，调用内置类型检查器时统一加 `--no-script`。普通构建不解析 `@tavily/core` 的可选代理依赖 `kerberos`，否则会报错；AOT 仍沿用原命令。
- 先保留原始清单和 npm 锁执行 `bun pm migrate`，再调整开发依赖并 `bun install`。核对运行时依赖（尤其 axios 1.21.1）没有意外升级，验证后才移除 `package-lock.json`，只提交 `bun.lock`。
- `.gitignore` 增加 `.agents/` 和 `release/`。`.agents/` 之前只在本地 `.git/info/exclude` 中，需要进版本控制。

`tsconfig.json`：

- `"types": ["node"]` 改为 `"types": ["bun", "bun-types/vitest"]`（卸载 vitest 后使用，`bun-types` 已带 Node 类型）。
- `"include": ["src", "tests"]`，去掉 `tsup.config.ts`。

删除文件：

- `tsup.config.ts`
- `vitest.config.ts`
- `package-lock.json`

### 2. 入口与测试

- `src/bin.ts` 的 shebang 是 `#!/usr/bin/env -S bun --no-env-file`。普通 `bun dist/cli.js` 会读取调用目录的 `.env`，而 AOT 默认不读。实测在含 `TAVILY_CLI_HOME` 的目录中，直接执行带 shebang 的 JS 和 AOT 会选择同一个默认数据目录。显式调用 Bun 时使用 `bun --no-env-file dist/cli.js`。
- 保持 `from "vitest"`，使用 Bun 1.5 的 Vitest 兼容层及 `bun-types/vitest`。重建依赖后，没有独立的 Vitest 包，常规和 AOT 测试均通过。
- 不新增 `bunfig.toml`；当前测试发现规则和默认行为已满足需要。

### 3. 版本号

`src/version.ts` 从 `../package.json` 导入 `version`（`tsconfig` 已开启 `resolveJsonModule`）。JS 和 AOT 的 `--version` 均与包版本一致。

### 4. 文档更新

同步更新以下文件中的 Node / tsup / tsx / vitest / npm 描述：

- `AGENTS.md`
- `README.md`
- `docs/engineering.md`
- `docs/overview.md`（如有涉及运行环境的描述）
- 保留 `tests/docs.test.ts` 对命令参考和 skill 参数表的校验。

## 分发与发布

### 1. npm 包

- 发布 `@enderliquid/tavily-cli` 的 Bun JS bundle。
- `bin` 指向 `dist/cli.js`，shebang 为 Bun；用户需要 Bun >= 1.5。
- 首次发布 scoped 包使用 `npm publish --access public`（或确认 `bun publish` 可用后再用）。
- 发布前执行 `npm pack --dry-run` / `bun pm pack --dry-run` 检查内容，只应包含 `dist/cli.js`、`skills/tavily/**`、README、LICENSE、package.json。
- 文档说明：npm 方式运行在 Bun JIT 上；不将旧 bundle 的本地性能结果作为新产物的跨平台保证。

### 2. GitHub Release AOT 二进制

- Release tag 形如 `v0.1.0`。
- AOT 不能交叉编译，CI 按平台分别构建。
- 首期矩阵：Windows x64、Linux x64（glibc）、macOS arm64、macOS x64。
- 资源命名使用固定、可预测的格式，例如：
  - `tavily-cli-0.1.0-windows-x64.exe`
  - `tavily-cli-0.1.0-linux-x64`
  - `tavily-cli-0.1.0-darwin-arm64`
  - `tavily-cli-0.1.0-darwin-x64`
  - `SHA256SUMS.txt`
  - `install.ps1`、`uninstall.ps1`、`install.sh`、`uninstall.sh`
  - 可选：`skills/tavily` 的压缩包，方便只下载二进制的用户安装 skill
- 安装脚本根据 GitHub API 返回的 tag 拼接资源名；不引入下载地址覆盖变量。
- 每个平台在临时数据目录下只验证真实 AOT 的版本和少量离线命令（例如 stdin `keys add`、`usage --json`），JS bundle 做版本检查即可。保留单元测试，不把并发、网络、全命令和完整错误路径矩阵搬到进程级。
- CI 固定 Bun 版本 `1.5.0`（如 `oven-sh/setup-bun` 指定版本），并执行：
  - `bun install --frozen-lockfile`
  - `bun run check`
  - `bun run check:aot`
  - `bun run build:aot`
- `ci.yml` 负责 PR / push 检查；`release.yml` 响应 `v*` tag，校验 tag 与包版本一致，所有平台成功后汇总 SHA-256 并自动创建 GitHub Release。只给发布任务写权限，不增加人工审批环节。

### 3. 平台注意事项

- Windows：未签名 exe 会有 SmartScreen 提示，初版文档说明即可；不要加 `--windows-hide-console`。
- macOS：下载的二进制可能受 Gatekeeper 影响，需要在 macOS CI 上实测；必要时加 ad-hoc 签名或文档说明，正式 Developer ID 签名/公证留到后续。
- Linux：首期只支持 glibc x64；Alpine/musl 和 arm64 在脚本中明确提示不支持，后续再加构建。

## 安装与卸载脚本规格

### 公共契约

- 安装脚本无交互提示，支持通过 `irm ... | iex` / `curl ... | sh` 运行，也支持 `-File` 或 `sh install.sh` 本地运行。
- 默认安装最新 Release；支持固定版本：
  - 环境变量 `TAVILY_CLI_VERSION`（可写 `0.1.0` 或 `v0.1.0`）
  - PowerShell `-Version`；sh 支持 `--version`，通过 `sh -s -- --version 0.1.0` 传递
- 下载后必须校验 `SHA256SUMS.txt` 中对应资源的 SHA-256；校验失败退出且不修改现有安装。
- 使用临时文件 + 原子替换；失败时清理自己的临时文件。
- 全程无需管理员权限 / sudo。
- 安装成功、重复安装、无需升级都应返回 0；输出简洁进度到 stdout/stderr，错误写 stderr 并返回非 0。
- 不依赖 `npx`；可以在安装结束时打印 skill 安装提示命令。
- `--purge` / `-Purge` 只清理默认数据目录内本 CLI 的 `config.json` 和 `state.json`，仅在目录为空时移除目录。不递归清理用户自定义 `TAVILY_CLI_HOME`，不跟随链接或重解析点。
- 安装脚本 CI 测试使用本地资源、模拟下载和隔离的用户路径，不依赖已发布版本，不增加对外下载地址覆盖变量。

### Windows（PowerShell 5.1）

- 默认安装目录：`$env:LOCALAPPDATA\Programs\tavily-cli\tavily-cli.exe`。
- 兼容 PowerShell 5.1：不能用 `??`、三元运算符、`-Parallel` 等 PS7 语法；设置 TLS 1.2、`$ProgressPreference = 'SilentlyContinue'`，使用 `Invoke-WebRequest -UseBasicParsing`。
- 用户 PATH 修改：
  - 读取/写入注册表中的用户 Path，保留原始值类型（`REG_EXPAND_SZ`）和 `%USERPROFILE%` 等变量。
  - 只追加/移除安装目录这一项，去重；不要用 `[Environment]::SetEnvironmentVariable` 直接覆盖。
  - 修改后广播 `WM_SETTINGCHANGE`，提示当前终端需要重开或刷新 PATH。
- 重跑安装：
  - 已是目标版本且文件哈希一致：跳过下载/替换，仅确认 PATH，返回 0。
  - 有新版本：下载到唯一临时文件，校验哈希后替换。
  - 如果旧 exe 正在运行导致替换失败：保留旧文件并提示用户关闭正在运行的进程后重试，不能留下半安装状态。
- 卸载：
  - 删除安装目录中的 exe；不存在也返回 0。
  - 移除 PATH 中对应的安装目录，保留其他条目和原始类型；重复卸载幂等。
  - 默认不删除 `~/.tavily-cli` / `%USERPROFILE%\.tavily-cli`；`-Purge` 才删除配置和状态。
- 平台架构检测：首期支持 x64；遇到 ARM64 或未知架构给出明确错误。

### macOS / Linux（POSIX sh）

- 默认安装目录：`$HOME/.local/bin`，安装为 `$HOME/.local/bin/tavily-cli`。
- 使用 `#!/bin/sh`、`set -eu`，避免 bash 专属语法。
- 通过 `uname -s` / `uname -m` 选择资源：
  - `Darwin` + `arm64` → `darwin-arm64`
  - `Darwin` + `x86_64` → `darwin-x64`
  - `Linux` + `x86_64` → `linux-x64`（glibc）
  - 其他平台/架构明确报错退出；Alpine/musl 识别后提示暂不支持。
- PATH 使用受管理的配置块，保证幂等：
  ```sh
  # >>> tavily-cli >>>
  export PATH="$HOME/.local/bin:$PATH"
  # <<< tavily-cli <<<
  ```
  - 根据 `$SHELL` 和已有配置文件处理 bash（`.bashrc` / `.bash_profile`）与 zsh（`.zshrc` / `.zprofile`）。
  - 安装时替换已有块而不是重复追加；卸载时只删除该块。
  - 提示用户当前 shell 执行 `source` 或重开终端。
- 重跑安装同版本跳过替换；升级用同目录临时文件 `chmod +x` 后 `mv` 原子替换。
- 不支持 `read` 交互；所有选项由参数或环境变量提供。
- 卸载删除二进制和受管理的 PATH 块；默认保留 `~/.tavily-cli`，`--purge` 才删除；重复卸载幂等。
- 脚本支持 `sh -n` 语法检查，并在 GitHub Actions 的 Linux/macOS runner 上做安装、重跑、卸载冒烟测试。

## Skill 安装

- 二进制安装与 skill 安装分开，文档写两步：
  1. 运行安装脚本安装 `tavily-cli`。
  2. `npx skills add EnderLiquid/tavily-cli -g`。
- 仓库结构已满足 skill CLI 的查找方式（`skills/tavily/SKILL.md` + `skills/tavily/references/cli.md`），但需要仓库公开后实测一次该命令。
- 文档注明执行 skill 安装需要 Node/npx；没有 Node 的用户需另行准备或手动复制 skill 目录。
- skill 的卸载由 `skills` CLI 管理；我们的卸载脚本不处理 skill。
- 发版时确保 `tests/docs.test.ts` 通过，避免 skill 参数表和 CLI 选项不一致。

## 实施顺序

1. 先 `bun pm migrate`，再更新 `package.json`、`tsconfig.json`、`src/bin.ts`、`src/version.ts`，移除旧工具配置并 `bun install`；保留旧锁直至核对完成。
2. 更新 `AGENTS.md`、`README.md`、`docs/engineering.md` 等文档。
3. 在本仓库直接验证 `bun run check`、`bun run check:aot`、`bun run build`、`bun run build:aot`，并用临时 `TAVILY_CLI_HOME` 冒烟测试产物。
4. 编写四个安装/卸载脚本（`scripts/install.ps1`、`scripts/uninstall.ps1`、`scripts/install.sh`、`scripts/uninstall.sh`），在本机用 Windows PowerShell 5.1 和 Git Bash/CI 测试幂等、升级、PATH、卸载。
5. 编写 `.github/workflows/ci.yml` 与 `release.yml`，产出 AOT 资源、校验和与安装脚本附件。
6. 检查 `npm pack --dry-run` 内容与 `.gitignore`，核对变更范围。

## 验收标准

- `bun install --frozen-lockfile` 成功，仓库以 `bun.lock` 为唯一锁文件，`package-lock.json` 已移除。
- `bun run check` 与 `bun run check:aot` 全部通过（当前基线 71 个测试、0 失败）。
- `bun run build` 产出 `dist/cli.js`，`bun --no-env-file dist/cli.js --version` 输出与 `package.json` 版本一致。
- `bun run build:aot` 产出当前平台二进制，`--version`、`keys add/list/remove`、`usage --json` 在临时 HOME 下正常。
- 四个安装/卸载脚本：
  - 全新安装成功，重跑安装返回 0 且 PATH 不重复；
  - 升级会替换二进制并校验哈希；
  - 卸载可重复执行，PATH 只移除自己的条目，默认保留数据，`--purge`/`-Purge` 清理数据；
  - 校验失败、网络失败、平台不支持时返回非 0 且不破坏已有安装。
- `npm pack --dry-run` 包含 `dist/cli.js` 与 `skills/tavily/**`，不包含 `release/`、`.agents/`、测试和临时文件。
- `tests/docs.test.ts` 通过；公开仓库后 `npx skills add EnderLiquid/tavily-cli -g` 验证可用。
- 本次在本地验证，不创建远端 Release 或发布 npm；未来正式发布流程由版本 tag 自动触发，无人工审批。

## 实施结果（2026-12-20）

- 本仓库直接迁移并构建，旧 npm 锁中的 33 个运行时依赖版本全部保留。`bun install --frozen-lockfile`、`bun run check`、`bun run check:aot`、两种构建均通过。两套单测各 71 项、265 次断言，无失败。
- Windows x64 的 JS 和 AOT 版本均为 `0.1.0`，AOT 约 88.5 MB。实际验证了 stdin 添加测试 key、列出、离线查额度和移除。`npm pack --dry-run` 和 `bun pm pack --dry-run` 内容为预期的 6 个文件。
- Windows PowerShell 5.1、PowerShell 7、Git Bash 模拟安装测试通过，覆盖同版本跳过、升级、校验与网络失败、PATH、卸载、数据清理；Windows 另验证文件占用。脚本测试不访问真实注册表或修改用户配置。若 PowerShell 5.1 继承了 7 的模块路径，安装器会在找不到 `Get-FileHash` 时载入系统自带的 Utility 模块。
- [CI](../../../.github/workflows/ci.yml) 和[发布工作流](../../../.github/workflows/release.yml) 已通过 actionlint 和 ShellCheck；本地用占位文件检查了 4 个二进制和 4 个脚本的命名及校验和汇总。未运行远端 Actions，Linux/macOS 原生结果、真实 Release 下载与公开后的 skill 安装尚未验证。

## 后续单独待办（不纳入验收）

- 本机全局命令迁移：旧 npm link 已由用户卸载；日后按需选择 AOT 或 Bun JS 方式重新安装，再检查 PATH 实际命中。迁移任务不安装全局命令、不修改本机用户 PATH。

## 风险与未决事项

- **AOT 实验性**：升级 Bun 后需要重跑 `bun test --aot` 和编译产物冒烟测试；CI 固定 Bun 1.5.0。
- **依赖内部警告**：`@tavily/core` 动态 require、可选 `kerberos`/`supports-color` 和运行时正则警告仍在；`bun test --aot` 还提示 `graceful-fs` 的内置对象写入分支（TS100014）。本次实际测试均通过，升级依赖后复测。
- **npm 包用户门槛**：npm 包要求 Bun >= 1.5；如果后续需要让 Node-only 用户直接使用，再考虑平台可选依赖包或 Node 兼容构建。
- **macOS 运行限制**：需在 macOS CI 上确认 AOT 二进制签名与 Gatekeeper 行为。
- **Windows PATH 兼容性**：已通过模拟注册表验证保留 `%USERPROFILE%` 和 `REG_EXPAND_SZ`；未在用户实际注册表上执行安装、卸载。
- **真实发布**：npm 登录和 scope 权限在 npm 发版时确认；GitHub Release 由 tag 自动触发，需仓库允许工作流的发布任务写入。
- **旧临时产物**：`.agents/temp/out`、`.agents/temp/bench` 等是本地忽略目录，不提交；基准数字已记录在本文档。

## 参考

- [package.json](../../../package.json)
- [tsconfig.json](../../../tsconfig.json)
- [src/bin.ts](../../../src/bin.ts)
- [src/version.ts](../../../src/version.ts)
- [tests/cli-helpers.ts](../../../tests/cli-helpers.ts)
- [tests/temp-dir.ts](../../../tests/temp-dir.ts)
- [AGENTS.md](../../../AGENTS.md)
- [README.md](../../../README.md)
- [docs/engineering.md](../../engineering.md)
- [docs/overview.md](../../overview.md)
- [docs/skill.md](../../skill.md)
- [skills/tavily/SKILL.md](../../../skills/tavily/SKILL.md)
- [skills/tavily/references/cli.md](../../../skills/tavily/references/cli.md)
