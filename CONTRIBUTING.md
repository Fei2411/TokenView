# Contributing to TokenView

Thank you for helping improve TokenView!

## Design Principles

- **Zero third-party dependencies**: keep the backend on Python 3 standard library (`>= 3.10`) and the frontend on vanilla ES Modules (no external CDNs or build tools).
- **Read-only on upstream agent logs**: never modify another agent's database or log files. For live SQLite databases in WAL mode, use `tokenview.db.copy_sqlite_safe()` to snapshot before reading.
- **Privacy & localhost safety**: never log or upload user session content, and keep `127.0.0.1` binding plus `Host` / `Origin` checks intact.

## Running Tests

```bash
# Bytecode check & standard synthetic unit + HTTP integration tests
python -m compileall -q tokenview tests
python -m unittest discover -s tests -v

# Optional: full read-only reconciliation against your own local logs (isolated temp DB)
TOKENVIEW_RECONCILE=1 python -m unittest discover -s tests -v
```

## Updating Model Prices

Edit `prices.json` with USD rates per 1M tokens (`input`, `output`, `cache_read`, `cache_write`, and optional `cache_write_1h`). Set `"assumed": true` only if official published pricing is not yet available.

For personal overrides without dirtying git, edit prices in the UI (saved to `data/prices.local.json`).

## Adding a New Agent Ingestor

1. Create `tokenview/ingest/<agent>.py` exporting `SOURCE_META` and `ingest(conn, ...)`.
2. Split tokens into the four mutually exclusive buckets: `input`, `cache_read`, `cache_write`, `output` (plus `cache_write_1h` when known, `reported_cost` if authoritative, and optional `raw_model` / `fingerprint` / `duration_ms` / `ttft_ms`).
3. Use `tokenview.db.make_event()`, `insert_events()`, and `upsert_sessions()`, and assign stable deduplicated event IDs.
4. Register the module in `tokenview/ingest/__init__.py` (`INGESTORS` and `SOURCE_INFO`), `subscriptions.json`, and `web/js/format.js` (color maps).
5. Add synthetic fixture tests in `tests/test_ingestors.py` using neutral placeholder paths (no personal usernames, real session UUIDs, or machine-specific paths).
6. Document the new source in both `README.md` and `README.zh-CN.md`.

## License

By submitting a contribution, you agree that your work will be licensed under the [Apache License 2.0](./LICENSE).
