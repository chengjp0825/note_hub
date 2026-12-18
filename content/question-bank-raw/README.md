# 岗位题库原始来源记录

此目录保存面经/采集来源的原始记录，供来源追溯与分类审计。记录由 `npm run build:question-bank` 校验。

- 每条记录包含 `id`、`raw_question`、`source`、`classification` 和 `question_bank_ids`。`raw_question` 是原始证据，禁止为了匹配正式题而改写。
- `question_bank_ids` 是正式题 ID 数组：一条来源可以关联多道拆分后的正式题，也可为空。不要复制记录来制造派生来源。
- `probe_ids` 是可选的 Probe ID 数组，用于关联面试准备经历卡；同一条记录可以同时关联通用正式题和 Probe。
- 当 `question_bank_ids` 非空时，`classification` 只能是 `GENERAL` 或 `GENERALIZABLE`。未关联正式题的个人项目/行为记录可使用相应来源分类。
- 每个正式题必须至少被一条 raw 记录引用；所有正式题 ID 与 Probe ID 都必须存在。
- 不在 raw 文件中声明未实现的 `canonical_question` 字段。拆题、合并及重写的规范题干以正式题文件为准。

来源分类、字段类型和未知字段均由离线构建门禁检查。检查不访问网络。
