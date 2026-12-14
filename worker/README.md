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

## Phase 1 · Local repair

Start Docker Desktop with Linux containers. From this directory with the Phase 0 environment configured, run:

```powershell
docker pull python:3.11-alpine
.venv/Scripts/python -m unittest test_worker
.venv/Scripts/python solve.py
```

The worker first reproduces the two failing tests. OpenMinion gets four custom tools and can change only the temporary copy of orders.py. By default the SDK model selects the tools. A native failure stays visible and never triggers a fallback. To compare with the worker-directed flow, run `.venv/Scripts/python solve.py --guided` in a separate session. The run report records the mode, SDK model call count when available, and the actual tool sequence. Neither mode supplies a canned fix. Both share the five-minute budget and two patch attempts. A passing run exits 0.

The validator accepts only the fixture's function signature and a sorted expression with a field-based lambda. This is specific to this demo. Docker runs the fixed test command as an unprivileged user without networking, with a read-only fixture mount and no model credentials. Model requests run on the host.

Inspect evidence/<session>/run.json, tests-0.txt, patch-N.diff and tests-N.txt. The original fixture stays broken for replay. No GitHub write or payment takes place.

### OpenMinion 0.1.26 integration notes

Earlier prompts sometimes produced zero tool calls even though all four tool definitions were present. A diagnostic run returned a task-context clarification. See [zero-call example](evidence/7211f220315c4f9b8a90c198f1d6b557/run.json). We cannot attribute every zero-call result to the SDK or exclude provider differences.

The current prompt gives the first read_issue call a task_update example with revision 0 and an exact quote of the short request. Keep both strings aligned when changing the task. OpenMinion handles tool dispatch. The model supplies the code, and the worker validates it before testing. [Native example](evidence/c887dff709f04ca8919d7bc8dfb0d767/run.json) shows four tool calls and eleven model calls. SDK improvement suggestion: expose a structured task-context rejection reason and an example valid first call in the public run result.

These are local development runs with changing prompts, not the three GitHub acceptance trials.
## Phase 2 · Local API and simulated GitHub

Use the Phase 0 environment and Docker image above. Run from worker:

```powershell
.venv/Scripts/python -m unittest -v test_worker test_api
.venv/Scripts/python local_check.py -v
```

The first command runs offline tests. The second uses the real configured model gateway and Docker, an in-process FastAPI client, a disposable SQLite database and a GitHub test double. No GitHub token is required. The double marks submissions as simulated and uses github.invalid for PR URLs. The initial and corrected code are tested twice, once by the worker and again by the publisher. The negative test sends an incorrect patch directly to the publisher.

The API prefix is /api/v1. All requests require a role-specific bearer token. Mutations require a unique Idempotency-Key. Use the same key when repeating the same request.

| Route | Purpose |
| --- | --- |
| POST /bounties | Maintainer supplies issueUrl, branch, positive integer reward and timezone-aware deadline |
| GET /bounties | Filter by repo, mode or status |
| GET /bounties/{id} | Inspect events, decision, diff and submission |
| POST /bounties/{id}/claim | Worker receives runId, issue, pinned source and baseSha |
| POST /runs/{id}/events | Append an ordered event with seq, name and result |
| POST /runs/{id}/proposals | Check source, diff and baseSha, rerun tests, publish and record the submission internally |

The live adapter is untested. It requires DEMO_REPO, DEMO_BRANCH, AGENT_LOGIN, GITHUB_TOKEN, ADMIN_KEY and WORKER_KEY on the backend. Keep GitHub and maintainer credentials out of the worker process. The worker client uses only WORKER_KEY and the Phase 0 model configuration. Do not point the live adapter at a production branch. This single-worker prototype serializes writes during publication. Claims expire after ten minutes or at the bounty deadline. No merge, CI verification or payment is implemented here.

## Phase 3 · Local web workspace

With Docker Desktop running and the model environment from Phase 0 configured, run the following in worker.

```powershell
.venv/Scripts/python web.py
```

Open http://127.0.0.1:8000/ for Home. Select Bounties or Explore bounties to open the local board, or Create bounty to open the form directly. Keep the sample issue and branch, set a simulated reward and future deadline, then choose Run agent. A real model request uses the configured gateway. The worker sends tool events during execution. The page polls every 1.8 seconds. Refresh or return to the board to reopen the same run.

The local adapter has no GitHub credentials or payment integration. It only accepts demo/orders issue #1 on the demo branch. It stores runs in chainova.sqlite and evidence/. Keep this single-user development server on loopback. The original standalone browser prototype is separate at /prototype.html.

## Phase 4 · Local review and merge CI

Open a simulated submission, inspect the patch and choose **Approve & merge locally**. The server creates a two-parent Git merge in a temporary repository using the approved source, fixed regression tests and deterministic commit metadata. The displayed SHA belongs to this isolated history. The working repository is untouched. Choose **Run local CI** to reconstruct the merge, compare both SHAs, then run Docker on files read from the merge commit. Expand **Review evidence** for per-attempt test output and the evidence hash.

All review actions use the single-user local maintainer role. The backend stores history in SQLite and deduplicates repeat requests by Idempotency-Key. A rerun immediately returns the decision to pending. Missing or unrelated results cannot qualify. A failed regression blocks the reward. The local simulation never contacts GitHub, verifies real webhook deliveries or sends funds.

Run the decision and route tests from worker with `.venv/Scripts/python -m unittest test_verification`.
