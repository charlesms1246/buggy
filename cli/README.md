# portcheck

Finds post-quantum security gates that work on QoreChain testnet and silently pass where the precompile is not active.
A call to an inactive precompile succeeds and returns nothing, so code that only checks the `ok` flag lets everything through.

## Install

Needs Node 22+ and, for `test` and `report`, Foundry.

```sh
cd cli
npm install
npm run build
npm link            # optional: puts `portcheck` on your PATH
```

`test` and `report` execute the project's code through `forge` (including `ffi` if its `foundry.toml` enables it).
Run them only on code you trust.

## Commands

```sh
portcheck probe [--network testnet|mainnet|both] [--json]
portcheck test <foundryDir> [--match-contract X] [--json]
portcheck scan <dir> [--aggregate] [--json]
portcheck report <foundryDir> [--match-contract X] [--out FILE] [--json]
```

### probe

Read-only `eth_call` to each custom precompile. Reports `ACTIVE`, `INACTIVE` (success with empty returndata),
`MALFORMED` or `UNKNOWN` (RPC problem, never guessed), and whether the `qor_` JSON-RPC namespace exists.

### test

Runs your Foundry tests twice in a temporary copy of the project:

1. testnet profile: unchanged;
2. mainnet profile: `vm.etch`, `vm.mockCall*` and `vm.mockFunction` become no-ops when the target is one of the six
   custom precompile addresses (checked at run time, so constants and variables are covered).

| Verdict | Meaning |
|---|---|
| `PASS_BOTH` | behaves the same without the precompile |
| `FAIL_CLOSED` | the code under test reverts without the precompile: safe |
| `SILENT_BYPASS` | an expected revert did not happen: critical |
| `DIVERGED` | failed some other way, such as an assertion or an unrecognised revert reason: review by hand |
| `TESTNET_FAIL` | already failing with mocks in place |
| `SKIPPED` | skipped by the test itself |

`FAIL_CLOSED` is only given when the failure is provably a revert caused by the missing precompile: an `EvmError`, an
error naming an inactive precompile or malformed return, or a mismatched `vm.expectRevert` whose actual error names an
inactive precompile or malformed return. A mismatch with any other actual error (say an empty vault's `send failed` after the gate let the call through)
is `DIVERGED`.

`PASS_BOTH` on a test that expects a valid signature to be accepted deserves a look: the naive demo vault's happy path
is `PASS_BOTH` precisely because it accepts with no verifier at all. Fund the contract under test and expect specific
errors, so a gate that opens cannot hide behind a later revert.

Exit code: `1` on any `SILENT_BYPASS`; `2` on `DIVERGED`, `TESTNET_FAIL`, a run error, or when no precompile mock was
disabled (the run then says nothing about mainnet and the report is not `passed`); otherwise `0`.

Only negative tests can reveal a bypass: write a `vm.expectRevert` test for every forged or missing authorisation.
`deployCodeTo` and fork tests are not profiled, and a warning is printed when they appear.

### scan

Static heuristics over `.sol` files (tests and dependencies excluded): unguarded precompile calls, key status read
without proof of possession, signed messages without chain, contract or nonce binding, and randomness from block data.
Results are candidates to review, not confirmed vulnerabilities. With `--aggregate`, or when the directory holds several
projects, only counts are printed, never names or paths.

### report

Runs `test` and writes a canonical JSON report (sorted keys, no timestamps). The printed `reportHash` is the keccak256 of
the file's exact bytes and can be attested on-chain. The report includes a hash of the project's Solidity sources.

## Development

```sh
npm test
```
