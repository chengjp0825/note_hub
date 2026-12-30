---
title: 岗位题库数据维护 Workflow
description: 维护岗位题库、原始来源与面试准备 Probe 的数据规范及离线校验流程。
---

# 岗位题库数据维护 Workflow

岗位题库由三类源数据组成：正式题 `content/question-bank/*.yaml`、原始来源 `content/question-bank-raw/*.yaml`、面试准备破冰卡 `content/interview-probes.yaml`。受控词表统一维护于 `content/question-bank-taxonomy.yaml`。不要直接编辑生成目录中的 JSON。

## 1. 选择题目来源

先按题目来历确定 `origin`。岗位、专题和难度独立填写，三类题都能参与练习和复习。

| 来源 | 适用内容 | 来源要求 |
| --- | --- | --- |
| `interview` 面经题 | 来自真实面经的通用技术题，含从项目题提炼出的通用问题 | 至少一条原始面经指向此题。`companies` 与原始记录中的公司集合完全一致，省略 `basis` |
| `foundation` 岗位基础题 | 针对一个知识点编写的练习 | `companies: []`，用 `basis` 写明考点、适用范围与编写依据，不关联原始面经 |
| `scenario` 工程场景题 | 围绕给定现象和约束设计的分析题 | `companies: []`，用 `basis` 说明场景的由来、假设和边界，不关联原始面经 |

旧题省略 `origin` 时按面经题校验。缺少原始记录时先补证据，不要通过改来源绕过校验。编题依据用非空纯文本填写，支持答案的技术资料写在对应岗位的回答中。只有面经题进入公司筛选及公司页统计。

### 记录原始面经

新增面经要能回到当事人的原帖，找到具体问题和面试过程。只看到题单、搜索摘要或转述时先暂缓。培训机构题集、课程推广和无法确认归属的汇编不收录，也不要改写成自编题。原厂文档能支持解法，不能证明某家公司问过这道题。

在 `content/question-bank-raw/review.json` 记录核查日期、判断依据、条数和原档指纹。复核通过后，把新增的正式题号逐行加入 `tests/question-bank/approved-ids.txt`，不要从生成索引覆盖清单。合并题目时一并检查旧别名和所有原问的去向。详见仓库的 `content/question-bank-raw/README.md`。

先保存原始题干，之后再形成规范题。`raw_question` 是原始证据，禁止改写或复制记录以表示拆题。每个 raw 题目对象包含 `raw_question`、`classification`、`question_bank_ids`，可选 `probe_ids`；来源文件还包含公司、岗位、轮次、平台、链接、作者、来源类型等字段。

`classification` 使用 `GENERAL`、`GENERALIZABLE`、`PROJECT`、`BEHAVIORAL`。关联正式题的 raw 记录只能是 `GENERAL` 或 `GENERALIZABLE`。`question_bank_ids` 可为空或关联多个正式题；`probe_ids` 可将个人经历维度关联到 Prep 卡。同一 raw 来源可同时关联通用题和 Probe，不应创建派生 raw 副本。不要添加未实现的 `canonical_question` 字段；规范题干以正式题文件为准。

## 2. 正式题结构与答案要求

每题一个小写 kebab-case YAML 文件。`scripts/question-bank-input.mjs` 校验字段和类型，未知字段会报错。下面用岗位基础题说明文件结构。

```yaml
id: sample-question-001
origin: foundation
basis: 练习比较板级电源拓扑，假设输入和负载范围已知，具体参数以目标器件手册为准。
question: 如何根据负载范围和器件约束选择电源拓扑？
roles: [hardware]
companies: []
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

- `roles` 与 `answers` 键集合必须完全一致。岗位枚举为 `hardware`、`embedded-linux`、`embedded-mcu`、`fpga`。
- `topic`、全局唯一标签注册表和元数据枚举以 `content/question-bank-taxonomy.yaml` 为单一事实来源。正式题源 YAML 只保存 `tagSlugs`；构建器从 taxonomy 派生中文 `tags` 写入索引，保持页面兼容。
- 每题必须提供 `hardware_modules`、`design_stages`、`interview_role`、`depth`、`cluster`。模块允许 `[]`；无递进追问关系时 `cluster: null`。非空 cluster 至少关联两道正式题。
- 语义重复检查按题干 NFKC 规范化、去空白并转小写后执行。
- `aliases` 记录合并退役的旧题目 ID，不得与正式 ID 或其他 alias 冲突。生成器输出 alias 映射；前端会规范化旧 `?question=` 地址，并在读取 localStorage 评分时迁移旧 ID 评分，且不覆盖规范 ID 已有评分。
- 每个岗位答案必须以 `## 作答要点` 开始，含 3–6 条平铺、非空、具体的工程要点。不得使用旧版 `参考回答：` 前缀、占位答案或嵌套列表。
- 答案中的 Markdown URL 必须是格式合法的 HTTPS 链接。离线门禁拒绝泛首页/裸域名，不进行 HTTP 请求；目标页面可达性和引用是否直接支撑答案，须由维护者另行核验。不要凭记忆编造深层链接；无法核验时省略参考链接并标记待补充。

## 3. 拆分、合并与 Prep Probe

- 拆分时保留主考点原 `id`，新题使用新 kebab-case ID；同一 raw 记录通过 `question_bank_ids` 同时关联拆分出的正式题。
- 合并时保留主 ID，将退役 ID 写入主题 `aliases`，合并真实公司和来源关联；不要保留重复正式文件。
- 个人项目经历、特定板卡/物料经历和行为题不进入正式知识题库。将可复用的复盘维度提炼进 `content/interview-probes.yaml`，包括 `prompt`、`hardware_modules`、`topics`、`roles`、`required_evidence`、`followups` 和可选 `tags`。通用项目卡允许 `hardware_modules: []`。
- 对移动到 Prep 的 raw 记录清空 `question_bank_ids` 并按需添加 `probe_ids`；若来源同时支持一条通用正式题，可同时保留其题目 ID。

## 4. 标签与元数据

标签必须使用 `content/question-bank-taxonomy.yaml` 中注册的 `{ slug, label }`。同一标签只注册一次，可分配给多个主题，至少要分配给一个主题。每题选用所属专题允许的 1–3 个标签。全库已有题目使用的专题和标签才会出现在筛选中。

按考点选专题。例如，接口选型可用“高速接口与 FPGA”，RTL 和跨时钟域练习可用“FPGA 逻辑设计”。“嵌入式 Linux”覆盖驱动、设备树、内核机制和系统编程。中断和 DMA 标签可在 MCU 与 Linux 专题共用。电磁兼容和电路保护归入“电源与硬件设计”。

修改分类清单时，保留结构版本 `version: 2`，同步检查题目、经历卡和旧链接。新增追问簇至少要有两道正式题。运行 `npm run build:question-bank`，通过结构校验后，若分类指纹变化，构建会停止并显示候选 SHA-256。先审查分类差异及展示顺序，确认变更符合预期后，将候选值单独一行写入 `content/question-bank-taxonomy.sha256`，再运行 `npm run check`。将分类和指纹一起提交供复核。仅修改 YAML 注释或缩进无需更新指纹。

`hardware_modules` 表示板级硬件模块；研发环节写入 `design_stages`，考官提问阶段写入 `interview_role`，考察深度写入 `depth`，递进追问链写入 `cluster`。不要把阶段、测试方式或抽象方法论误作硬件模块。

### 在文章中关联正式题

目前支持 `docs/protocols/hardware/` 和 `docs/should-know/si-pi/` 直属的文章，目录首页除外。选择能用文章内容帮助分析的正式题，在 frontmatter 中声明关联。[SPI 总线](../protocols/hardware/spi.md) 使用以下字段。

```yaml
knowledge:
  id: bus-spi
  questions:
    - xinkailai-mcu-round2-spi-multi-slave-004
    - xinkailai-mcu-round2-dual-mcu-spi-protocol-008
    - fpga-spi-sampling-edges
```

文章 ID 由小写字母、数字和短横线组成，在两个目录中全局唯一。改标题或改文件名时保留文章 ID。按练习顺序填写正式题 ID，每篇文章中同一题只列一次。合并题目时同步更新引用，历史别名仅供旧链接使用。

在文章的 `<script setup>` 中引入组件，在正文中放置一次 `<RelatedQuestions />`。已有脚本块时，将导入语句加入该块。

```vue
<script setup>
import RelatedQuestions from '../../.vitepress/components/RelatedQuestions.vue'
</script>

<RelatedQuestions />
```

多篇文章可以引用同一道题。例如 [AC 耦合](../should-know/si-pi/ac-coupling.md) 和 [差分信号](../should-know/si-pi/differential-signaling-lvds.md) 都引用 PCIe 链路排障题。题库会自动列出两篇“关联阅读”，无需在题目中维护文章地址。

把审阅过的文章路径、ID 和题序同步到 `tests/question-bank/practice-articles.mjs`。运行 `npm run check` 检查目录、题号、渲染后的链接和题干。再运行 `npm run test:question-navigation`，逐题检查前后切换与返回原文。

## 5. 校验与构建

```powershell
npm run build:question-bank
npm run check
```

`build:question-bank` 对正式题、raw、Probe 和 taxonomy 执行严格字段/类型校验，并检查受控枚举、答案岗位闭合、raw 分类与双向关联、Probe 关联、alias 唯一性、答案格式、离线 URL 策略、题干去重和 cluster 最小题数。构建不会联网。除非单独执行人工或专用的在线链接检查，否则不能据此宣称外链可达。

## 6. 维护检查清单

- [ ] 面经题原始题干未改写，关联记录仅为 `GENERAL` / `GENERALIZABLE`，没有多列或漏列公司。
- [ ] 岗位基础题和工程场景题的依据可核对，公司列表为空，未关联面经。
- [ ] 先查重；题干边界清晰、单一考点且不依赖个人上下文。
- [ ] `roles`、`answers` 完全对应，答案符合统一格式并有实质内容。
- [ ] 标签及所有元数据均使用 taxonomy 受控值。
- [ ] `question_bank_ids`、`probe_ids`、`aliases` 的关联有效且双向完整。
- [ ] 参考链接是 HTTPS 的具体目标，不是泛首页；可达性及内容相关性已人工核验或明确待补。
- [ ] `npm run build:question-bank` 与 `npm run check` 通过。
