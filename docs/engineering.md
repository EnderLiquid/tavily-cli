# 工程约定

## 包信息

| 项 | 值 |
|---|---|
| 包名 | `@enderliquid/tavily-cli` |
| 命令 | `tavily-cli` |
| 模块格式 | ESM |
| Bun | >= 1.5.0；CI 与类型声明固定 1.5.0 |
| 许可证 | MIT |

## 依赖

| 类型 | 包 | 用途 |
|---|---|---|
| 运行时 | `commander` | 参数解析 |
| 运行时 | `@tavily/core` | 传输层与参数目录 |
| 运行时 | `proper-lockfile` | 状态文件的跨进程锁 |
| 开发 | `@types/bun`、`@types/proper-lockfile` | Bun、Node 兼容 API、Vitest 兼容接口和文件锁的类型 |

只使用 `@tavily/core` 的 `createTransport` 与 `searchParameters`，不经过高层客户端：请求体需要逐字段控制，响应里的 `usage` 需要原样读取，`/usage` 也不在高层接口覆盖范围内。

## 脚本

克隆后运行 `bun install --frozen-lockfile`。依赖变更使用 `bun install` 更新并提交 `bun.lock`，不提交其他包管理器的锁文件。

| 命令 | 行为 |
|---|---|
| `bun run dev usage` | 直接运行源码，这里以查询额度为例 |
| `bun run build` | 打包 Bun JS 到 `dist/cli.js`；安装项目依赖时 `prepare` 也会执行 |
| `bun run build:aot` | 为当前平台生成 `release/tavily-cli`（Windows 加 `.exe`） |
| `bun run format` / `bun run format:check` | 用 `bun fmt` 格式化源码和测试 / 只检查，不写入 |
| `bun run lint` / `bun run typecheck` | 用 `bun lint` 检查代码 / 用 `bun check` 检查类型 |
| `bun test` / `bun test --aot` | 常规 / AOT 单元测试 |
| `bun run check` | 格式检查、lint、类型检查、常规单元测试 |
| `bun run check:aot` | AOT 入口检查和 AOT 单元测试 |

- 格式化和 lint 脚本只处理 `src/` 和 `tests/`。[bunfig.toml](../bunfig.toml) 设定行宽 100、两空格缩进；lint 使用 Bun 默认规则。
- `lint` 和 `check` 与 Bun 内置命令同名，脚本里用 `--no-script` 直接调用内置命令。
- 测试使用 Bun 的 Vitest 兼容层，`bun-types/vitest` 提供声明，不安装 Vitest。
- `@tavily/core` 可选的 Negotiate 代理依赖 `kerberos` 未安装；JS 打包时将其标为外部依赖。AOT 可能提示动态 require、可选模块及运行时正则警告；升级 SDK 或 Bun 后重新验证实际产物。
- npm 命令通过 `env -S bun --no-env-file` 启动，AOT 默认也不读取工作目录的 `.env`。直接执行 JS 用 `bun --no-env-file dist/cli.js`；若外层启动器已载入环境变量，子进程仍会继承它们。

## 目录

| 路径 | 内容 |
|---|---|
| [src/](../src/) | 入口、命令、号池和输出层，详见[总览](overview.md) |
| [tests/](../tests/) | 单元测试、辅助函数、安装脚本测试 |
| [scripts/](../scripts/) | Windows 和 POSIX 独立安装、卸载脚本 |
| [skills/tavily/](../skills/tavily/) | Agent skill 和命令参考 |
| [.github/workflows/](../.github/workflows/) | 四平台 CI 和发布工作流 |

## 约定

- stdout 只写数据，诊断一律写 stderr。
- 所有状态写入经过 `state.ts` 的加锁事务，网络请求不得在锁内进行。
- 后台任务通过 `queue.ts` 登记，进程退出前统一 `drain`。
- 错误用 `errors.ts` 里的类型区分，命令层只负责映射退出码。
- 请求统一带 `X-Client-Source: tavily-cli-pool`，不发送会话标识。
- 文档、注释、提交信息与测试名使用中文。

## 测试

测试不访问网络。命令层通过 `tests/cli-helpers.ts` 捕获单次调用的 stdout 和 stderr，按需替换 `postWithPool`；`runner` 测试只替换 `createApi`，从 CLI 入口验证真实的选号、结算与后台任务。

| 对象 | 覆盖点 |
|---|---|
| `cost` | 四个命令的预估公式、取整边界、`usage.credits` 提取 |
| `pool`、`penalty` | 轮询顺序、跳过原因、预留、余额与额度收紧 |
| `runner` | 实际消耗与预估回退、故障转移、重试预算、全部跳过后重新选号、退出前校准 |
| `sync` | 真值计算、计量延迟、周期翻转、租约、失败记录 |
| `config` | 账号增删、重复检测、默认值、key 掩码 |
| `cli`、`flags`、`crawl-output` | 参数映射、退出码、输出分流、文件保存和命名 |
| `docs` | 分命令核对参考表和帮助选项，检查 search 的 SDK 参数覆盖 |

需要文件隔离的用例通过 `tests/temp-dir.ts` 创建独立的 HOME 或输出目录，用例结束后清理。`tests/state-fixture.ts` 通过 `state.ts` 的锁事务准备和检查测试状态。纯函数测试不创建临时目录。

## 分发

版本号只改 [package.json](../package.json)。可执行程序和 JS bundle 都从这里读取版本。[CI](../.github/workflows/ci.yml) 固定使用 Bun 1.5.0，分别在 Windows x64、Linux x64（glibc）、macOS arm64 和 macOS x64 上原生构建。`bun compile` 的 AOT 目前处于实验阶段，不能交叉编译。

CI 对 JS 只检查版本；对真实 AOT 仅验证版本、stdin 添加假 key 和离线 `usage --json`。安装脚本通过 `sh tests/install.sh` 和 Windows PowerShell 5.1 下的 `.\tests\install.ps1` 测试，使用本地模拟下载和临时目录，Windows 还模拟注册表，不要求提前创建 Release。

- **GitHub Release**：推送与包版本一致的 `vX.Y.Z` tag 会触发[发布流程](../.github/workflows/release.yml)。四个平台检查都通过后，自动上传二进制、四个脚本和 `SHA256SUMS.txt`，无需额外审批。构建任务只有读取权限，只有发布任务可以写入。脚本按版本和平台拼接资源名，修改命名时须同步更新安装器。
- **npm**：独立发布 `@enderliquid/tavily-cli`。发布前运行 `bun run build` 和 `npm pack --dry-run` 检查，只应包含 `dist/cli.js`、`skills/tavily/**`、README、LICENSE 和包清单。首次公开发布使用 `npm publish --access public`。AOT 文件必须留在 `release/`，不能打进 npm 包。
