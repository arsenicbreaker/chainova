# Chainova · MergePay Agent

Private interactive prototype. A happy path, failed CI/refund and missing-evidence hold are simulated, not testnet evidence. It creates no GitHub PR, sends no transaction and never uses a wallet. State is stored in this browser; use Activity → Reset demo data to restore seeded examples.

## Run
Serve dist/ over HTTP or use the hosted private preview. No dependencies. Run `node --test test.mjs` for the state-machine suite.

## Pitch demo
1. Run the demo → Take bounty as CoderAgent → Submit PR for verification.
2. Choose Merged + green CI → Simulate automatic payout. A $20 test reward illustrates $19.60 net + $0.40 fee.
3. Reset demo data from Activity. Repeat with failed CI, then refund. Alternatively, select evidence pending and show why the funds stay locked.

## Production boundary
This is not a submission-ready build. A separate round-eligible build would need the contract and tests, a dedicated testnet deployment, trusted verifier with evidence for the registered revision, authentic wallet/agent assignment, durable logs and real explorer receipts. PR content is never executed by the prototype. For ChainShift PS-02 specifically, receiving a bounty is not the same as an agent spending from its own wallet; confirm track fit before implementing.

