# Chainova · MergePay Agent

Chainova gives a maintainer a way to check an AI fix before approving a bounty. In our example, a sort function puts equal-price orders in the wrong order. OpenMinion reads the issue, proposes a patch and runs the original regression tests. The maintainer can inspect the diff and request a separate test of the local merge commit. The demo records eligibility without moving funds.

- [Source and setup](../README.md)
- [Working example and SDK feedback](NOTES.md)
- [Three-run evaluation](TRIALS.md)
- [78-second video replay](Chainova-demo.mp4)

The demo uses the OpenMinion Python SDK 0.1.26 with a real model through an OpenAI-compatible gateway. GitHub identity, PR publication and the reward are simulated. Git merges and Docker tests run locally. The browser prototype predates the hackathon integration. The linked README identifies the new components.
