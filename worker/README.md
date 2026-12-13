# Phase 0 · Chainova worker

Baseline 9ded1a7a9e7033467fe60f428c9d79bdac8cdc2a. Existing browser simulation and 7 prototype tests predate this worker.

Run from worker in PowerShell with uv and Python 3.11.

```powershell
uv venv --python 3.11
uv pip sync requirements.lock
.venv/Scripts/python smoke.py
.venv/Scripts/python -m unittest discover -s fixture -v
```

Set ANTHROPIC_BASE_URL (HTTPS gateway ending in /v1), ANTHROPIC_MODEL and ANTHROPIC_AUTH_TOKEN in the process environment before running smoke.py. No .env loader. Keep credentials out of Git. Despite these local variable names, this gateway returns OpenAI chat completions with choices, so the SDK uses the OpenAI adapter. A native Anthropic endpoint requires a different adapter.

On 13 Dec 2026 the SDK returned the random challenge with a default agent prefix. The check accepts that prefix and verifies the exact remaining text. Model name is a gateway alias.

```text
PASS OpenMinion 0.1.26 model=my-combo session=36343e286e004ee0a83a1e1762945571
```

The fixture command deliberately exits 1 with two failures (see baseline.txt). The ID tie-breaker reorders equal prices. Keep this baseline unchanged and patch a disposable copy in Phase 1. Only issue.md and orders.py should be visible to the model.
