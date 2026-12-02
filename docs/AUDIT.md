# QCAI audit — two stages

Tool: QoreChain AI Smart Contract Auditor (dashboard.qorechain.io/audit), setting **Ethereum (EVM/Solidity)** for both stages.

Scope (identical input both stages): `contracts/src/FailClosedPQ.sol`, `CapabilityProbe.sol`, `Attestations.sol`, `QGuard.sol`,
`Portcullis.sol` and `contracts/src/demo/GuardedVault.sol`, concatenated into one file. `NaiveVault.sol` is excluded because it
is deliberately vulnerable (it is the exploit half of the demo), and `DemoToken.sol` is a test token.

| Stage | Date | Report | Score | Issues |
|---|---|---|---|---|
| 1 | 2026-12-02 | [`audit/2026-12-02-stage1-qcai.pdf`](audit/2026-12-02-stage1-qcai.pdf) | 45 / 100, risk HIGH | 7 |
| 2 | 2026-12-02 | [`audit/2026-12-02-stage2-qcai.pdf`](audit/2026-12-02-stage2-qcai.pdf) | 65 / 100, risk HIGH | 6 |

The PDFs carry the auditor's local timestamps (UTC+05:30, 3 Dec); both runs were on 2 Dec UTC.

Known tool limit: on EVM settings "Quantum safe" is shown as *Not scored*, so the PQ design is explained below rather than scored.

## Stage 1 findings → resolution

None of the seven findings required a change to `contracts/src`. Each one is answered by a regression test in
[`contracts/test/AuditRegression.t.sol`](../contracts/test/AuditRegression.t.sol) or by the reasoning given. The deployed
contracts on diana are therefore unchanged, and their attested codehash stays valid.

| # | Finding (severity) | Resolution | Regression test |
|---|---|---|---|
| 1 | Potential reentrancy in `GuardedVault.withdraw` (CRITICAL) | **False positive.** The nonce is consumed (`nonce++`) inside the signed message *before* the external call, so a re-entrant call verifies against the next nonce and needs a new ML-DSA-87 signature. The test pays a receiver that immediately replays the same withdrawal; the replay reverts `PQSignatureInvalid` and only one payment leaves the vault. | `test_audit1_guardedVaultReentrantReplayRejected` |
| 2 | Missing access control in `Portcullis.lockdown` (HIGH) | **False positive.** `lockdown` only writes `allowance[msg.sender][token][spender]`; a caller can never reach another owner's grant. | `test_audit2_lockdownCannotTouchAnotherOwnersGrant` |
| 3 | Potential overflow in `Portcullis.transferFrom` (HIGH) | **False positive.** `amount > remaining` reverts `InsufficientAllowance` before the subtraction, and Solidity 0.8 arithmetic is checked. | `test_audit3_overCapRevertsInsufficientAllowanceNotOverflow` |
| 4 | Unchecked return values in `Portcullis._safeTransferFrom` (MEDIUM) | **False positive.** The call succeeds only if it did not revert and either returned `true` or returned nothing from an address with code; otherwise it reverts (`TransferFailed`, or a decode revert for a non-boolean reply), and the allowance is not consumed. | `test_audit4_falseReturningTokenRevertsAndKeepsAllowance`, `test_audit4_codelessTokenRevertsAndKeepsAllowance` |
| 5 | Potential front-running in `Attestations.attest` (MEDIUM) | **False positive.** The signature is verified under the ML-DSA-87 key registered (with proof of possession) to `msg.sender`, so a copied signature fails under any other account's key. The signed bytes do not name the attester; the binding is the sender's own proven key, and the per-attester nonce prevents replay. | `test_audit5_frontRunnerCannotUseAnotherAttestersSignature` |
| 6 | Unbounded loop in `Portcullis.lockdown` (LOW) | **Accepted, by design.** The array is supplied by the caller and only touches the caller's own grants, so only the caller pays for its length; no other user can be blocked. | none needed |
| 7 | ERC-1271 relies on precompiles that may be unavailable (INFO) | **By design.** Where the PQ precompiles are inactive, `isValidSignature` reverts instead of answering, so it can never approve a signature by default. | `test_audit7_erc1271RevertsWithoutPrecompiles`, `test_audit7_erc1271RevertsWithKeyStatusButNoVerifier` |

## Stage 2

Stage 2 was run on the same input, byte for byte (`contracts/src` did not change between the stages; only tests were added).
The higher score therefore reflects the auditor's own run-to-run variation, not a code change. Stage 2 repeated six of the
Stage 1 findings, several at a lower severity, and dropped the ERC-1271 note. One finding was reworded to name a different
function:

| Stage 2 finding (severity) | Same as Stage 1 # | Resolution | Regression test |
|---|---|---|---|
| Potential reentrancy in `withdraw` (CRITICAL) | 1 | False positive, as above. | `test_audit1_guardedVaultReentrantReplayRejected` |
| Missing access control in Portcullis: `approve` lets any user set allowances (HIGH) | 2 (now naming `approve`) | **False positive.** `approve` and `approveForWindow` only write `allowance[msg.sender][token][spender]`, so a caller can only create grants that spend its own tokens. | `test_audit2_approveCannotTouchAnotherOwnersGrant`, `test_audit2_lockdownCannotTouchAnotherOwnersGrant` |
| Potential overflow in `transferFrom` (MEDIUM, was HIGH) | 3 | False positive, as above. | `test_audit3_overCapRevertsInsufficientAllowanceNotOverflow` |
| Unchecked return values in `_safeTransferFrom` (MEDIUM) | 4 | False positive, as above. | both `test_audit4_*` |
| Potential front-running in `attest` (LOW, was MEDIUM) | 5 | False positive, as above. | `test_audit5_frontRunnerCannotUseAnotherAttestersSignature` |
| Unbounded loop in `lockdown` (INFO, was LOW) | 6 | Accepted, by design. | none needed |

Result: no confirmed vulnerability in either stage. All regression tests pass (`forge test`). Under `portcheck`'s mainnet
profile the audit tests report `FAIL_CLOSED` or `PASS_BOTH` and never `SILENT_BYPASS`.

## Post-quantum design (not scored by the tool)
- Every PQ gate goes through `FailClosedPQ`: `!ok`, a short reply or a malformed reply is a revert (`PrecompileInactive` / `MalformedReturn`), and a 32-byte `false` from `pqcVerify` is `PQSignatureInvalid`. An inactive precompile can never be read as a pass.
- Keys are read on-chain from `pqcKeyStatus` and accepted only if registered, ML-DSA-87 (`algorithmId == 1`) and `possessionProven`.
- QGuard `execute` and Attestations messages carry a type hash, `block.chainid`, the verifying contract and a nonce (QGuard also a deadline); GuardedVault binds `block.chainid`, the contract and a nonce; QGuard's ERC-1271 message binds a type hash, `block.chainid`, the wallet and the hash.
- The portcheck CLI re-runs the tests with the precompile mocks removed; no test of the audited contracts is a `SILENT_BYPASS` (two CapabilityProbe detection tests are `DIVERGED`, since they assert the precompiles are present).
