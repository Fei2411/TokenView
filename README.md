# TokenView

[中文文档](./README.zh-CN.md) · **Apache-2.0 License** · **Python 3.10+** · **Zero Dependencies**

A local, offline token usage, prompt-cache efficiency, speed (`tok/s`), and backend model-fingerprint dashboard for coding agents (v2.1).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/overview-light.png" />
    <img alt="TokenView Overview Dashboard (synthetic demo data)" src="./docs/screenshots/overview-light.png" width="100%" />
  </picture>
</p>

<details>
<summary>More screenshots (Cache Efficiency · Models, Pricing &amp; Backend Fingerprints)</summary>
<br />
<p align="center">
  <img alt="TokenView Cache Efficiency and Context Distribution" src="./docs/screenshots/cache-light.png" width="100%" />
</p>
<p align="center">
  <img alt="TokenView Models, Pricing Matrix and Backend Fingerprints" src="./docs/screenshots/models-light.png" width="100%" />
</p>
</details>

> All screenshots above are captured from `python -m tokenview --demo` using deterministic synthetic data.

## Highlights

- **Zero dependencies**: pure Python 3 standard library backend + vanilla ES Module frontend (no npm build step, no external CDNs or web fonts).
- **23 local sources, cross-platform**: works on **macOS, Linux, and Windows** — honors official agent env vars, XDG Base Directory paths, Windows `%LOCALAPPDATA%` / `%APPDATA%`, and VS Code fork `globalStorage`.
- **Privacy-first & localhost-safe**: reads upstream agent logs read-only into a local SQLite WAL cache, binds to `127.0.0.1` by default, and enforces DNS-rebinding (`Host`), cross-origin `POST` (`Origin` / `Sec-Fetch-Site`), and path-traversal guards.
- **Speed & backend routing telemetry**: tracks per-call and per-model output speed (`tok/s`, decode TPS excluding TTFT, average TTFT & duration) and surfaces server-returned **model fingerprints** to spot canary/variant routing.
- **Custom timezone & date ranges**: choose preset cities, search all **IANA timezones**, enter fixed offsets (`UTC+08:00`, `UTC+05:30`, `UTC-04:00`), or pick exact **custom date ranges** (`from` / `to` + dual-month calendar & quick presets) with URL hash persistence.
- **Bilingual UI & live pricing**: built-in English and Chinese (`i18n`), light/dark themes, command palette (`⌘K`), session turn timelines, CSV/JSON export, and hot-reloadable local pricing overrides.

## Quick Start

```bash
git clone https://github.com/Fei2411/TokenView.git
cd TokenView

# Run with your local agent logs (http://127.0.0.1:8787)
python3 -m tokenview
# or: ./run.sh --port 8788

# Try with a synthetic demo dataset (touches no local logs or data/)
python3 -m tokenview --demo --port 8788
```

Or install as a CLI tool (stores runtime state under `~/.local/share/tokenview`):

```bash
pip install .
# or: uv tool install .
tokenview
```

### Requirements

- **Python 3.10+** (standard library only).
- **Codex `.jsonl.zst` archives**: Python 3.14+ uses built-in `compression.zstd`; earlier Python versions fall back automatically to optional `zstandard` or the `zstd` CLI if installed.
- **Windows IANA timezones (optional)**: `system`, `UTC`, and fixed offsets (`UTC+08:00`, etc.) work out of the box. For named IANA zones (e.g. `America/Los_Angeles`) on Windows, run `pip install tzdata`.

## Supported Sources (23)

| Agent | Auto-Discovered Local Paths | Env Var Override(s) | Granularity & Notes |
| --- | --- | --- | --- |
| **Claude Code** | `~/.claude/projects`, `$XDG_CONFIG_HOME/claude/projects` (incl. `subagents/`) | `CLAUDE_CONFIG_DIR` (comma/pathsep list), `TOKENVIEW_CLAUDE_DIR` | Per response (`message.id`), 5m (1.25x) vs 1h (2x) cache writes, duration via `requestRef`, reset-safe |
| **Codex** (CLI & Desktop) | `~/.codex/sessions` & `archived_sessions` (`.jsonl`, `.jsonl.zst`) | `CODEX_HOME`, `TOKENVIEW_CODEX_DIR` | Per `token_count` delta, chronological rollout order, timing on single-call turns, zstd support |
| **Antigravity** (IDE / CLI / T3 ACP) | `~/.gemini/antigravity/brain`, `~/.gemini/antigravity-cli/brain`, T3 ACP roots | `TOKENVIEW_ANTIGRAVITY_DIRS`, `T3_USERDATA_DIR` | Per call + `CHECKPOINT` compaction, protobuf `gen_metadata` fingerprints & TTFT/stream timing, WAL-safe summaries |
| **Gemini CLI** | `~/.gemini/tmp/*/chats/session-*.json(l)` | `GEMINI_CLI_HOME`, `TOKENVIEW_GEMINI_DIR` | Per assistant message; splits cached input & adds `thoughts` to output |
| **Qwen Code** | `~/.qwen/tmp/*/chats/session-*.json(l)` | `QWEN_CODE_HOME`, `TOKENVIEW_QWEN_DIR` | Per assistant message; auto-detects inclusive vs exclusive `cached` via `total` |
| **Kimi Code** (`kimi-cli`) | `~/.kimi-code/sessions/**/wire.jsonl`, `~/.kimi/sessions/**/wire.jsonl` | `KIMI_CODE_HOME`, `TOKENVIEW_KIMI_DIRS` | Parses `StatusUpdate` `token_usage` (`input_other`, `input_cache_read`, `input_cache_creation`, `output`) |
| **Devin** (CLI & Desktop) | `$XDG_DATA_HOME/devin/cli/sessions.db` (plus Windows `%LOCALAPPDATA%` / `%APPDATA%`) | `TOKENVIEW_DEVIN_DB` | Per assistant response (`request_id`), `metadata.generation_model`, `total_time_ms` & `ttft_ms` |
| **DS Bot** (DeepSeek Bot) | `~/.dsbot/data/bot/usage.sqlite`, `~/Agent/dsbot/data/bot/usage.sqlite` | `TOKENVIEW_DSBOT_DB` | WAL-safe snapshot of `calls` & `owners` (`turn` / `compaction` / `memory`) |
| **Pi** (CLI / T3 Code) | `~/.pi/agent/sessions/**/*.jsonl` | `PI_CODING_AGENT_SESSION_DIR`, `PI_CODING_AGENT_DIR`, `TOKENVIEW_PI_DIR` | Incremental byte-offset reader; turns, `durationMs`, `compaction` / `branch_summary` |
| **OMP** (`oh-my-pi`) | `~/.omp/agent/sessions/**/*.jsonl` | `OMP_CODING_AGENT_SESSION_DIR`, `OMP_CODING_AGENT_DIR`, `TOKENVIEW_OMP_DIR` | Shared tree-JSONL incremental parser, tracked separately from Pi |
| **Amp** (`ampcode`) | `$XDG_DATA_HOME/amp/threads/*.json`, `~/.config/tokscale/amp-cache/threads` | `AMP_DATA_DIR`, `TOKENVIEW_AMP_DIRS` | Reads `usageLedger.events[]` with fallback to `messages[].usage` |
| **Factory Droid** | `~/.factory/sessions/**/<uuid>.jsonl` & `.settings.json` | `FACTORY_HOME`, `TOKENVIEW_DROID_DIRS` | Per-turn usage or `.settings.json` `tokenUsage` (`thinking` included in output) |
| **OpenCode** | `$XDG_DATA_HOME/opencode/opencode.db` or legacy `storage/message/<sid>/*.json` | `OPENCODE_DATA_DIR`, `TOKENVIEW_OPENCODE_DB` | Supports `session_message`, `message`, `session_v2`, legacy JSON storage, and timing fields |
| **OpenClaw** | `~/.openclaw/agents/*/sessions/*.jsonl` (incl. legacy `~/.clawdbot`, `~/.moltbot`) | `OPENCLAW_STATE_DIR`, `OPENCLAW_HOME`, `TOKENVIEW_OPENCLAW_DIRS` | Per-turn assistant usage + `sessions.json` index, preserves `cost.total` |
| **Copilot CLI** | `~/.copilot/session-state/*/events.jsonl` (+ `workspace.yaml`) | `COPILOT_HOME`, `TOKENVIEW_COPILOT_DIRS` | Per-request `assistant.usage` with fallback to `session.shutdown` totals |
| **Cline** | VS Code / Cursor / Windsurf / VSCodium / Trae `globalStorage/saoudrizwan.claude-dev/tasks` | `TOKENVIEW_CLINE_DIRS` | Parses `ui_messages.json` `api_req_started` + `task_metadata.json`, preserves `cost` |
| **Roo Code** | Same editor `globalStorage/rooveterinaryinc.roo-cline/tasks` | `TOKENVIEW_ROO_DIRS` | Same incremental parser (incl. SSH/WSL remote server globalStorage) |
| **Kilo Code** | Same editor `globalStorage/kilocode.kilo-code/tasks` | `TOKENVIEW_KILO_DIRS` | Same incremental parser |
| **Mistral Vibe** | `~/.vibe/logs/session/*/meta.json` & `unified/*/meta.json` | `VIBE_HOME`, `TOKENVIEW_VIBE_DIRS` | Per-turn `messages.jsonl` usage or `meta.json` `stats` fallback (v2 & v3) |
| **Goose** (Block) | `$XDG_DATA_HOME/goose/sessions/sessions.db` (plus macOS/Windows `Block/goose`) | `GOOSE_PATH_ROOT`, `TOKENVIEW_GOOSE_DB` | WAL-safe snapshot reading `sessions` accumulated token & cost columns |
| **Hermes** (Nous) | `~/.hermes/state.db` & `~/.hermes/profiles/*/state.db` | `HERMES_HOME`, `TOKENVIEW_HERMES_DB` | WAL-safe snapshot across default & named profiles (`reasoning_tokens` in output) |
| **Cursor** | `~/.t3/userdata/usage-cursor-account-cache-v2.json` | `TOKENVIEW_CURSOR_CACHE`, `T3_USERDATA_DIR` | Read-only sync from T3 Code local account cache using authoritative `reported_cost` |
| **GrokBot** | `~/.t3/userdata/usage-cursor-account-cache-v2.json` | `TOKENVIEW_CURSOR_CACHE`, `T3_USERDATA_DIR` | Automatically split from Cursor account cache by `grok-bot-*` model prefix, uses `reported_cost` |

> **DS Bot double-counting guard**: DS Bot's own `usage.sqlite` is ingested directly, while other ingestors automatically skip DS Bot spawned sub-runs and temporary harness directories (without affecting normal development directories). In the in-app **Sources** diagnostics modal, detected sources appear first and undetected sources collapse neatly underneath.

## Metrics & Definitions

- **Total Tokens** `= input + cache_write + cache_read + output` (four mutually exclusive buckets across every source).
- **New Tokens** `= input + cache_write + output` (excludes cache reads).
- **Cache Hit Rate** `= cache_read / (input + cache_read + cache_write)`.
- **Effective Cost** `= uncached input + cache write + cache read + output` (using provider `reported_cost` directly when authoritative, e.g. Cursor / GrokBot / Cline-family).
- **Speed (`tok/s` & Decode TPS)**: When a source records `duration_ms` (and optionally `ttft_ms`), TokenView computes both end-to-end throughput (`output / duration`) and pure decode speed (`output / (duration - ttft)`), excluding error/timeout turns and thinking-in-TTFT outliers.
- **Model Fingerprints**: Compares client-requested tier (`raw_model`) against server-returned backend ID (`fingerprint`) and badges variant/canary/snapshot suffixes.
- **Devin Claude cache tier**: Devin's local `sessions.db` does not split 5m vs 1h cache writes, so Claude cache writes under Devin are estimated at the 5m tier (1.25x).
- **DST-safe timezones**: Fixed-offset zones (including custom `UTC±HH:MM`) use a fast SQL constant-offset path; DST-observing IANA zones bucket every event via `tvshift()` per row.
- **Custom date ranges**: `range=custom&from=YYYY-MM-DD&to=YYYY-MM-DD` (keyboard shortcut `6` or Command Palette `⌘K`) uses exclusive local-midnight upper bounds, switches to hourly buckets for 1–2 day spans and daily buckets for longer spans, and computes equal-length previous-period deltas.

## Configuration & Data Directory

Tracked repository defaults stay clean when you edit settings in the UI or run `git pull`:

- **Defaults (tracked in repo)**: `prices.json`, `subscriptions.json`, `config.json` (default timezone: `system`).
- **Local runtime state (gitignored, under `data/` by default)**:
  - `data/tokenview.db` — SQLite WAL cache (Schema v9).
  - `data/config.json` — saved timezone preference (written by UI).
  - `data/prices.local.json` — model rate overrides merged on top of `prices.json` (written by UI, hot-reloaded).
  - `data/subscriptions.local.json` — optional override for `subscriptions.json` (hot-reloaded).

To store runtime data outside the repository (e.g. `~/.local/share/tokenview`):

```bash
python3 -m tokenview --data-dir ~/.local/share/tokenview
# or set TOKENVIEW_DATA_DIR=~/.local/share/tokenview
```

### CLI Options

| Option / Env Var | Default | Description |
| --- | --- | --- |
| `--host` / `TOKENVIEW_HOST` | `127.0.0.1` | Bind address |
| `--port` / `TOKENVIEW_PORT` | `8787` | Listen port |
| `--data-dir` / `TOKENVIEW_DATA_DIR` | `./data` (checkout) or `~/.local/share/tokenview` (installed) | Runtime DB & local override directory |
| `--db` | `<data-dir>/tokenview.db` | Custom SQLite cache path |
| `--no-ingest` | off | Serve existing SQLite cache without scanning local agent logs |
| `--demo` | off | Launch with an isolated temporary synthetic dataset |

### macOS Background Service (`launchd`)

Copy [contrib/launchd/com.tokenview.server.plist.example](./contrib/launchd/com.tokenview.server.plist.example) to `~/Library/LaunchAgents/com.tokenview.server.plist`, replace `/path/to/TokenView` (and the Python path if needed), then load it:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.tokenview.server.plist
launchctl kickstart -k gui/$(id -u)/com.tokenview.server
```

## Project Layout

```text
TokenView/
├── server.py                        # Thin CLI entrypoint (launchd & ./run.sh)
├── run.sh                           # Shell wrapper
├── tokenview/
│   ├── __main__.py                  # Enables `python3 -m tokenview`
│   ├── config.py                    # IANA & fixed-offset timezones, hot-reloadable pricing & overrides
│   ├── db.py                        # SQLite WAL storage (Schema v9) & cross-platform read-only snapshot
│   ├── analytics.py                 # DST-safe aggregation, speed & fingerprint analytics, custom ranges, insights
│   ├── http_server.py               # Local HTTP server, path-traversal guard, Host & Origin protection
│   ├── demo.py                      # Deterministic synthetic dataset generator (`--demo`)
│   └── ingest/                      # Per-agent incremental ingestors (23 sources)
├── web/                             # Vanilla ES Module frontend (5 views, custom tz/range UI, i18n)
├── tests/                           # Standard-library unittest suite
├── docs/screenshots/                # Synthetic `--demo` preview screenshots
├── contrib/launchd/                 # macOS LaunchAgent template
├── prices.json                      # Default model reference rates (USD per 1M tokens)
├── subscriptions.json               # Default subscription grouping
└── config.json                      # Default config (`{"timezone": "system"}`)
```

## Testing

```bash
# Run bytecode check & unit + HTTP integration tests (macOS, Linux, and Windows)
python -m compileall -q tokenview tests
python -m unittest discover -s tests -v

# Optional: reconcile against your own real local agent logs into a temp DB
TOKENVIEW_RECONCILE=1 python -m unittest discover -s tests -v
```

## Contributing, Security & License

- Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for adding new agent ingestors or updating `prices.json`.
- For security model details or reporting vulnerabilities, see [SECURITY.md](./SECURITY.md).
- Licensed under the [Apache License 2.0](./LICENSE).
