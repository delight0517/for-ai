# Expiring context and adaptive runner

The MCP tool `auto_for_ai_ephemeral_memory` stores explicitly selected summaries in a local cache. It does not import chat transcripts or delete BlueCloud notes. Use `action=put` with a stable key, summary, optional priority (0–5), and ttlSeconds (60–604800, default 86400). Reusing a key replaces its cached summary. Use `action=search` with a short query and limit (1–10). Higher priority matching summaries come first. Use `action=purge` to remove expired cache entries immediately.

Expired entries are excluded and removed on cache access. The runner also purges while idle. If neither runs, physical removal waits until the next access. The default directory is `~/.for-ai/ephemeral-memory`; set `FOR_AI_EPHEMERAL_CACHE_DIR` to override it. Keep it on a private local disk and avoid storing secrets.

The runner starts with 30-second idle checks and doubles the delay up to 900 seconds. Work resets the delay. No model invocation is made for an empty queue. Stop remains responsive through one-second checks. Existing slice limits still apply. For continuous operation use:

```sh
python3 tools/for-ai-bridge/auto_for_ai_luna_runner.py start --background --max-slices 0
```

Use `--once` for one pass or `--no-watch` to exit when idle. Stop with the existing runner `stop` command. The process must be running for automatic checks. Existing priority and urgent flags remain first; user-added unstructured inputs are ranked next.

Run focused tests with `python3 -m unittest discover -s tools/for-ai-bridge -p test_for_ai_ephemeral_memory.py`.
