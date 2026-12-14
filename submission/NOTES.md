# Chainova · Cortensor Hackathon #5

## Building Blocks Tested

The experiment asks whether a coding agent can repair one reproducible bug and leave enough evidence for a maintainer to verify the result. [Setup](../README.md) · [Trial results](TRIALS.md) · [Video replay](Chainova-demo.mp4)

| Component | How we tested it | Observation |
| --- | --- | --- |
| Python SDK 0.1.26 | A new Agent session and ID per bounty, OpenAI adapter, real model through the my-combo gateway alias | The alias does not establish which upstream model served each request. No Portal or Gemma4 evaluation was performed. |
| Tool selection | Register read_issue, read_source, apply_patch and run_tests. Give the first call an explicit task_update example. | [Native trace](../worker/evidence/cf6469448d024994aa78acaa0c4d08c6/run.json) shows four tools and one patch. The prompt guides the first action. The SDK dispatches the calls. |
| Permissions | Read tools use READ_ONLY. The worker approves only the patch and test tools. | [Worker tests](../worker/test_worker.py) reject edits to tests and workflow files. The application enforces the path and AST limits. |
| Failure handling | Try a rejected patch, a second failed patch and an expired session. Preserve failed attempts. | Unit tests verify limits. A [real session](../worker/evidence/39afd5ec259b40bc966df7ed309a258e/run.json) stopped without a patch. Guided mode is opt-in and excluded from the trial batch. |
| Test execution | The trusted regression suite runs in a read-only Docker mount without network or model credentials. The publisher repeats both baseline and patched tests. | The example improves from [two failures](../worker/evidence/cf6469448d024994aa78acaa0c4d08c6/tests-0.txt) to [four passes](../worker/evidence/cf6469448d024994aa78acaa0c4d08c6/tests-1.txt), including a tie case omitted from the issue. |
| Verification | The local maintainer action creates a temporary Git merge. A separate Docker run tests the merged files. | [Local evidence](../worker/evidence/cf6469448d024994aa78acaa0c4d08c6/verification.json) records matching SHAs and seven checks. No independent GitHub reviewer, webhook or settlement was involved. |

## What We Learned

### A completed model turn can leave the issue untouched

To reproduce, configure a tool-capable gateway and run the native worker on the unchanged fixture. Compare session traces across fresh IDs. We expected the model to start with read_issue. Session [39afd5ec](../worker/evidence/39afd5ec259b40bc966df7ed309a258e/run.json) recorded three model calls, zero tools and no patch. Another session with the same fixture succeeded. This is intermittent. Earlier diagnostic messages mentioned a task-context clarification, but the counters alone cannot distinguish an SDK decision from a provider response.

A developer needs to know whether to fix the prompt, change the gateway or ask the maintainer a question. We suggest returning a structured end reason alongside tool counts, including a task-context validation category and a redacted field path when applicable. A test could assert that an invalid first task update returns a reason without revealing prompt text.

### The last successful tool can precede the final answer by over a minute

Run the three-trial script and compare the last run_tests timestamp to the session duration. In [82bf942e](../worker/evidence/82bf942e63e2415e984094847156f3d5/run.json), tests passed at 52.14 seconds. The SDK session finished at 144.16 seconds, leaving 92.02 seconds after the last tool. The publisher verified the result separately. This timing includes provider and runtime work. We did not isolate the source of the delay.

The dashboard can show passed worker tests while the publisher is still waiting. Exposing stage timestamps for final generation, validation and retries would help operators locate the delay. Test the instrumentation with an intentionally slow final model response and verify that no extra patch is counted.

### Make gateway compatibility visible during setup

A gateway initially configured with Anthropic-style variable names returned an OpenAI-shaped response. Switching to the OpenAI adapter resolved our smoke check. This is an integration observation. A small diagnostic that reports the expected and detected response families, without headers or response text, would have shortened setup.

## Scope and credits

The original browser bounty prototype existed before the OpenMinion integration. The current implementation adds the worker, publisher checks, local Git replay and browser evidence view. Codex assisted with implementation, testing and documentation. The recorded model patches came from native SDK runs. The sample domain is intentionally narrow. The video replays saved events and compresses idle time. No on-chain payment occurred.
