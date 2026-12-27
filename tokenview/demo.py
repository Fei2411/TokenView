"""Deterministic synthetic dataset generator for `tokenview --demo` and clean screenshots."""

import random
import time

from .db import init_db, insert_events, make_event, open_db, upsert_sessions

_PROJECTS = (
    "/workspace/acme-api",
    "/workspace/web-console",
    "/workspace/cli-toolkit",
    "/workspace/docs-site",
)

# Pareto-weighted heavy coding-agent profiles:
# primary daily driver (~55%), core companions (~35%), and a quiet long tail (~10%).
_PROFILES = (
    # (source, agent, provider, model, raw_model, variant_fp, cache_ratio, uses_1h, reported_unit, base_tps, base_ttft_ms, weight, ctx_scale)
    ("antigravity", "Antigravity", "google", "gemini-4-neon", "gemini-4-neon-xhigh", "gemini-4-neon-r", 0.935, False, None, 138.0, 2100, 48, 1.55),
    ("devin", "Devin", "devin", "swe-2.1", "swe-2-1-high", "devin/swe-2-1-preview", 0.915, False, None, 98.0, 1500, 16, 1.25),
    ("claude", "Claude Code", "anthropic", "claude-opus-5-5", "claude-opus-5-5", "claude-opus-5-5-20261201", 0.922, True, None, 72.0, None, 15, 1.20),
    ("dsbot", "DS Bot", "deepseek", "deepseek-v4.1-flash", "deepseek-flash", None, 0.938, False, None, None, None, 8, 1.00),
    ("codex", "Codex", "openai", "gpt-6.2-sol", "gpt-6.2-sol (xhigh)", None, 0.905, False, None, 89.0, 1800, 6, 1.05),
    ("claude", "Claude Code", "anthropic", "claude-sonnet-5-5", "claude-sonnet-5-5", None, 0.900, True, None, 106.0, None, 3, 0.90),
    ("cursor", "Cursor", "xai", "grok-4.6", "cursor-grok-4.6-high-fast", None, 0.885, False, 0.085, None, None, 2, 0.85),
    ("pi", "Pi", "anthropic", "claude-haiku-5-5", "claude-haiku-5-5", None, 0.895, False, None, 154.0, None, 2, 0.75),
)

_TITLES = (
    "Implement streaming pagination",
    "Fix timezone DST day boundary",
    "Add cache hit ratio breakdown",
    "Refactor SQLite incremental reader",
    "Write unit tests for parser",
    "Optimize table rendering",
    "Review authentication middleware",
    "Update OpenAPI schema and docs",
    "Investigate retry timeout edge case",
    "Polish empty state copy",
)

# Organic 7-day rhythm matching heavy multi-agent dev weeks (B-scale daily volume)
_DAY_RHYTHM = (0.64, 1.12, 0.78, 0.46, 1.22, 1.44, 1.56)


def populate_demo_db(db_path, days=14, seed=42, now_ms=None):
    """Initialize `db_path` and insert deterministic synthetic usage events."""
    rng = random.Random(seed)
    end_ms = int(now_ms if now_ms is not None else time.time() * 1000)
    day_ms = 86_400_000

    init_db(db_path=db_path)
    events = []
    sessions = []
    ev_seq = 0

    for day_offset in range(days - 1, -1, -1):
        day_base = end_ms - day_offset * day_ms
        if day_offset < len(_DAY_RHYTHM):
            day_scale = _DAY_RHYTHM[len(_DAY_RHYTHM) - 1 - day_offset]
        else:
            day_scale = rng.uniform(0.55, 1.25)

        # Concentrate each day on the primary driver plus 2-4 companions with deterministic base share
        companion_pool = [1, 2, 3, 4]
        k_core = 2 if day_scale < 0.7 else (3 if day_scale < 1.2 else 4)
        active_companions = sorted(rng.sample(companion_pool, k_core))
        if day_scale >= 0.9:
            active_companions.extend(rng.sample([5, 6, 7], rng.choice((1, 2))))
        comp_profiles = [_PROFILES[i] for i in active_companions]
        comp_weights = [p[11] for p in comp_profiles]

        # Heavy daily volume (~14B-15B tokens across 7d, ~1.2B-3.6B/day)
        total_sessions = max(56, int(round(156 * day_scale)))
        primary_sessions = int(round(total_sessions * rng.uniform(0.46, 0.56)))
        session_plan = [_PROFILES[0]] * primary_sessions + rng.choices(
            comp_profiles, weights=comp_weights, k=max(1, total_sessions - primary_sessions)
        )
        rng.shuffle(session_plan)

        for s_idx, profile in enumerate(session_plan):
            (
                source,
                agent,
                provider,
                model,
                raw_model,
                variant_fp,
                hit_ratio,
                uses_1h,
                reported_unit,
                base_tps,
                base_ttft_ms,
                _weight,
                ctx_scale,
            ) = profile
            sid = "demo-%s-d%02d-s%03d" % (source, day_offset, s_idx)
            project = "" if source in ("dsbot", "cursor") else rng.choice(_PROJECTS)
            title = ("Bot-" + rng.choice(("Chief", "Research", "Triage"))) if source == "dsbot" else rng.choice(_TITLES)
            sessions.append((source, sid, title, project))

            hour = rng.choice((9, 10, 11, 13, 14, 15, 16, 17, 20, 21, 22, 23))
            cur_ms = day_base - (12 - hour) * 3_600_000 + rng.randint(0, 2_400_000)
            if cur_ms > end_ms:
                cur_ms = end_ms - rng.randint(60_000, 1_800_000)

            turns = rng.randint(24, 48) if ctx_scale >= 1.2 else rng.randint(14, 30)
            context = int(rng.randint(36_000, 115_000) * ctx_scale)
            use_variant_session = bool(variant_fp and rng.random() < 0.22)
            for t_idx in range(turns):
                ev_seq += 1
                is_compaction = t_idx == turns - 4 and turns >= 30 and source in ("antigravity", "pi", "dsbot")
                kind = "compaction" if is_compaction else "turn"
                ratio = max(0.82, min(0.978, hit_ratio + rng.uniform(-0.025, 0.02)))
                cache_read = 0 if t_idx == 0 else int(context * ratio)
                fresh_in = max(320, int(context - cache_read) + rng.randint(180, 1_800))
                cache_write = int(fresh_in * rng.uniform(0.35, 0.85)) if source in ("claude", "codex", "pi") else 0
                cw_1h = int(cache_write * rng.choice((0.0, 0.5, 1.0))) if (uses_1h and cache_write) else 0
                out_tok = rng.randint(900, 5_600)
                reported = round(reported_unit * rng.uniform(0.6, 2.2), 6) if reported_unit else None
                dur_ms = None
                ttft_ms = None
                if base_tps:
                    ttft_val = int(base_ttft_ms * rng.uniform(0.7, 1.35)) if base_ttft_ms else None
                    dec_tps = base_tps * rng.uniform(0.85, 1.18)
                    decode_ms = int(round(out_tok * 1000.0 / dec_tps))
                    dur_ms = (ttft_val or int(rng.uniform(420, 1200))) + decode_ms
                    ttft_ms = ttft_val

                fp = variant_fp if (use_variant_session and t_idx >= turns // 2) else model
                events.append(
                    make_event(
                        "demo:%07d" % ev_seq,
                        source,
                        sid,
                        agent,
                        provider,
                        model,
                        kind,
                        cur_ms,
                        fresh_in,
                        cache_read,
                        cache_write,
                        out_tok,
                        cache_write_1h=cw_1h,
                        reported_cost=reported,
                        raw_model=raw_model,
                        fingerprint=fp,
                        duration_ms=dur_ms,
                        ttft_ms=ttft_ms,
                    )
                )
                context = int(context * 0.48) if is_compaction else min(680_000, context + int(rng.randint(6_000, 18_000) * ctx_scale))
                cur_ms = min(end_ms, cur_ms + rng.randint(10_000, 75_000))

    conn = open_db(db_path=db_path)
    try:
        insert_events(conn, events)
        upsert_sessions(conn, sessions)
        conn.commit()
    finally:
        conn.close()

    return {"events": len(events), "sessions": len(sessions)}
