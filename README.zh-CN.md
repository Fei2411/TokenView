# TokenView

[English README](./README.md) · **Apache-2.0 协议** · **Python 3.10+** · **零第三方依赖**

本机全量 Coding Agent 的本地 Token 用量、缓存效率、生成速度（`tok/s`）与后端模型指纹分析面板（v2.1）。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/overview-light.png" />
    <img alt="TokenView 用量总览界面（模拟数据）" src="./docs/screenshots/overview-light.png" width="100%" />
  </picture>
</p>

<details>
<summary>查看更多界面截图（缓存效率 · 模型定价与后端指纹路由）</summary>
<br />
<p align="center">
  <img alt="TokenView 缓存效率与上下文长度分布" src="./docs/screenshots/cache-light.png" width="100%" />
</p>
<p align="center">
  <img alt="TokenView 模型单价矩阵与后端指纹路由" src="./docs/screenshots/models-light.png" width="100%" />
</p>
</details>

> 以上界面截图均通过 `python -m tokenview --demo` 生成的确定性合成数据截取，不含任何真实日志。

## 核心特性

- **零第三方依赖**：纯 Python 3 标准库后端 + 原生 ES Module 前端（无需 npm 构建，无任何外链 CDN / 字体）。
- **23 个本地数据源，全平台兼容**：支持 **macOS / Linux / Windows**，自动适配主流 Agent 官方环境变量、XDG 目录、Windows `%LOCALAPPDATA%` / `%APPDATA%` 与各 VS Code 分支编辑器扩展存储。
- **纯本地 & 隐私优先**：只读扫描本机 Agent 日志写入本地 SQLite WAL 缓存；默认仅绑定 `127.0.0.1`，内置路径穿越防护、DNS 重绑定（`Host`）校验与跨站 `POST`（`Origin` / `Sec-Fetch-Site`）防护。
- **生成速度 & 后端指纹追踪**：支持单次/按模型统计输出速度（`tok/s`、扣除 TTFT 后的纯吐字速度、平均首字延迟与耗时），并对比请求档位与服务端实际返回**后端模型指纹**，自动标记灰度/变体切流。
- **自定义时区 & 自定义时间范围**：支持 20 个常用城市预设、**全部 IANA 时区搜索**、一键浏览器/系统时区、`UTC±HH:MM` 固定偏移；支持双月历选择器与任意起止日期区间（及昨天 / 本月 / 上月 / 近 90 天快捷项），并同步至 URL Hash。
- **双语界面 & 在线热更新单价**：内置中英文切换（`i18n`）、浅色/深色主题、命令面板（`⌘K`）、会话逐轮轨迹抽屉、CSV/JSON 导出，并将个人定价与配置变更隔离在 `data/` 下。

## 快速开始

```bash
git clone https://github.com/Fei2411/TokenView.git
cd TokenView

# 读取本机 Agent 日志启动（http://127.0.0.1:8787）
python3 -m tokenview
# 或：./run.sh --port 8788

# 使用合成 Demo 数据试用（不读取真实日志，也不写入 data/）
python3 -m tokenview --demo --port 8788
```

也可直接安装为本地命令行工具（运行态数据自动保存在 `~/.local/share/tokenview`）：

```bash
pip install .
# 或：uv tool install .
tokenview
```

### 环境要求

- **Python 3.10+**（仅使用标准库）。
- **Codex `.jsonl.zst` 压缩归档**：Python 3.14+ 自动使用标准库 `compression.zstd`；更低版本会自动回退到可选 `zstandard` 包或系统 `zstd` CLI。
- **Windows IANA 时区（可选）**：`system`、`UTC` 与 `UTC±HH:MM` 固定偏移开箱即用；如需在 Windows 使用具名 IANA 时区（如 `Asia/Shanghai`、`America/Los_Angeles`），可执行 `pip install tzdata`。

## 数据源与覆盖范围（23 源）

| Agent | 自动发现的本地路径 | 环境变量覆盖 | 粒度与说明 |
| --- | --- | --- | --- |
| **Claude Code** | `~/.claude/projects`、`$XDG_CONFIG_HOME/claude/projects`（含 `subagents/`） | `CLAUDE_CONFIG_DIR`（支持逗号/路径分隔多目录）、`TOKENVIEW_CLAUDE_DIR` | 按 `message.id` 去重，区分 5m（1.25×）/ 1h（2×）缓存写入，支持 `requestRef` 耗时与重写重建 |
| **Codex**（CLI & Desktop） | `~/.codex/sessions` 与 `archived_sessions`（`.jsonl` / `.jsonl.zst`） | `CODEX_HOME`、`TOKENVIEW_CODEX_DIR` | 每个 `token_count` 增量，按 rollout 时间戳排序，单调用轮次采集耗时与 TTFT，支持 zstd 归档 |
| **Antigravity**（IDE / CLI / T3 ACP） | `~/.gemini/antigravity/brain`、`~/.gemini/antigravity-cli/brain`、T3 ACP 目录 | `TOKENVIEW_ANTIGRAVITY_DIRS`、`T3_USERDATA_DIR` | 每次调用 + `CHECKPOINT` 压缩，protobuf `gen_metadata` 解析后端指纹与 TTFT/流耗时，WAL 安全备份摘要库 |
| **Gemini CLI** | `~/.gemini/tmp/*/chats/session-*.json(l)` | `GEMINI_CLI_HOME`、`TOKENVIEW_GEMINI_DIR` | 逐条 assistant 消息；自动拆分缓存输入并将 `thoughts` 计入输出 |
| **Qwen Code** | `~/.qwen/tmp/*/chats/session-*.json(l)` | `QWEN_CODE_HOME`、`TOKENVIEW_QWEN_DIR` | 逐条 assistant 消息；依据 `total` 自动判定 `cached` 是否含于 `input` |
| **Kimi Code**（`kimi-cli`） | `~/.kimi-code/sessions/**/wire.jsonl`、`~/.kimi/sessions/**/wire.jsonl` | `KIMI_CODE_HOME`、`TOKENVIEW_KIMI_DIRS` | 解析 `StatusUpdate` 的 `token_usage`（`input_other`、`input_cache_read`、`input_cache_creation`、`output`） |
| **Devin**（CLI & Desktop） | `$XDG_DATA_HOME/devin/cli/sessions.db`（及 Windows `%LOCALAPPDATA%` / `%APPDATA%`） | `TOKENVIEW_DEVIN_DB` | 按 `request_id` 去重，优先 `metadata.generation_model`，提取 `total_time_ms` 与 `ttft_ms` |
| **DS Bot**（DeepSeek Bot） | `~/.dsbot/data/bot/usage.sqlite`、`~/Agent/dsbot/data/bot/usage.sqlite` | `TOKENVIEW_DSBOT_DB` | WAL 安全快照读取 `calls` 与 `owners`（含 `turn` / `compaction` / `memory`） |
| **Pi**（CLI / T3 Code） | `~/.pi/agent/sessions/**/*.jsonl` | `PI_CODING_AGENT_SESSION_DIR`、`PI_CODING_AGENT_DIR`、`TOKENVIEW_PI_DIR` | 增量字节偏移读取；支持 `durationMs` 与 `compaction` / `branch_summary` |
| **OMP**（`oh-my-pi`） | `~/.omp/agent/sessions/**/*.jsonl` | `OMP_CODING_AGENT_SESSION_DIR`、`OMP_CODING_AGENT_DIR`、`TOKENVIEW_OMP_DIR` | 复用树形 JSONL 增量解析器，独立于 Pi 统计 |
| **Amp**（`ampcode`） | `$XDG_DATA_HOME/amp/threads/*.json`、`~/.config/tokscale/amp-cache/threads` | `AMP_DATA_DIR`、`TOKENVIEW_AMP_DIRS` | 优先读 `usageLedger.events[]`，缺失时回退 `messages[].usage` |
| **Factory Droid** | `~/.factory/sessions/**/<uuid>.jsonl` 与 `.settings.json` | `FACTORY_HOME`、`TOKENVIEW_DROID_DIRS` | 支持逐轮 usage 或 `.settings.json` 的 `tokenUsage`（`thinking` 计入输出） |
| **OpenCode** | `$XDG_DATA_HOME/opencode/opencode.db` 或旧版 `storage/message/<sid>/*.json` | `OPENCODE_DATA_DIR`、`TOKENVIEW_OPENCODE_DB` | 兼容 `session_message`、`message`、`session_v2` 表与旧版 JSON 存储，支持耗时与首字延迟 |
| **OpenClaw** | `~/.openclaw/agents/*/sessions/*.jsonl`（兼容旧版 `~/.clawdbot`、`~/.moltbot`） | `OPENCLAW_STATE_DIR`、`OPENCLAW_HOME`、`TOKENVIEW_OPENCLAW_DIRS` | 逐轮 assistant 用量 + `sessions.json` 索引，保留 `cost.total` |
| **Copilot CLI** | `~/.copilot/session-state/*/events.jsonl`（+ `workspace.yaml`） | `COPILOT_HOME`、`TOKENVIEW_COPILOT_DIRS` | 逐次 `assistant.usage`，缺失时回退 `session.shutdown` 汇总 |
| **Cline** | VS Code / Cursor / Windsurf / VSCodium / Trae 的 `globalStorage/saoudrizwan.claude-dev/tasks` | `TOKENVIEW_CLINE_DIRS` | 解析 `ui_messages.json` 的 `api_req_started` 与 `task_metadata.json`，保留实报 `cost` |
| **Roo Code** | 同上编辑器 `globalStorage/rooveterinaryinc.roo-cline/tasks` | `TOKENVIEW_ROO_DIRS` | 同上增量解析（同时支持 SSH/WSL 远程 Server 目录） |
| **Kilo Code** | 同上编辑器 `globalStorage/kilocode.kilo-code/tasks` | `TOKENVIEW_KILO_DIRS` | 同上增量解析 |
| **Mistral Vibe** | `~/.vibe/logs/session/*/meta.json` 与 `unified/*/meta.json` | `VIBE_HOME`、`TOKENVIEW_VIBE_DIRS` | 兼容 v2 / v3，优先 `messages.jsonl` 逐轮，回退 `meta.json` `stats` |
| **Goose**（Block） | `$XDG_DATA_HOME/goose/sessions/sessions.db`（及 macOS/Windows `Block/goose`） | `GOOSE_PATH_ROOT`、`TOKENVIEW_GOOSE_DB` | WAL 安全快照读取 `sessions` 累计 Token 与费用字段 |
| **Hermes**（Nous） | `~/.hermes/state.db` 与 `~/.hermes/profiles/*/state.db` | `HERMES_HOME`、`TOKENVIEW_HERMES_DB` | WAL 安全快照覆盖默认与多 profile 库（`reasoning_tokens` 计入输出） |
| **Cursor** | `~/.t3/userdata/usage-cursor-account-cache-v2.json` | `TOKENVIEW_CURSOR_CACHE`、`T3_USERDATA_DIR` | 只读同步 T3 Code 本地账户缓存，直接采用官方实报 `reported_cost` |
| **GrokBot** | `~/.t3/userdata/usage-cursor-account-cache-v2.json` | `TOKENVIEW_CURSOR_CACHE`、`T3_USERDATA_DIR` | 按 `grok-bot-*` 模型前缀自动从 Cursor 缓存拆分统计，采用官方 `reported_cost` |

> **DS Bot 去重口径**：DS Bot 本体数据（`usage.sqlite`）直接纳入统计；其他采集器自动排除 DS Bot 拉起的子进程及临时测试目录（不影响正常的项目开发目录），确保零重复计费。「数据源诊断」弹窗默认展示已检测到的数据源，未检测到的数据源自动折叠收起。

## 统计口径与已知边界

- **总 Token** `= input + cache_write + cache_read + output`（所有源均拆分为互斥四项）。
- **新增 Token** `= input + cache_write + output`（不含缓存读取）。
- **缓存命中率** `= cache_read / (input + cache_read + cache_write)`。
- **实际费用** `= 未缓存输入费 + 缓存写费 + 缓存读费 + 输出费`（四项按各自单价计费；Cursor / GrokBot / Cline 系等直接采用实报 `reported_cost`）。
- **生成速度（`tok/s` 与纯吐字速度）**：对含耗时字段的数据源同时计算端到端速度（`output / duration`）与扣除 TTFT 后的纯吐字速度（`output / (duration - ttft)`），自动剔除异常超时轮次与思考时间计入 TTFT 导致的极端异常点。
- **后端模型指纹**：区分客户端请求档位（`raw_model`）与服务端返回实际指纹（`fingerprint`），自动标注灰度/快照/变体路由，并在会话抽屉展示指纹切流记录。
- **Devin Claude 缓存档位提示**：Devin 本地 `sessions.db` 未细分 5m 与 1h 缓存写入，统一按 5m 档（1.25×）估算；Claude Code 按 `ephemeral_1h_input_tokens` 精确区分 5m 与 1h。
- **时区与夏令时**：固定偏移时区（含自定义 `UTC±HH:MM`）走 SQL 常量偏移快速路径；含夏令时的 IANA 时区按小时和按天均启用逐行 `tvshift()` 精确分桶。
- **自定义时间范围**：`range=custom&from=YYYY-MM-DD&to=YYYY-MM-DD`（快捷键 `6` 或 `⌘K` 命令面板），按当前时区午夜做左闭右开 `[start, end)` 精确截断；1–2 天自动按小时分桶，3 天及以上按天分桶，并自动计算等长上一周期环比。

## 配置与数据目录隔离

在网页界面里修改时区或模型单价**不会修改 Git 跟踪的默认文件**，后续 `git pull` 不会产生冲突：

- **默认配置（随仓库版本管理）**：`prices.json`、`subscriptions.json`、`config.json`（默认时区 `system`）。
- **本机运行态数据（已被 `.gitignore` 忽略，默认在 `data/`）**：
  - `data/tokenview.db`：SQLite WAL 缓存库（Schema v9）。
  - `data/config.json`：本机时区配置（界面修改后写入）。
  - `data/prices.local.json`：本机定价覆盖项，自动合并到 `prices.json` 之上并热加载。
  - `data/subscriptions.local.json`：可选的本地订阅分组覆盖文件，支持热加载。

如需把数据目录放到仓库外部（例如 `~/.local/share/tokenview`）：

```bash
python3 -m tokenview --data-dir ~/.local/share/tokenview
# 或设置环境变量 TOKENVIEW_DATA_DIR=~/.local/share/tokenview
```

### CLI 参数

| 参数 / 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `--host` / `TOKENVIEW_HOST` | `127.0.0.1` | 监听地址 |
| `--port` / `TOKENVIEW_PORT` | `8787` | 监听端口 |
| `--data-dir` / `TOKENVIEW_DATA_DIR` | `./data`（源码目录）或 `~/.local/share/tokenview`（安装后） | 运行态数据库与本地覆盖配置目录 |
| `--db` | `<data-dir>/tokenview.db` | 自定义 SQLite 缓存路径 |
| `--no-ingest` | 关 | 仅提供已有 SQLite 查询，不扫描本地日志 |
| `--demo` | 关 | 使用隔离的临时合成数据集启动 |

### macOS 常驻服务（`launchd`）

将 [contrib/launchd/com.tokenview.server.plist.example](./contrib/launchd/com.tokenview.server.plist.example) 复制到 `~/Library/LaunchAgents/com.tokenview.server.plist`，把 `/path/to/TokenView`（以及 Python 路径）改为你的实际路径后加载：

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.tokenview.server.plist
launchctl kickstart -k gui/$(id -u)/com.tokenview.server
```

## 项目结构

```text
TokenView/
├── server.py                        # 薄 CLI 入口（兼容 launchd 与 run.sh）
├── run.sh                           # Shell 启动脚本
├── tokenview/
│   ├── __main__.py                  # 支持 `python3 -m tokenview`
│   ├── config.py                    # IANA 与固定偏移时区、热加载定价与本地覆盖
│   ├── db.py                        # SQLite WAL 存储（Schema v9）、跨平台只读安全快照
│   ├── analytics.py                 # DST 安全聚合、速度与后端指纹分析、自定义日期范围、洞察
│   ├── http_server.py               # 本地 HTTP 服务、路径穿越防护、Host 与 Origin 校验
│   ├── demo.py                      # 确定性合成 Demo 数据生成器（`--demo`）
│   └── ingest/                      # 各 Agent 增量采集器（23 源）
├── web/                             # 原生 ES Module 前端（5 视图、自定义时区/区间 UI、双语）
├── tests/                           # 标准库 unittest 单元、集成与可选实盘对账测试
├── docs/screenshots/                # 合成 `--demo` 数据界面预览图
├── contrib/launchd/                 # macOS LaunchAgent 示例模板
├── prices.json                      # 默认模型参考单价（USD / 1M tokens）
├── subscriptions.json               # 默认订阅分组映射
└── config.json                      # 默认配置（`{"timezone": "system"}`）
```

## 测试

```bash
# 运行字节码检查与全部单元/HTTP 集成测试（macOS / Linux / Windows 通用）
python -m compileall -q tokenview tests
python -m unittest discover -s tests -v

# 可选：针对本机真实 Agent 日志做临时库全量对账
TOKENVIEW_RECONCILE=1 python -m unittest discover -s tests -v
```

## 参与贡献、安全与开源协议

- 欢迎提交 Issue 与 PR（新增 Agent 采集器或更新 `prices.json` 参考单价），详见 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 本地安全边界说明与漏洞反馈流程见 [SECURITY.md](./SECURITY.md)。
- 本项目基于 [Apache License 2.0](./LICENSE) 开源。
