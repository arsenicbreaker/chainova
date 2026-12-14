# Three local trials · 14 December 2026

**2 of 3 reached simulated submission.** The criterion was fixed before the run. Each successful session produced a patch without a human code edit. The worker and publisher both reran the four regression tests.

| Native session | Model calls | Tool calls | Patch attempts | Worker seconds | Total seconds | Outcome |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [82bf942e](../worker/evidence/82bf942e63e2415e984094847156f3d5/run.json) | 11 | 4 | 1 | 144.16 | 149.20 | 2/4 to 4/4, submitted |
| [4a513ec2](../worker/evidence/4a513ec274114605a0cddf4dccc0f11f/run.json) | 3 | 0 | 0 | 41.27 | 41.33 | No patch, no submission |
| [50562265](../worker/evidence/50562265018f43fe9fe4231c1b1b7026/run.json) | 11 | 4 | 1 | 100.45 | 102.83 | 2/4 to 4/4, submitted |

[Machine-readable batch](../worker/evidence/trials-13250edaa64f4c7682d0c65b11ba47ad.json) · [First diff](../worker/evidence/82bf942e63e2415e984094847156f3d5/patch-1.diff) · [Third diff](../worker/evidence/50562265018f43fe9fe4231c1b1b7026/patch-1.diff)

## Method

We cloned local revision 49fbeb5079825d8d1134cd33d026e7bbe9c35679 into a new directory, created a fresh Python 3.11.15 environment and synced 48 locked packages. The test harness was added to that copy. Thirteen Python tests and seven Node tests passed. The same machine, Docker engine and real model gateway were used throughout. The gateway alias was my-combo. We did not verify its upstream model identity.

Run `.venv/Scripts/python trials.py` from worker. The script runs three sessions sequentially with a fresh SQLite database, bounty ID, session and temporary working copy each time. Input files were identical. The batch includes the SHA-256 digest of orders.py, test_orders.py and issue.md concatenated in that order with null separators. Worker duration covers the native session and baseline checks. Total duration also includes claiming, forwarding events and publisher verification.

The second session used no tools despite three model calls. Its original test failures remained. No guided fallback or replacement trial was counted. This small sample measures one local task and cannot establish a general success rate.

These runs stop at simulated submission. They use the same demo issue and branch names in isolated databases. They do not establish live GitHub acceptance, independent reviewer reproduction or webhook handling. The separate [merge example](../worker/evidence/cf6469448d024994aa78acaa0c4d08c6/verification.json) and video predate this batch and are excluded from the score.

### Line endings

The trial checkout used CRLF. The raw fixture hash in the batch starts with f51fe768. The packaged LF copy has a different raw hash. After converting CRLF to LF the two inputs have the same SHA-256, 949223d4ef2bef2a8f16699aa2b4d31abadbd8a806e546cedfa63c5d213aee48. Python reads these fixtures in universal newline mode.
