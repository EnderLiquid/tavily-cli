---
name: tavily
description: 用 tavily-cli 搜索公开网页，查找最新信息和可引用的来源，核实事实，抽取网页正文，发现站内链接或批量抓取多页内容。
---

# tavily-cli

`search` 按内容找来源，`map` 沿链接找网址。需要清洗后的正文时，`extract` 处理已知 URL，`crawl` 从一个入口发现并读取多页。

读原生 Markdown、JSON、CSV 等文件，或需要保留 HTML 结构时，可以直接用 `curl` 等工具取原文。需要登录、交互或核对渲染结果时可用浏览器。

命令在本地运行，查询和 URL 会发给 Tavily。不要提交敏感信息或带访问凭据的链接。

## 按内容找来源

```bash
tavily-cli search 'Python using lists as queues' --include-domains docs.python.org
```

- `--include-domains` 默认只返回指定域名的结果。如果只是优先考虑这些站点，加 `--include-domains-mode prefer`。
- 默认 `basic` 每次 1 分。需要更深入的检索时可用 `--depth advanced`，每次 2 分。
- `--topic news` 适合找新闻报道。查最新版本、政策等仍可用默认的 `general`。
- `--time-range` 和起止日期筛选的是**页面发布日期**，与事件发生时间无关，也可能漏掉持续更新的旧页面。关心抓取时间时，用 `--max-age-hours` 限制缓存副本的最大年龄，设为 `0` 要求实时抓取。

`--max-results` 控制结果条数。文本模式默认每条片段最多显示 600 个字符；`--max-chars 0` 只解除显示限制，得到的仍是片段。想随搜索结果取得正文，用 `--include-raw-content` 配合 `--json` 或 `-o`，文本模式不显示该字段。

`--include-answer` 生成的摘要不能当作出处。核对数字、原话或版本差异时，优先查看对应的一手资料。

## 读取已知 URL 的正文

```bash
tavily-cli extract 'https://docs.python.org/3/tutorial/datastructures.html' --query 'using lists as queues'
```

`extract` 一次可传 1～20 个 URL。它和 `crawl` 返回的 `raw_content` 都是清洗后的 Markdown 或纯文本，可能混入导航文字，也可能丢失脚注、表格结构或代码缩进。

- 在长文中定位信息时，`--query` 只取相关片段，`--chunks-per-source` 控制每页片段数。需要上下文、整张表或完整列表时，省略这两个参数。
- 想改善表格或嵌入内容的抽取效果，可试 `--extract-depth advanced`，正文抽取按 `basic` 的两倍计费。

## 沿链接发现页面

`map` 只返回 URL，`crawl` 还会抽取正文，费用包含链接发现和正文抽取两部分。

```bash
tavily-cli map 'https://docs.python.org/3/tutorial/' --no-external --limit 30
tavily-cli crawl 'https://docs.python.org/3/tutorial/' --select-paths '/3/tutorial/.*' --no-external --limit 5
```

- 两者默认允许站外链接。只看本站用 `--no-external`，限定栏目可用 `--select-paths` 路径正则。`--limit` 限制处理数量，`--max-depth` 限制探索层数。
- 用 `--instructions` 描述想找的页面时，链接发现部分按双倍计费。`crawl` 可配合 `--chunks-per-source` 只取每页的相关片段。
- `crawl --output-dir <目录>` 将正文逐页保存为 `.md`，文本模式只输出文件路径。同名文件会被覆盖。

## 输出与故障处理

检索命令加 `--json` 后，stdout 输出完整 API 响应或错误 JSON。`-o <文件>` 另存完整响应，不改变 stdout。

**部分页面失败**：`extract` 和 `crawl` 仍可能以 0 退出。文本模式看 stderr，JSON 模式检查 `failed_results`。超时可单独重试该页。若用户指定的页面未能读取，或缺失影响结论，说明限制。

**退出码 3（额度或鉴权）**：用 `tavily-cli usage` 查看本地状态。号池自动轮换，常规检索无需先查额度。

- 未配置 key 时，请用户在自己的终端通过管道将 key 传给 `tavily-cli keys add <label>`，不要在对话中索取。
- 新增 key 或状态为 `uncalibrated` 时，运行 `tavily-cli usage --sync` 校准。

完整选项、输出格式和退出码见[命令参考](references/cli.md)。本机可用选项以 `tavily-cli <command> --help` 为准。
