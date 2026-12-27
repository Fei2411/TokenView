# TokenView

Local, zero-dependency token usage, prompt-cache efficiency, and speed dashboard for coding agents.

[中文文档](./README.zh-CN.md) · Apache-2.0 · Python 3.10+ · Zero dependencies

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/overview-light.png" />
    <img alt="TokenView Overview (demo data)" src="./docs/screenshots/overview-light.png" width="100%" />
  </picture>
</p>

<details>
<summary>More views (Cache Efficiency · Models, Pricing &amp; Fingerprints)</summary>
<br />
<p align="center">
  <img alt="TokenView Cache Efficiency" src="./docs/screenshots/cache-light.png" width="100%" />
</p>
<p align="center">
  <img alt="TokenView Models &amp; Fingerprints" src="./docs/screenshots/models-light.png" width="100%" />
</p>
</details>

## Why TokenView

- **Zero dependencies** — Pure Python stdlib backend + vanilla ES Module frontend, no build step or external CDNs.
- **23 coding agents** — Auto-discovers local logs read-only across macOS, Linux, and Windows.
- **Accurate cache & cost** — Splits uncached input, 5m/1h cache writes, cache reads, and output; supports live price overrides.
- **Speed & fingerprints** — Tracks decode `tok/s` and TTFT, and flags backend model variants/canaries.
- **Private by default** — Runs locally on `127.0.0.1` with SQLite WAL caching, `Host`/`Origin` guards, light/dark themes, and EN/ZH UI.

## Quick Start

```bash
git clone https://github.com/Fei2411/TokenView.git
cd TokenView
python3 -m tokenview          # http://127.0.0.1:8787
```

Try with synthetic data (touches no local logs), or install as a CLI:

```bash
python3 -m tokenview --demo
pip install . && tokenview
```

## Supported Sources (23)

- **CLI & Desktop**: Claude Code, Codex, Antigravity, Gemini CLI, Qwen Code, Kimi Code, Devin, DS Bot, Pi, OMP, Amp, Factory Droid, OpenCode, OpenClaw, Copilot CLI, Mistral Vibe, Goose, Hermes
- **IDE & Extensions**: Cursor, GrokBot, Cline, Roo Code, Kilo Code

<details>
<summary>Auto-discovered paths &amp; environment variable overrides</summary>

| Agent | Default Paths | Env Overrides |
| --- | --- | --- |
| Claude Code | `~/.claude/projects`, `$XDG_CONFIG_HOME/claude/projects` | `CLAUDE_CONFIG_DIR`, `TOKENVIEW_CLAUDE_DIR` |
| Codex | `~/.codex/sessions`, `archived_sessions` (`.jsonl`, `.zst`) | `CODEX_HOME`, `TOKENVIEW_CODEX_DIR` |
| Antigravity | `~/.gemini/antigravity/brain`, `~/.gemini/antigravity-cli/brain`, T3 ACP | `TOKENVIEW_ANTIGRAVITY_DIRS`, `T3_USERDATA_DIR` |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json(l)` | `GEMINI_CLI_HOME`, `TOKENVIEW_GEMINI_DIR` |
| Qwen Code | `~/.qwen/tmp/*/chats/session-*.json(l)` | `QWEN_CODE_HOME`, `TOKENVIEW_QWEN_DIR` |
| Kimi Code | `~/.kimi-code/sessions/**/wire.jsonl`, `~/.kimi/sessions/**/wire.jsonl` | `KIMI_CODE_HOME`, `TOKENVIEW_KIMI_DIRS` |
| Devin | `$XDG_DATA_HOME/devin/cli/sessions.db` (incl. Windows AppData) | `TOKENVIEW_DEVIN_DB` |
| DS Bot | `~/.dsbot/data/bot/usage.sqlite`, `~/Agent/dsbot/data/bot/usage.sqlite` | `TOKENVIEW_DSBOT_DB` |
| Pi | `~/.pi/agent/sessions/**/*.jsonl` | `PI_CODING_AGENT_SESSION_DIR`, `PI_CODING_AGENT_DIR`, `TOKENVIEW_PI_DIR` |
| OMP | `~/.omp/agent/sessions/**/*.jsonl` | `OMP_CODING_AGENT_SESSION_DIR`, `OMP_CODING_AGENT_DIR`, `TOKENVIEW_OMP_DIR` |
| Amp | `$XDG_DATA_HOME/amp/threads/*.json` | `AMP_DATA_DIR`, `TOKENVIEW_AMP_DIRS` |
| Factory Droid | `~/.factory/sessions/**/<uuid>.jsonl` & `.settings.json` | `FACTORY_HOME`, `TOKENVIEW_DROID_DIRS` |
| OpenCode | `$XDG_DATA_HOME/opencode/opencode.db` / `storage/message/` | `OPENCODE_DATA_DIR`, `TOKENVIEW_OPENCODE_DB` |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | `OPENCLAW_STATE_DIR`, `OPENCLAW_HOME`, `TOKENVIEW_OPENCLAW_DIRS` |
| Copilot CLI | `~/.copilot/session-state/*/events.jsonl` | `COPILOT_HOME`, `TOKENVIEW_COPILOT_DIRS` |
| Cline / Roo / Kilo | VS Code & fork `globalStorage/*/tasks` | `TOKENVIEW_CLINE_DIRS`, `TOKENVIEW_ROO_DIRS`, `TOKENVIEW_KILO_DIRS` |
| Mistral Vibe | `~/.vibe/logs/session/*/meta.json` | `VIBE_HOME`, `TOKENVIEW_VIBE_DIRS` |
| Goose | `$XDG_DATA_HOME/goose/sessions/sessions.db` | `GOOSE_PATH_ROOT`, `TOKENVIEW_GOOSE_DB` |
| Hermes | `~/.hermes/state.db`, `~/.hermes/profiles/*/state.db` | `HERMES_HOME`, `TOKENVIEW_HERMES_DB` |
| Cursor / GrokBot | `~/.t3/userdata/usage-cursor-account-cache-v2.json` | `TOKENVIEW_CURSOR_CACHE`, `T3_USERDATA_DIR` |

</details>

## CLI & Data

Runtime cache (`tokenview.db`) and UI edits (`config.json`, `prices.local.json`) live in `./data` (gitignored) or `~/.local/share/tokenview` when installed, keeping repo defaults clean.

- `--host` / `--port` — Bind address and port (default `127.0.0.1:8787`)
- `--data-dir` / `TOKENVIEW_DATA_DIR` — Custom runtime data directory
- `--no-ingest` — Serve existing SQLite cache without scanning logs
- `--demo` — Launch with isolated synthetic data
- macOS background service template: [contrib/launchd/com.tokenview.server.plist.example](./contrib/launchd/com.tokenview.server.plist.example)

## Development & License

```bash
python -m unittest discover -s tests -v
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md). Licensed under [Apache-2.0](./LICENSE).
