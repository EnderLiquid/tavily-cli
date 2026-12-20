# tavily-cli

面向 Agent 的 Tavily CLI，实现了多账号额度池。命令名为 `tavily-cli`，配置存放在 `~/.tavily-cli`。

```bash
tavily-cli keys add main tvly-YOUR_KEY
tavily-cli usage --sync
tavily-cli search "latest TypeScript release" --depth advanced --max-results 10
```

## 安装与升级

推荐安装 [GitHub Releases](https://github.com/EnderLiquid/tavily-cli/releases) 提供的 AOT 独立程序，内置运行时，安装后即可使用。使用 npm 包或[从源码运行](docs/engineering.md#脚本)则需要 Bun 1.5.0 或更高版本，仅安装 Node.js 无法运行。

**Windows x64**（PowerShell 5.1 或更高版本）：

```powershell
irm https://github.com/EnderLiquid/tavily-cli/releases/latest/download/install.ps1 | iex
```

**macOS arm64 / x64、Linux x64（glibc）**：

```sh
curl -fsSL https://github.com/EnderLiquid/tavily-cli/releases/latest/download/install.sh | sh
```

脚本会校验二进制的 SHA-256。Windows 安装到 `%LOCALAPPDATA%\Programs\tavily-cli` 并更新用户 PATH。macOS 和 Linux 安装到 `~/.local/bin`。如果安装时 PATH 已包含该目录，脚本不会改动 Shell 启动文件。

重开终端后执行 `tavily-cli --version`。重跑即可升级，同版本且校验一致时跳过二进制下载。未签名的 Windows 程序可能触发 SmartScreen；macOS 程序未经 Apple 公证，可能受 Gatekeeper 限制。

要固定版本，可先设置 `TAVILY_CLI_VERSION`（例如 `v0.1.0`），或下载并检查脚本后执行 `.\install.ps1 -Version 0.1.0` / `sh install.sh --version 0.1.0`。软件包与独立程序任选一种即可，避免同名命令冲突。

**npm 备选方式**：安装 [Bun](https://bun.com/) 1.5.0 或更高版本后，执行 `npm install -g @enderliquid/tavily-cli`。

### 安装 Agent skill（可选）

```bash
npx skills add EnderLiquid/tavily-cli -g
```

这一步需要 Node.js 和 npx。没有 Node.js 时，可把 [skills/tavily](https://github.com/EnderLiquid/tavily-cli/tree/HEAD/skills/tavily) 整个目录复制到 Agent 的 skills 目录。

### 卸载

```powershell
irm https://github.com/EnderLiquid/tavily-cli/releases/latest/download/uninstall.ps1 | iex
```

```sh
curl -fsSL https://github.com/EnderLiquid/tavily-cli/releases/latest/download/uninstall.sh | sh
```

卸载脚本默认保留配置和状态。若要同时清理默认目录中的 `config.json` 和 `state.json`，下载脚本后执行 `.\uninstall.ps1 -Purge` 或 `sh uninstall.sh --purge`。自定义的 `TAVILY_CLI_HOME` 目录不会被递归删除。npm 安装的版本使用 `npm uninstall -g @enderliquid/tavily-cli` 卸载。skill 独立管理。

## 命令

| 命令 | 作用 |
|---|---|
| `search <query>` | 网页搜索 |
| `extract <url...>` | 抽取页面正文 |
| `crawl <url>` | 抓取站点内容 |
| `map <url>` | 发现站点 URL |
| `usage` | 查看号池剩余额度，`--sync` 从 API 刷新 |
| `keys add/list/remove` | 管理 key 池 |

检索命令 `search`、`extract`、`crawl`、`map` 支持 `--json` 与 `-o [file]`，`usage` 与 `keys` 支持 `--json`。

`crawl` 另支持 `--output-dir <dir>`，把每个成功页面保存为 Markdown 文件：

```bash
tavily-cli crawl https://docs.example.com --output-dir .tavily/docs --limit 20
```

`--json` 输出完整响应，`-o` 额外保存完整响应，`--output-dir` 写逐页文件。文本模式下失败页汇总到 stderr，`--json` 下检查 `failed_results`。

## 号池

- 多个账号按配置顺序轮询，余额不足、冷却中、已失效的号自动跳过。
- 每次请求带 `include_usage`，按服务端返回的实际积分记账。
- 每 10 次调用或余额不足时自动校准，校准与业务请求并行。
- 新加入的号需要执行一次 `usage --sync` 才会参与轮询。

## 文档

| 文档 | 内容 |
|---|---|
| [总览](docs/overview.md) | 目标、边界、模块划分 |
| [命令面](docs/cli.md) | 命令、选项、输出、退出码 |
| [额度与记账](docs/credit.md) | 计费模型、预留结算、校准 |
| [号池与选号](docs/pool.md) | 配置与状态格式、轮询、故障转移 |
| [Agent skill](docs/skill.md) | 随仓库附带的 skill |
| [工程约定](docs/engineering.md) | 依赖、目录、脚本、测试 |
| [Tavily API 事实](docs/reference/tavily-api.md) | 设计依赖的接口事实 |

## 许可证

MIT
