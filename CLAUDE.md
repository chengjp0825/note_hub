# CLAUDE.md

本文件定义 AI 编码助手在 NoteHub 仓库中的工作约定。

## 项目简介

NoteHub 是面向嵌入式系统与电子工程从业者的中文技术文档站，基于 VitePress 和 Vue 3 构建。内容组织参考 Diátaxis 文档框架，架构示意见 `docs/diataxis-architecture.png`。

## 环境与命令

- Node.js：22（与 CI 保持一致）
- 包管理器：npm；依赖版本以 `package-lock.json` 为准

```bash
npm ci                         # 按锁文件安装依赖
npm run dev                    # 启动本地开发服务器
npm run build                  # 构建并检查站内链接
npm run preview                # 预览生产构建
npm run check:staged-doc-links # 检查暂存区文档链接
npm run check:workspace        # 只读核查本地工作目录与占用
npm run clean                  # 清理已退出任务的临时目录
```

提交前至少运行与改动相关的检查。涉及站点配置、组件、依赖或构建流程时，必须运行 `npm run build`。

## 仓库结构

```text
docs/
├── .vitepress/          # 站点配置、主题、组件与样式
├── microcontrollers/    # MCU
├── protocols/           # 总线与通信协议
├── fpga/                # FPGA
├── interview-questions/ # 技术面试问答
├── should-know/         # 工程基础知识
└── datasheets/          # 数据手册摘要
```

关键文件：

- `docs/.vitepress/config.mts`：VitePress、导航、侧边栏与 Markdown 配置
- `docs/.vitepress/theme/`：主题入口和全局样式
- `docs/.vitepress/components/`：自定义 Vue 组件
- `docs/CONTRIBUTING.md`：投稿入口与内容规范
- `docs/TEMPLATE.md`：文章模板
- `Dockerfile`：将已构建的静态文件封装为 Nginx 镜像
- `.github/workflows/deploy.yml`：生产环境构建与部署流程

## 构建与部署边界

```text
docs/ ─VitePress→ docs/.vitepress/dist/ ─Docker→ Nginx 镜像 ─SSH→ 服务器
```

- VitePress 负责把文档和主题编译为静态站点。
- Dockerfile 只封装 `docs/.vitepress/dist/`，不负责安装依赖或编译源码。
- GitHub Actions 在推送到 `main` 时执行安装、构建、镜像推送和服务器部署。
- 推送 `main` 会触发生产部署；除非用户明确要求，否则不要代替用户推送。
- 修改部署脚本时保留健康检查、失败回滚和仅绑定宿主机回环地址的安全约束。

## 内容编辑约定

- 默认使用简体中文，保持原文语气；没有明确要求时不要大幅改写内容。
- 遵循 `docs/CONTRIBUTING.md` 及其专题规范，新增页面优先参考 `docs/TEMPLATE.md`。
- 文件名使用小写英文和连字符，不使用空格。
- 标题层级连续且语义清晰；正文通常从 H2 开始，页面标题由 frontmatter 或站点结构提供。
- 中文正文使用中文标点；代码、命令、路径、API 名称和英文术语保持其原始格式。
- 代码块必须标注语言；命令输出或纯文本使用 `text`。
- 公式使用 LaTeX，流程或关系图可使用 Mermaid；仅在确实提升理解时添加图表。
- 内部链接使用仓库内稳定路径，避免链接到构建产物。

## 修改原则

- 先阅读相关文件和既有实现，再进行最小范围修改。
- 保持现有信息架构、组件风格和命名方式，避免与任务无关的重构。
- 修改导航或新增、移动、删除页面时，同步检查侧边栏和站内链接。
- 修改依赖时同步更新 `package.json` 与 `package-lock.json`，使用 `npm audit` 核验安全状态。
- 不提交生成目录、缓存、调试文件或本机配置。
- 不提交 API Key、Token、SSH 密钥、服务器地址等敏感信息；部署凭据只通过 GitHub Secrets 提供。

## 本地任务文件

主 agent 和所有 worker 共用以下规则。`.notehub-build/` 根目录只允许三个子目录。按需创建，不兼容旧目录，不保留历史版本或迁移副本。

- `tools/` 只留当前使用的工具和可复用的核验脚本。升级工具时替换旧版本。
- `references/<主题>/` 只留现行文章用到的一手资料和索引。正式题源及复核记录归入 `content/question-bank-raw/`。
- `runtime/` 存放临时文件。主任务使用 `main/<任务ID>/`，worker 使用 `workers/<任务ID>/`。通过下列命令分配目录，禁止在根目录、分组目录或其他任务的目录里直接写文件。

```bash
npm run workspace:run -- <命令> [参数...]
npm run workspace:run -- --worker <命令> [参数...]
```

每次调用自动分配独立的 `NOTEHUB_TASK_DIR`，同时设置 `TMPDIR`、`TMP` 和 `TEMP`。一次任务的多步操作放在同一个前台命令里执行。截图、方案对比、日志、抽取的素材和题库副本都放进任务目录。任务退出前完成验收并将要交付的成果写入正确的项目路径。命令成功或失败都会清除自己的临时目录，禁止把待交付文件仅留在其中。

新增 Node 测试通过 `scripts/workspace.mjs` 的 `testDirectory(t)` 获取目录，浏览器测试使用 `withQuestionBankBrowser` 回调的 `dir`。每轮收尾运行 `npm run check:workspace`。异常中断后运行 `npm run clean`，再复查。遇到归属不明的文件或链接先核实，禁止整目录删除。所有任务结束后 `runtime/` 应为空。

## Worker 工作树收尾

1. 每批任务结束后，在接收成果的分支运行 `node scripts/check-worker-worktrees.mjs`。它只读盘点 `nh-*` 工作树、未检出的同名分支和 Orca 创建的 `detached-nh-*` 快照，提交数相对当前 HEAD 计算。其他命名用 `git worktree list` 补查。
2. 逐项核对提交和工作区差异，确认有效改动已集成、测试通过。单独检查未跟踪文件和被忽略的采集资料、验证记录。需要保留的内容先备份到工作树外并验证可恢复。
3. 在用户授权的清理范围内，确认任务已结束、终端空闲、工作树未锁定。对 Orca 管理的工作树，通过 Orca 按准确标识移除。遇到未确认的差异或拒绝移除时保留该项，不强制清理。
4. 对已合入的本地临时分支使用 `git branch -d`，复查工作树、分支和 `git status`。不自动推送或部署。

## 禁止事项

- 不要编辑或提交 `docs/.vitepress/cache/`、`docs/.vitepress/dist/`。
- 不要手工修改 `package-lock.json`；应由 npm 生成。
- 不要绕过失败的检查或静默降低安全约束。
- 不要在未经明确授权的情况下推送、部署或执行破坏性 Git 操作。
