"""Claude Code ingestor: ~/.claude/projects/**/*.jsonl (incl. subagents), reset-safe, 5m/1h cache."""

import json
from pathlib import Path

from ..config import HOME
from ..db import insert_events, make_event, meta_json, meta_set, meta_set_json, upsert_sessions
from .utils import dedupe_paths, env_paths, is_dsbot_temp_dir, iso_ms, read_new_lines, xdg_config_home

CLAUDE_PROJECTS = HOME / ".claude/projects"


def discover_roots(projects_root=None):
    """Discover Claude Code `projects/` directories (CLAUDE_CONFIG_DIR, XDG, default ~/.claude)."""
    if projects_root is not None:
        return [Path(projects_root).expanduser()]
    raw = []
    for var in ("TOKENVIEW_CLAUDE_DIR", "CLAUDE_CONFIG_DIR"):
        for p in env_paths(var, split_comma=True):
            raw.append(p if p.name == "projects" else (p / "projects"))
    raw.extend([
        CLAUDE_PROJECTS,
        xdg_config_home(HOME) / "claude/projects",
        HOME / ".config/claude/projects",
    ])
    return dedupe_paths(raw)


SOURCE_META = [
    {
        "id": "claude",
        "label": "Claude Code",
        "paths_fn": discover_roots,
        "missing": "无本地日志",
        "missing_en": "No local logs found",
        "meta_excluded_key": "claude_excluded_dsbot",
    }
]


def parse_claude_usage(obj, session, fallback_ms, duration_ms=None):
    if obj.get("type") != "assistant" or obj.get("isApiErrorMessage"):
        return None
    message = obj.get("message") or {}
    usage = message.get("usage")
    model = message.get("model") or ""
    if not isinstance(usage, dict) or not model or model.startswith("<"):
        return None
    input_tokens = int(usage.get("input_tokens") or 0)
    cache_read = int(usage.get("cache_read_input_tokens") or 0)
    cache_write = int(usage.get("cache_creation_input_tokens") or 0)
    output = int(usage.get("output_tokens") or 0)
    if not (input_tokens or cache_read or cache_write or output):
        return None
    cache_creation = usage.get("cache_creation")
    cache_write_1h = (
        int(cache_creation.get("ephemeral_1h_input_tokens") or 0)
        if isinstance(cache_creation, dict)
        else 0
    )
    speed = str(usage.get("speed") or "").strip()
    raw_m = ("%s [%s]" % (model, speed)) if (speed and speed != "standard") else model
    # Claude Code writes one line per content block of the same API response; dedup by response id.
    call_id = message.get("id") or obj.get("requestId") or obj.get("uuid")
    if not call_id:
        return None
    return make_event(
        "claude:%s" % call_id,
        "claude",
        session,
        "Claude Code",
        "anthropic",
        model,
        "turn",
        iso_ms(obj.get("timestamp")) or fallback_ms,
        input_tokens,
        cache_read,
        cache_write,
        output,
        cache_write_1h,
        raw_model=raw_m,
        fingerprint=model,
        duration_ms=duration_ms,
    )


def _discover_claude_files(projects_root):
    if not projects_root.exists():
        return [], 0
    excluded_dirs = 0
    try:
        for entry in projects_root.iterdir():
            if entry.is_dir() and is_dsbot_temp_dir(entry.name):
                excluded_dirs += 1
    except OSError:
        pass
    files = []
    for p in sorted(projects_root.rglob("*.jsonl")):
        try:
            rel = str(p.relative_to(projects_root))
        except ValueError:
            rel = str(p)
        if is_dsbot_temp_dir(rel):
            continue
        files.append(p)
    return files, excluded_dirs


def ingest(conn, projects_root=None):
    """Ingest Claude Code JSONL logs incrementally with clean rebuild if any file was rewritten."""
    roots = [r for r in discover_roots(projects_root) if r.exists()]
    if not roots:
        return {"files": 0, "events": 0, "sessions": 0, "excluded": 0}

    files = []
    excluded_dirs = 0
    seen_real = set()
    for root in roots:
        root_files, root_excl = _discover_claude_files(root)
        excluded_dirs += root_excl
        for p in root_files:
            try:
                key = str(p.resolve())
            except OSError:
                key = str(p)
            if key not in seen_real:
                seen_real.add(key)
                files.append(p)
    meta_set(conn, "claude_excluded_dsbot", excluded_dirs)

    # Phase 1: detect appends or truncations/rewrites
    pending = []
    rewritten = False
    for path in files:
        key = "claude_file_v2:" + str(path)
        state = meta_json(conn, key) or {"offset": 0}
        try:
            lines, offset, reset = read_new_lines(path, state["offset"])
        except OSError:
            continue
        if reset:
            rewritten = True
        if lines or reset:
            pending.append((path, state, lines, offset))

    if rewritten:
        conn.execute("DELETE FROM events WHERE source='claude'")
        conn.execute("DELETE FROM meta WHERE k LIKE 'claude_file_v2:%'")
        pending = []
        for path in files:
            try:
                lines, offset, _ = read_new_lines(path, 0)
            except OSError:
                continue
            if lines:
                pending.append((path, {"offset": 0}, lines, offset))

    total_events = 0
    seen_sessions = set()
    for path, state, lines, offset in pending:
        try:
            fallback_ms = int(path.stat().st_mtime * 1000)
        except OSError:
            fallback_ms = 0
        events = {}
        info = {}
        raw_starts = state.get("req_starts") if isinstance(state, dict) else None
        req_starts = dict(raw_starts) if isinstance(raw_starts, dict) else {}
        for raw in lines:
            has_title_hint = b'"custom-title"' in raw or b'"ai-title"' in raw
            has_req_hint = b'"api-request"' in raw
            if not has_title_hint and not has_req_hint and b'"usage"' not in raw:
                continue
            try:
                obj = json.loads(raw)
            except ValueError:
                continue
            typ = obj.get("type")
            if typ == "api-request":
                rid = obj.get("id")
                start_ms = iso_ms(obj.get("timestamp"))
                if rid and start_ms:
                    req_starts[str(rid)] = start_ms
                continue
            session = obj.get("sessionId") or path.stem
            slot = info.setdefault(session, {"title": "", "cwd": ""})
            if typ in ("custom-title", "ai-title"):
                slot["title"] = (
                    obj.get("customTitle") or obj.get("aiTitle") or obj.get("title") or slot["title"]
                )
                continue
            slot["cwd"] = obj.get("cwd") or slot["cwd"]
            dur_ms = None
            req_ref = obj.get("requestRef")
            if req_ref:
                start_ms = req_starts.get(str(req_ref))
                end_ms = iso_ms(obj.get("timestamp"))
                if start_ms and end_ms and end_ms > start_ms:
                    dur_ms = end_ms - start_ms
            event = parse_claude_usage(obj, session, fallback_ms, duration_ms=dur_ms)
            if event:
                events[event[0]] = event

        insert_events(conn, events.values())
        upsert_sessions(conn, [("claude", sid, v["title"], v["cwd"]) for sid, v in info.items()])
        tail_starts = dict(list(req_starts.items())[-64:]) if req_starts else {}
        meta_set_json(conn, "claude_file_v2:" + str(path), {"offset": offset, "req_starts": tail_starts})
        total_events += len(events)
        seen_sessions.update(info.keys())

    return {
        "files": len(files),
        "events": total_events,
        "sessions": len(seen_sessions),
        "excluded": excluded_dirs,
    }
