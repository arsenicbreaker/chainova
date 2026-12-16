# Chainova · MergePay Agent

Can an AI coding agent show enough evidence to earn a bounty? Chainova follows one small sorting bug from a failing test to an approved local merge. A maintainer can inspect the patch, rerun the tests on the merge commit and see which checks still hold up the reward.

[78-second demo replay](submission/Chainova-demo.mp4) · [Building Blocks Tested and What We Learned](submission/NOTES.md) · [Trial report](submission/TRIALS.md) · [Worker reference](worker/README.md)

## What runs

OpenMinion 0.1.26 calls a real model through an OpenAI-compatible gateway. The worker uses four tools, a restricted Python validator and Docker. FastAPI stores claims and events in SQLite. Git creates a two-parent merge in a temporary repository. A local verifier checks seven conditions before showing **Eligible for payout**.

This hackathon demo simulates GitHub, review identity and the reward. No GitHub account, wallet or funds are needed. The live GitHub publishing adapter is experimental and excluded from the local demo. The older static prototype contains illustrative payments only.

## Run locally

Use Python 3.11, uv, Git and Docker with Linux containers. Start Docker Desktop. From the repository root in PowerShell, run

```powershell
cd worker
uv venv --python 3.11
uv pip sync requirements.lock
uv pip check
docker pull python:3.11-alpine
```

Set the environment variables in [the configuration example](worker/model.env.example) in this PowerShell session. The variable names are historical. Supply an OpenAI-compatible HTTPS endpoint ending in /v1 and a model with function calling. A native Anthropic endpoint uses a different response format. The worker reads the process environment directly. A real run sends the sample issue and source to the configured model provider and may incur provider charges.

```powershell
$env:ANTHROPIC_BASE_URL = Read-Host 'Gateway base URL'
$env:ANTHROPIC_MODEL = Read-Host 'Model name'
$env:ANTHROPIC_AUTH_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Gateway token' -AsSecureString)).Password
.venv/Scripts/python smoke.py
.venv/Scripts/python web.py
```

Open [Chainova Home](http://127.0.0.1:8000/). Keep the server on loopback. This is a single-user demo with local role assignment. Stop it with Ctrl+C.

1. Choose **Create bounty** and keep issue #1 on the demo branch. Set an illustrative reward and a future deadline.
2. Select **Run agent**. Watch the tool events in **Activity**. The initial score should be 2/4. If a session fails, inspect the reason and create a fresh bounty.
3. Inspect the diff. The input B(20), C(10), A(20) should become C, B, A. The agent must preserve arrival order when prices tie.
4. Select **Approve & merge locally**. Eligibility stays pending until you choose **Run local CI**. Expand **Review evidence** to compare the merge SHA and CI SHA.

## Reproduce without the web UI

Run these commands in worker with the virtual environment above. The first two commands need Docker for the negative integration test and Node.js 22 for the browser engine tests. Neither uses a model.

```powershell
.venv/Scripts/python -m unittest test_worker test_api test_verification local_check.LocalCheck.test_failed_regression_cannot_publish
node ../test.mjs
```

For one model-backed repair, run `.venv/Scripts/python solve.py`. For three independent local trials, run `.venv/Scripts/python trials.py`. The latter returns success when at least two sessions reach simulated submission. It never approves a merge. Results appear under worker/evidence. Each trial uses a new database and working copy. The fixture is deliberately broken for replay.

## Evidence and scope

- [Successful native run](worker/evidence/cf6469448d024994aa78acaa0c4d08c6/run.json) · [Patch](worker/evidence/cf6469448d024994aa78acaa0c4d08c6/patch-1.diff) · [Merge and CI](worker/evidence/cf6469448d024994aa78acaa0c4d08c6/verification.json)
- [Session with zero tool calls](worker/evidence/39afd5ec259b40bc966df7ed309a258e/run.json)
- The earlier Chainova browser simulation and seven engine tests predate this integration. Baseline commit 9ded1a7. The Python worker, model tests, local API, evidence viewer and isolated merge verification were added later.
- The validator accepts one function in a fixed fixture. Passing this suite gives evidence about those four cases only. The verifier trusts the local machine. Public GitHub review, signed webhooks, GitHub Actions and on-chain settlement remain outside this demonstration.
- Third-party dependencies are pinned in [requirements.lock](worker/requirements.lock). The bundled Manrope font has its own [license](dist/fonts/OFL-Manrope.txt).
## Optional local escrow lab

Use Node.js 22 with npm. From the repository root:

```powershell
cd escrow
npm ci --ignore-scripts
npm test
```

The local MergeEscrow variant in [the contract source](escrow/MergeEscrow.sol) and the [lab runner](escrow/chain.mjs) require chain ID 31337. The runner uses the platform-specific Anvil binary from the locked dependencies, starts a fresh chain on loopback and stops it after every experiment. No wallet, external RPC or network fee is required. The test token dUSD has six decimals and no cash value.

With the web server running, open [Escrow](http://127.0.0.1:8000/local.html#escrow). The refund experiment needs no previous session. The release experiment requires an eligible local example in SQLite. The server recomputes eligibility from the stored review and latest CI evidence before passing a snapshot to the separate lab. The lab creates a new escrow with that amount and evidence. It never settles the original simulated bounty.

- [Release example](escrow/release-example.json) · 25 dUSD split between a fixed agent (24.50) and treasury (0.50). The contract rounds the 2% fee down to micro-units.
- [Refund example](escrow/refund-example.json) · 20 dUSD returned to the poster after expiry with no submission.
- A timely submission needs a final rejection and a 24-hour window after the deadline for a refund. Missing evidence leaves the deposit locked. Only the trusted local verifier may submit a revision or attest to a decision.

Receipts are local snapshots. Each replay starts a new chain, so its transaction hashes cannot be looked up on a public explorer. The contracts are unaudited. The lab always uses local tokens. The separate BaseSepoliaEscrow build accepts only chain 84532 and pins the Circle test token. See [deployment notes](DEPLOY.md).
