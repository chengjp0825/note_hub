# 岗位题库数据规范

岗位题库源数据由 `npm run build:question-bank` 校验并生成；不要手动编辑 `docs/.vitepress/generated/question-bank/` 或 `docs/public/generated/question-bank/`。

每题一个小写 kebab-case YAML 文件。允许字段如下，除 `aliases` 外均必填：

```yaml
id: sample-question-001
question: 如何根据负载范围和器件约束选择电源拓扑？
roles: [hardware]
companies: [示例公司]
topic: 电源与硬件设计
tagSlugs: [power-design, component-selection]
answers:
  hardware: |-
    ## 作答要点
    - 先明确输入范围、输出要求和负载边界。
    - 依据效率、热、噪声和保护要求进行器件权衡。
    - 用最坏工况计算和可复现的样机测试验证结论。
hardware_modules: [power-conversion]
design_stages: [selection, schematic]
interview_role: tradeoff
depth: L2
cluster: null
```

- `roles` 与 `answers` 的键集合必须完全一致。岗位只允许 `hardware`、`embedded-linux`、`embedded-mcu`、`fpga`。
- `topic` 与标签映射须来自 `content/question-bank-taxonomy.yaml`。源 YAML 只保存受控 `tagSlugs`；生成器按 taxonomy 派生中文 `tags` 写入索引，保持前端兼容。
- `hardware_modules` 可为空数组；其余元数据使用 taxonomy 受控枚举。`cluster` 无递进追问链时必须为 `null`；非空簇至少包含两道正式题。
- 合并题的 `aliases` 记录旧 ID。生成器输出 alias 映射；前端会把旧 `?question=` 地址规范化为规范 ID，并在读取 localStorage 评分时迁移旧 ID 评分（不覆盖规范 ID 已有评分）。
- 每个答案必须以 `## 作答要点` 开始，含 3–6 条非空、平铺的工程要点。禁止 `参考回答：` 旧格式、占位文本、嵌套列表和不受支持的数学标记。
- 答案中的参考链接只能使用 HTTPS Markdown 链接。生成门禁离线检查格式及泛首页黑名单，不发 HTTP 请求；链接是否可达及其结论支撑关系须另行人工核实。

来源证据不放在正式题 YAML 中，参见 `content/question-bank-raw/README.md`。项目经历开场题放在 `content/interview-probes.yaml`。
