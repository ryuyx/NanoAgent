# AI 数据助手

基于 Next.js 16 构建的多模型 AI 数据分析助手，支持 Excel/CSV 上传、Python 分析与图表/报告生成。

## 技术栈

- **框架**: Next.js 16 (App Router)
- **数据库**: MySQL + Drizzle ORM
- **AI 模型**: 通过自定义 OpenAI 兼容端点支持多模型
- **认证**: NextAuth v5
- **UI**: React + Tailwind CSS + shadcn/ui

## 快速开始

### 环境要求

- Node.js 18+
- MySQL 8.0+
- pnpm 10.x

### 安装

```bash
# 安装依赖
pnpm install

# 配置环境变量
cp .env.example .env.local
# 编辑 .env.local 文件，配置数据库连接和 API 密钥
```

### 开箱即可用（无需配置登录）

默认情况下**游客可以直接对话，不需要登录**：

- 每个浏览器首次访问会自动获得一个匿名身份，聊天记录正常保留。
- 默认额度 **10 条**（累计，非每小时），由 `GUEST_MESSAGE_LIMIT` 控制。
- 同一 IP 每天最多新建 3 个匿名身份（防止清 cookie 重置额度），由
  `GUEST_MAX_PER_IP_PER_DAY` 控制，设为 `0` 关闭。
- **能启动**的最小配置：`AUTH_SECRET` 与 `MYSQL_URL`。
- **能对话**还需要配置模型端点：`CUSTOM_API_BASE_URL`（OpenAI 兼容端点）与 `CUSTOM_API_KEY`。

### 管理员登录（可选）

需要 `/admin` 后台时，在 `.env.local` 中配置：

```bash
ADMIN_EMAIL=admin@example.com
# 二选一：bcrypt 哈希（推荐）或明文
ADMIN_PASSWORD_HASH=...
# ADMIN_PASSWORD=...
```

配置后访问 `/login` 即可登录。未配置时 `/login` 会提示「本部署未开放管理登录」。

### 数据库设置

```bash
# 生成迁移文件
pnpm db:generate

# 执行迁移
pnpm db:migrate

# 打开 Drizzle Studio (可选)
pnpm db:studio
```

### 开发

```bash
# 启动开发服务器 (Turbopack)
pnpm dev

# 代码检查
pnpm check

# 自动修复
pnpm fix
```

### 构建

```bash
# 构建生产版本 (自动执行数据库迁移)
pnpm build
```

## 数据库结构

所有表均采用以下结构：
- `id`: int, 自增, 主键 (MySQL 原生)
- `code`: varchar(64), 唯一, 用于外部/API 引用

### 表说明

- **User**: 用户表，支持普通用户和访客登录
- **Chat**: 聊天会话表
- **Message_v2**: 消息表，存储对话内容
- **Vote_v2**: 投票表，用户对消息的点赞/点踩
- **Document**: 文档表，存储 Artifact 内容
- **Suggestion**: 建议表，存储文档编辑建议
- **Stream**: 流表，管理流式响应

## 主要功能

### 多模型对话

- 支持 8 个 AI 模型，按任务类型智能路由（快速回答/深度思考/视觉识别/工具调用）
- 滑动窗口记忆管理，长对话自动摘要
- 流式 SSE 响应，Redis 支持可恢复流

### 沙箱后端（E2B）

代码执行（`executePython` / `runShell` / 文件读写）运行在远程沙箱里。开源默认使用 [E2B](https://e2b.dev)：

1. 在 https://e2b.dev 注册并获取 API Key；
2. 在 `.env.local` 里设置：

```bash
E2B_API_KEY=...
```

仅此一项即可运行。默认使用 E2B 的 `base` 模板，首次用到 pandas/matplotlib 等包时自动 `pip install`，首次画中文图时自动安装文泉驿字体。

#### 可选：预构建模板

每次新建沙箱都要装一遍包。想省掉这一步可以预构建模板：

```bash
E2B_API_KEY=... pnpm e2b:build      # 构建 chatbot-sandbox 模板
# 然后设置 E2B_TEMPLATE=chatbot-sandbox
```

#### 可选：自托管 / 区域域名

```bash
E2B_DOMAIN=sandbox.example.com
```

#### 可调参数

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `SANDBOX_TIMEOUT_SECONDS` | 3600 | 沙箱绝对生命周期 |
| `SANDBOX_IDLE_TIMEOUT_SECONDS` | 1800 | 池内空闲回收 |
| `SANDBOX_RENEW_INTERVAL_SECONDS` | 60 | 续期间隔 |
| `SANDBOX_COMMAND_TIMEOUT_SECONDS` | 600 | 单条命令超时（E2B 原生仅 60s） |

> E2B 对并发沙箱数量有限制，视套餐而定。高并发部署请预留余量，或改用下面的 OpenSandbox。

#### 可选后端：OpenSandbox（内网）

内网部署可以继续用 OpenSandbox，无需改动代码：

```bash
# 安装可选依赖
pnpm add @alibaba-group/opensandbox
# 配置
OPENSANDBOX_DOMAIN=sandbox.example.com:8090
OPENSANDBOX_PROTOCOL=http
```

自动选择规则：`SANDBOX_PROVIDER` 显式指定 > 设置了 `E2B_API_KEY` > 设置了 `OPENSANDBOX_DOMAIN`。

代码执行相关的冒烟验证：

```bash
E2B_API_KEY=... pnpm sandbox:smoke
```

### 文件上传与数据分析


- 支持 CSV/Excel 文件上传
- 自动同步到沙箱进行 Python 数据分析
- 生成图表（matplotlib）并展示在对话中

### RAG 知识库

- 通过 Dify 接口检索知识库
- 非致命失败降级（无上下文时仍可继续对话）

### 认证系统

- **默认**：游客自动登录，累计 `GUEST_MESSAGE_LIMIT`（默认 10）条后需登录。
- **管理员**：通过环境变量 `ADMIN_EMAIL` + `ADMIN_PASSWORD(_HASH)` 配置，`/login` 登录。
- **IAM/SSO（可选）**：仅当 `SSO_IAM_BASE_URL` 配置时启用，供内网部署使用。
- 基于角色的访问控制（`idp_ai_role` / `idp_ai_user_role`）。

## 命令说明

```bash
pnpm dev              # 启动开发服务器 (Turbopack)
pnpm build            # 构建 + 自动执行数据库迁移
pnpm check            # Biome 代码检查 (Ultracite)
pnpm fix              # Biome 自动修复
pnpm db:generate      # 生成 Drizzle 迁移文件
pnpm db:migrate       # 执行迁移
pnpm db:studio        # 打开 Drizzle Studio UI
pnpm test             # Playwright E2E 测试（自动启动 dev server，120s 超时）
pnpm test:unit        # 单元测试（node:test，无需启动服务器）
pnpm typecheck:tests  # 单元测试的类型检查（tests/unit 不在主 tsconfig 内）
pnpm sandbox:smoke    # 真实沙箱冒烟测试（需 E2B_API_KEY）
pnpm e2b:build        # 构建可选的预置 E2B 模板
```

## 测试

```bash
# 运行 E2E 测试（自动启动开发服务器）
pnpm test

# 测试特性
# - 自动设置 PLAYWRIGHT=True
# - 自动启动 dev server，等待 /ping，120s 超时
# - 全局超时 240s，2 个 worker
# - trace: "retain-on-failure" — 失败后可查看 playwright-report/
```

## 开发注意事项

1. **数据库变更**: 修改 schema.ts 后，必须运行 `pnpm db:generate` 然后 `pnpm db:migrate`
2. **类型检查**: 代码提交前运行 `pnpm check` 确保无类型错误

## 错误处理

- 统一使用 `ChatbotError`，复合错误码格式 `"{type}:{surface}"`
- 类型: `bad_request | unauthorized | forbidden | not_found | rate_limit | offline`
- 面: `chat | auth | api | stream | database | history | vote | document | suggestions | activate_gateway`