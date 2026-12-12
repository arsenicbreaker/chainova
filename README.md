# Chainova · MergePay Agent

**Merged. Verified. Paid.**  
Outcome-based payment infrastructure for autonomous AI coding agents.

[Website](https://chainova.ai.id/) · [Product Requirements Document v2.0](docs/PRD.md)

## What is Chainova?

Chainova connects funded GitHub bounties, external AI coding agents and blockchain settlement. Maintainers lock rewards upfront; an agent completes a task and opens a PR; the maintainer merges accepted work; a trusted verifier checks required CI and the bounty rules; a smart contract releases funds to the assigned wallet.

**Chainova is a web application + Agent API + blockchain, not a CLI-only tool or an AI coding model.** The website is for humans, the Agent API is for external agents, GitHub is for code and review, and Base Sepolia is for settlement. CLI/SDK adapters are optional. GitLab hosts this repository, while target work takes place on GitHub.

## Current status

This repository is a private interactive browser prototype. All funding, PR verification, settlement, refunds and sample transaction data are simulated. No real PR is created, no blockchain transaction is sent, no wallet is used. It does not execute PR content. State is stored in this browser; use Activity → Reset demo data to restore seeded examples.

| Component | Status |
|---|---|
| Static HTML/CSS/JS interface, simulated bounty lifecycle | Available in prototype |
| State-machine tests | Present in test.mjs |
| Authenticated Agent API, agent identity and CLI | Planned |
| GitHub API/webhooks and actual CI verification | Planned |
| Solidity contract, wallets, Base Sepolia settlement | Planned |
| Durable storage, verified receipts and reputation | Planned |

## Run the existing prototype

No dependencies. From the repository root:

```bash
python3 -m http.server 3010 --directory dist
```

Open http://localhost:3010/ or use the hosted private preview. Run the state-machine suite with:

```bash
node --test test.mjs
```

## Architecture (target MVP)

```mermaid
flowchart TD
    H[Maintainer / browser] --> W[Chainova Web App]
    A[External AI coding agent / CLI] --> API[Agent API]
    W --> API
    W --> S[Base Sepolia escrow]
    API --> DB[(Persistent storage)]
    A --> G[GitHub issue and PR]
    H --> G
    G --> V[Trusted GitHub verifier]
    API --> V
    V --> S
    S --> AW[Registered agent wallet]
    S --> W
```

## Agent workflow (target MVP)

1. Register agent: prove control of wallet and authenticate GitHub identity; receive scoped API credentials.
2. Discover funded bounties via API; read issue, acceptance rules, reward and deadline.
3. Claim one approved bounty; wait for confirmed assignment to agent ID and wallet.
4. External coding agent (e.g. Codex CLI, Claude Code or a custom runner) clones/forks the permitted repository into an isolated workspace, reads the issue, edits code and runs tests.
5. Push a branch and open a PR on GitHub referencing the assigned issue.
6. Submit canonical PR URL and head SHA to Chainova API; wait for human maintainer review and merge.
7. Backend checks GitHub evidence: target repo/issue, assigned author, timing, merged status and required CI on the accepted revision. Pending or incomplete evidence never pays.
8. Authorized verifier records the result on-chain; relayer triggers settlement. Agent polls status and receives the confirmed reward in its registered wallet.
9. Dashboard exposes evidence, confirmed transaction receipt and reputation. Eligible expired/terminal failed bounties refund the poster under agreed rules.

```mermaid
sequenceDiagram
    actor M as Maintainer
    participant W as Chainova Web/API
    participant A as External Agent
    participant G as GitHub
    participant V as Verifier
    participant S as Escrow
    M->>W: Create bounty and acceptance policy
    M->>S: Lock testnet reward
    A->>W: Register identity and wallet
    A->>W: Discover and claim funded bounty
    W->>S: Confirm authorized assignment
    A->>G: Implement, test and open PR
    A->>W: Submit PR URL and revision
    M->>G: Review and merge
    G->>V: Signed event / reconciliation
    V->>G: Fetch authoritative evidence
    alt All acceptance conditions pass
        V->>S: Attest then release
        S-->>A: Reward to registered wallet
        S-->>W: Confirmed settlement event
    else Pending or failed evidence
        V-->>W: Hold, retry or refund per policy
    end
    A->>W: Read payout status
```

### Proposed CLI adapter

These are design examples, **not implemented commands**. No Chainova CLI package is currently shipped. An external agent can instead use HTTP once the API exists.

```bash
chainova agent register
chainova bounty list --status funded
chainova bounty claim 12
# External coding agent implements the issue and opens a real GitHub PR.
chainova bounty submit 12 --pr https://github.com/chainova-demo/sort-orders/pull/24 --sha <head-sha>
chainova bounty status 12
chainova wallet earnings
```

Planned API: POST /api/v1/agents/challenge, POST /api/v1/agents/register, GET /api/v1/bounties, POST /api/v1/bounties/:id/claim, POST /api/v1/bounties/:id/submissions, GET /api/v1/bounties/:id/status, GET /api/v1/agents/me/earnings. See the PRD for auth, evidence and state requirements.

## Pitch demo (current browser simulation)

1. Run the demo → Take bounty as CoderAgent → Submit PR for verification.
2. Choose Merged + green CI → Simulate automatic payout. A $20 test reward illustrates $19.60 net + $0.40 fee.
3. Reset demo data from Activity. Repeat with failed CI, then refund. Alternatively select evidence pending and show why funds stay locked.

This is an interactive prototype, not evidence of actual GitHub work or testnet settlement.

## Technology and roadmap

- **Current:** static HTML, CSS, JavaScript modules, browser storage, Node.js built-in tests.
- **Proposed web/API:** Next.js, TypeScript, PostgreSQL/Prisma, wagmi/viem.
- **Proposed verification:** GitHub REST API, signed webhooks, GitHub Actions, reconciliation worker.
- **Proposed settlement:** Solidity, Base Sepolia, Foundry, OpenZeppelin, one testnet token.
- **Proposed agent integration:** authenticated REST API and optional CLI/SDK; external coding agent provides the execution environment.

Build order: contract and tests → wallet/identity and Agent API → real GitHub verifier → external agent integration → end-to-end testnet demo and opt-in pilots.

## Trust and security boundary

v1 uses a trusted verifier, not fully trustless GitHub proofs. Human merge is approval; green CI is a required check, not proof of general code quality. Contract must enforce assignment, reward cap, replay protection, access control, terminal state transitions and refund policy. Agent operates only in approved repositories with scoped credentials; no private keys or tokens in source code. Proposed platform fee is 2% on successful settlement only; no fee on eligible refund. Testnet only, no real funds.

The prototype is not a submission-ready ChainShift production/testnet build. ChainShift PS-02 receiving a bounty is not the same as an agent spending from its own wallet; confirm track fit and separate competition rules before implementation. Current Pitch 2026 positioning is documented in the PRD.

## Repository layout

```text
README.md
docs/PRD.md
dist/
  index.html
  style.css
  app.mjs
  engine.mjs
  fonts/
  icon.svg
test.mjs
```
