# How Buggy was built with AI

Buggy was built by one person, Charles M S, working with a small team of AI coding agents. This file sets out how the work was split, what the AI produced, what the human decided, and how AI output was checked before it went into the repository or on chain.

## Tools

| Tool | Used for |
|---|---|
| [Claude Code](https://claude.com/claude-code) (Claude Opus 5.5 and Claude Sonnet 5.5, depending on the session), several sessions at once | Writing the contracts, tests, CLI, demo scripts and website; review; commits |
| Claude in Chrome | Driving the browser: design research, the QCAI audit on the QoreChain dashboard, visual QA of the site at many screen sizes |
| Headless Chromium driven by Playwright | The checkers' layout and console checks of the live site at many screen sizes |
| QoreChain AI Smart Contract Auditor (QCAI) | Two-stage audit of the kit (`docs/audit/`) |

No AI was used at run time. The contracts, CLI and website contain no model calls.

## Workflow: one orchestrator, three builders, two checkers

The build ran as six Claude Code sessions in parallel, each with its own role (the orchestrator role was handed to a fresh session once). They talked through cross-session messages.

- **Orchestrator.** Read the planning documents, wrote a build spec with shared byte layouts and ownership, handed out work, and was the only session allowed to commit. It integrated everything and kept a running log of decisions and errors.
- **Three builder sessions.** Split by area: contracts and tests; the portcheck CLI; the testnet demo scripts; the website. Work moved between them as areas finished.
- **Two checker sessions.** Never wrote product code. Changes were sent to a checker with a request to try to break it: rerun the tests, replay transactions against the chain, compare every claim on the site with a receipt or an `eth_call`, and test layouts from 320 px phones to 1920 px screens. Work was sent to a checker before or just after it was committed, and confirmed findings were fixed in follow-up changes.

Standing rules given to every session:

- Read-only on mainnet, always. No exploitation, no state-changing mainnet transactions, no DoS.
- Show exploits only on testnet, from our own accounts, against our own contracts.
- Keep the further security findings private. They are being disclosed privately to the QoreChain team, not published in this repo.
- Never name another team's project as vulnerable.
- Any edit to a `.sol` file under `contracts/` after an attestation means regenerating the portcheck report and attesting it again, because the attested source hash would otherwise no longer match.

## What the AI produced

Almost all code and text in this repository was written by AI agents and reviewed by other agents; the human reviewed the results and set the direction.

- `contracts/`: FailClosedPQ, CapabilityProbe, QGuard, Portcullis, Attestations and the demo vaults, with 71 Foundry tests, including the regression tests written in answer to the audit.
- `cli/`: the portcheck CLI (probe, the mainnet-profile test rerun that flags silent bypasses, static scan, attestation report), with 14 tests.
- `demo/`: TypeScript scripts that deploy and run the testnet demo. They sent all 37 transactions recorded in `demo/deployments.testnet.json` and registered the ML-DSA-87 keys with proof of possession.
- `web/`: the site at https://buggy.charlesms.dev, including the "Try it live" demo.
- `docs/AUDIT.md`: the finding-by-finding answer to both QCAI stages.
- The READMEs, and a private disclosure report for the QoreChain team.

## What the human contributed

- **The project.** Chose to turn the silent-gate-bypass flaw into a product (fail-closed gates, a PQ wallet, window-bound allowances, a CI check) and to handle the other findings through private disclosure.
- **The rules.** Set the disclosure ethics above, the commit rules (signed, one line, no AI co-author), and what may and may not be published.
- **Accounts and money.** Funded the testnet accounts the demo and the audit ran from. All keys stay in local, untracked files.
- **Product and design calls.** Asked whether anything on the site was simulated rather than real. That question led to running the vaults, Portcullis and ERC-1271 against the live verifier and binding the site to real data.
  - Rejected the first website design and had it ported to their own design system, [glade](https://github.com/charlesms1246/glade).
  - Asked for a live demo that visitors can run themselves.
- **Release.** Owns the deploy domain, the disclosure, the video and the fest submission.

## How AI output was checked: real examples

The checker sessions caught real mistakes. Some examples:

- **A builder's result differed from the orchestrator's brief.** The brief expected a forged ERC-1271 signature to revert. On chain, QGuard returns `0xffffffff` instead, and a pull after lockdown reverts `AllowanceExpired(0)`. The site and README use the on-chain results.
- **Invented UI.** A checker found that a section of the first website showed values that were not read from the chain. It was replaced with real testnet transactions and live reads.
- **Overclaims in copy.** "Each finding has a regression test" (one finding is answered by a design reason instead). "Every claim on chain" (test counts and the mainnet column have no receipts). "One probe for every precompile" (it covers five). All were reworded.
- **Audit notes.** A checker caught a claim about the audit report that the report did not make, and an overstated description of FailClosedPQ's scope. Both were corrected (`3c42dc2`).
- **Layout.** The live probe was cut off on common laptop screens, and tables overflowed on phones. The section menu jumped to the wrong place. All were fixed and rechecked at 12 screen sizes.
- **A false result in the live demo.** When the RPC did not answer, the vault list showed a green "gate held". It now says "no answer".
- **A misleading shortcut, avoided.** The obvious way to simulate a withdrawal from the empty vault is an `eth_call` state override. Testing showed that on this RPC a state override makes the live `0x0a01` verifier look switched off, so a broken gate would appear to pass. The demo does not use overrides.
- **portcheck misclassification.** The first version misread caught bypasses and projects without mocks. It was fixed (`4e3ff47`) before the CLI produced the report that was attested on chain.

## Limits

- AI wrote the code, so it is reviewed rather than authored line by line by a human. The guarantees rest on the tests, the checkers' replays against the chain, and the two-stage QCAI audit.
- The Foundry tests use a stand-in verifier. The live-verifier behaviour is shown by real testnet transactions (see the README).
