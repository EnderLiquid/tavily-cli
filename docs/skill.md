# Agent skill

Skill 与 CLI [独立安装](../README.md#安装-agent-skill可选)。[skills/tavily/](../skills/tavily/) 整个目录复制出去后应能单独使用，内部链接不要指向仓库其他目录。

## 维护约定

- [SKILL.md](../skills/tavily/SKILL.md) 只写影响工具选择、结果判断和故障恢复的信息。说明建议适用的条件，避免把某类任务的检索或写作流程定成通用规则。
- 命令、选项、输出和退出码变更时，更新[命令参考](../skills/tavily/references/cli.md)。涉及积分的说明与[计费模型](credit.md#计费模型)核对。
- 运行 `bun test tests/docs.test.ts` 检查参数表与 CLI 可见选项是否一致。测试不验证参数含义、默认值和示例，改动时另行核对。
