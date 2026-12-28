# 岗位题库原始来源记录

此目录保存面经/采集来源的原始记录，供来源追溯与分类审计。记录由 `npm run build:question-bank` 校验。

- 每个来源 YAML 文件包含来源级字段 `company`、`role`、`year`、`round`、`platform`、`url`、`author`、`source_type`、`transcription`、`questions`，可选 `location`。其中 `round` 可为字符串或字符串数组，`url` 可为 `null`。
- `questions` 数组中的每条题目对象包含 `raw_question`、`classification`、`question_bank_ids`，可选 `probe_ids`。`raw_question` 是原始证据，禁止为了匹配正式题而改写。
- `question_bank_ids` 是正式题 ID 数组：一条来源可以关联多道拆分后的正式题，也可为空。不要复制记录来制造派生来源。
- `probe_ids` 是可选的 Probe ID 数组，用于关联面试准备经历卡；同一条记录可以同时关联通用正式题和 Probe。
- 当 `question_bank_ids` 非空时，`classification` 只能是 `GENERAL` 或 `GENERALIZABLE`。未关联正式题的个人项目/行为记录可使用相应来源分类。
- 每道面经题（`origin: interview` 或省略）至少关联一条 raw 记录，题目所列公司与所有关联记录的公司集合必须一致。所有正式题 ID 与 Probe ID 都必须存在。
- 岗位基础题和工程场景题在正式题文件中写明 `basis`，保持 `companies: []`。不要为这两类题创建或关联 raw 记录。
- 不在 raw 文件中声明未实现的 `canonical_question` 字段。拆题、合并及重写的规范题干以正式题文件为准。

来源分类、字段类型和未知字段均由离线构建门禁检查。检查不访问网络。
