# Buggy — the QoreChain EVM Safety Kit

**A post-quantum security gate that works on testnet can silently pass for everyone on mainnet.**

On QoreChain, a call to a precompile that is not active on the current chain does not revert: it *succeeds* and returns
empty data. The post-quantum precompiles (`pqcVerify` at `0x…0a01`, `pqcKeyStatus` at `0x…0a02`) are active on the
`qorechain-diana` testnet and are not active on mainnet. A contract that trusts the call's `ok` flag and only inspects
the verdict when a reply exists passes its tests on testnet and then lets any signature through once ported.

Buggy turns that trap into a kit you can drop into a project:

| Module | What it is | What it stops |
|---|---|---|
| **FailClosedPQ** | Solidity library around the PQ precompiles | An empty or short reply is a hard revert (`PrecompileInactive`), never a pass |
| **CapabilityProbe** | On-chain probe of which precompiles really answer | Contracts and deploy scripts running in a degraded environment |
| **QGuard** | Smart wallet that acts only on an ML-DSA-87 signature over each call | A leaked classical key moving funds: the PQ signature is load-bearing |
| **Portcullis** | Allowance manager with a hard cap and expiry on every grant | Standing ERC-20 approvals that outlive the owner's authorisation window |
| **portcheck** CLI | Re-runs a Foundry project's own tests under a "mainnet profile" | Shipping a gate that silently passes; also probes chains and scans sources |
| **Attestations** | Registry of ML-DSA-signed portcheck results | Unverifiable "we checked it" claims |

Website: **https://buggy.charlesms.dev**: a live read-only probe of both networks, a **try-it-yourself demo** (make an ML-DSA-87 signature in your browser, watch testnet `pqcVerify` check it while mainnet answers with nothing, then call `withdraw` on the four deployed vaults with any bytes as an `eth_call`; no wallet or funds needed), the on-chain demo ledger and the attestation feed.

## Live on testnet (`qorechain-diana`, EVM chain id 9800)

Demo accounts: `qor15u4una93njpks820jg9dd42ef8sz0mrahz7myf` (`0xa72bc9f4B19c83681d4F920Ad6d55949E027Ec7D`) and
`qor1v4eyqqqyt0gu4th7dcpmk48deq53503qfgr8sa` (`0x65724000045Bd1CAAEFe6e03bb54edc8291A3E20`).
Both registered ML-DSA-87 keys with proof of possession and used authorisation windows for every EVM transaction.

| Contract | Address |
|---|---|
| CapabilityProbe | `0x78aed1fa90532eaed66ea036cc50544ab1fefc69` |
| Attestations | `0xc3e812ffe44b0e991c6c8e0a332b7e75335d00ed` |
| QGuard | `0x86796b95189ef45bd8d6868284a5e6579b8deb0f` |
| Portcullis | `0xda25085ce24a09ddbfe7bb4e09a280bb75f2eae2` |
| NaiveVault (deliberately vulnerable) | `0x5ddb940f46b6a7ab02a564682c0dd1a7b93a72e3` |
| GuardedVault | `0x80119bad22b3f7ae90f54b2de0c2680397424e3e` |
| DemoToken | `0x7482890a5c2d1e7deffe2d8e82084b18ee873b0d` |
| NaiveVaultLive (on the active verifier) | `0x793d41b7e49aa6f5cea834772eba1a16cd14eca5` |
| GuardedVaultLive (on the active verifier) | `0xdc871dce3f132684d4ff63867c4755063c2e7705` |

### Exploit → fix, on chain

The vaults are wired to `0x…0b01`, a precompile that is inactive on diana, to reproduce mainnet behaviour safely on testnet.

| Step | Transaction | Result |
|---|---|---|
| NaiveVault drained with a garbage signature | [`0x0d93cf36…c2b893`](https://explore.qore.network/tx/0x0d93cf36bc5d769d71cb43ee93d8679b90e3c6afa68d12109b425f4045c2b893?network=testnet) | success (the bug) |
| GuardedVault refuses the same call | [`0xa23304db…ee832a`](https://explore.qore.network/tx/0xa23304dbaa2aabfac3e801b16f37fe92d3e48e507f207042f4a09900daee832a?network=testnet) | reverted `PrecompileInactive(0x0b01)` |
| QGuard refuses a forged ML-DSA signature from a valid classical sender | [`0x880d6446…97b325`](https://explore.qore.network/tx/0x880d6446fdd7d0bdd168045c77f2317e5984fa9fcc5cdd89107f33c35d97b325?network=testnet) | reverted |
| QGuard executes an ML-DSA-87 signed transfer | [`0x9434029c…a1fe49`](https://explore.qore.network/tx/0x9434029cc6e4adb846d08b4c2ccaddfc54d1946ab5514364848bfd54f5a1fe49?network=testnet) | success |
| QGuard refuses a replayed signature | [`0x0cf8c402…715164`](https://explore.qore.network/tx/0x0cf8c4025ecf58a5f50167f92467fa23107ce872337fb1224fecf255ab715164?network=testnet) | reverted |
| Spender pulls tokens after the owner's window closed (plain `approve`) | [`0x503438f0…5a9e78`](https://explore.qore.network/tx/0x503438f04b2dde299cee2d421166ba6f27d30001b6e1c41299e2fcbfc35a9e78?network=testnet) | success (the bug) |
| Portcullis refuses a pull above the cap | [`0x6eaf1de2…5dbf5d`](https://explore.qore.network/tx/0x6eaf1de26cf7d2e8ba495fbec5652367b288e4c1e1ec9347f313dbab415dbf5d?network=testnet) | reverted `InsufficientAllowance` |
| Spender pulls within cap and time | [`0x5a76092e…c89cb8`](https://explore.qore.network/tx/0x5a76092ecacb58a5136c74d67e35b83d512602f28ff6e4fa85ffbeb507c89cb8?network=testnet) | success |
| Portcullis refuses a pull after expiry | [`0x30a92bde…9e4c82`](https://explore.qore.network/tx/0x30a92bdee9c9f0944d42f966c6f334c08435c0cb08515c02af5f404c699e4c82?network=testnet) | reverted `AllowanceExpired` |
| ML-DSA-signed attestation for GuardedVault | [`0x9a08e963…f83cd0`](https://explore.qore.network/tx/0x9a08e963d32ff5eb086fdf1721a5e7a318e5034ca02dff30debc737c30f83cd0?network=testnet) | success |

### Against the live verifier

`NaiveVaultLive` (`0x793d41b7e49aa6f5cea834772eba1a16cd14eca5`) and `GuardedVaultLive` (`0xdc871dce3f132684d4ff63867c4755063c2e7705`)
are the same two contracts wired to the active `pqcVerify` at `0x…0a01`. On testnet both refuse a forged signature, which is
exactly why the naive vault passes its testnet checks.

| Step | Transaction | Result |
|---|---|---|
| NaiveVaultLive refuses a forged signature (looks safe on testnet: the trap) | [`0xa88b0879…5fbe53`](https://explore.qore.network/tx/0xa88b0879b46be055adc8618836bf899cb540588f4e3db7350d4b84785c5fbe53?network=testnet) | reverted `BadSignature` |
| GuardedVaultLive refuses a forged signature | [`0x59076a99…317689`](https://explore.qore.network/tx/0x59076a99ae896aef485644479e0ed47565e458113d6e352577628af8dd317689?network=testnet) | reverted `PQSignatureInvalid` |
| GuardedVaultLive pays out on a valid ML-DSA-87 signature | [`0x5640d328…b10132`](https://explore.qore.network/tx/0x5640d328f2cee8b4d9ef7c206570a5277812d01f265756f64d4891fdecb10132?network=testnet) | success |
| GuardedVaultLive refuses the replayed signature | [`0x6fffcb41…fcbc5c`](https://explore.qore.network/tx/0x6fffcb41266db8bca0598442dedb495727a0444d18935ed513d3492fd2fcbc5c?network=testnet) | reverted `PQSignatureInvalid` |
| Portcullis grant with a fixed expiration (`approve`) | [`0x80200100…43a386`](https://explore.qore.network/tx/0x8020010024ca63b993a33870a56a1baa6c3afe0dc5c4bb1cea0897e07043a386?network=testnet) | success |
| Spender pulls within the grant | [`0x0c1231f2…060845`](https://explore.qore.network/tx/0x0c1231f2e2a4f59758ce2974fcb934b0dd12fcec44642041456acca680060845?network=testnet) | success |
| Owner calls `lockdown` | [`0x10cc59cd…dc99bd`](https://explore.qore.network/tx/0x10cc59cdd9238082c3d89fe16b7fd5c5a6a6e80547950b81a20f5158c5dc99bd?network=testnet) | success |
| Spender pull after lockdown | [`0x55e341d2…ec7621`](https://explore.qore.network/tx/0x55e341d2d97370e662fafa5416b38476cb4ce5a777f4fd68cd3b73351eec7621?network=testnet) | reverted `AllowanceExpired(0)` |

QGuard's ERC-1271 `isValidSignature` returns `0x1626ba7e` for a real ML-DSA-87 signature and `0xffffffff` for a forged one
(read-only `eth_call`; the hash and signatures are in the deployments file, and the website replays the call live).

The explorer may label EVM-reverted transactions as successful; check the receipt `status` over JSON-RPC (`cast receipt <hash> status --rpc-url https://evm-testnet.qore.host`) to confirm a revert.

All 37 demo transactions, including deployments and funding, are in [`demo/deployments.testnet.json`](demo/deployments.testnet.json).
The attested `reportHash` `0xdfbafbef3d70656e695ede32f68c7d287b9230d102045b88eb6bd6ad45733d19` is the keccak256 of
[`demo/report.guarded.json`](demo/report.guarded.json); regenerate it with `portcheck report` (below).

## How it works

### FailClosedPQ
```solidity
(bool ok, bytes memory ret) = precompile.staticcall(encodeVerify(pubkey, signature, message));
if (!ok || ret.length < 32) revert PrecompileInactive(precompile);
```
`pqcVerify` returns a 32-byte `false` for a bad signature, so the verdict must be decoded and required as well.
`requireProvenKey(account)` reads `pqcKeyStatus` and accepts only a registered ML-DSA-87 key with `possessionProven`.

### QGuard
The owner signs, with ML-DSA-87, the raw bytes of
`abi.encode(keccak256("BUGGY_QGUARD_EXEC_V1"), chainid, qguard, to, value, keccak256(data), nonce, deadline)`.
`pqcVerify` has no domain separation, replay protection or possession check of its own; QGuard adds all three. The
owner's public key is read on-chain from `pqcKeyStatus`, so the 2,592-byte key is never passed in calldata. Any account
with an open authorisation window can relay; without the owner's ML-DSA signature nothing moves. ERC-1271 is supported.

### Portcullis
A slim Permit2-style manager: each `(owner, token, spender)` grant is a packed `(uint160 amount, uint48 expiration,
uint48 nonce)`. A contract cannot read the owner's authorisation window, so `approveForWindow` mirrors it as a TTL
(at most one day). `lockdown` zeroes grants at once.

### portcheck
```sh
(cd cli && npm ci && npm run build && npm link)          # puts portcheck on PATH
portcheck probe --network both                         # which precompiles answer on testnet vs mainnet
portcheck test contracts --match-contract NaiveVaultPortcheckTest   # SILENT_BYPASS, exit 1
portcheck report contracts --match-contract GuardedVaultPortcheckTest --out report.json
portcheck scan contracts                               # static heuristics
```
`test` runs the project's Foundry tests twice in a temporary copy: once as written (with its precompile mocks), once
with mocks on the six QoreChain precompile addresses disabled. A negative test that stops reverting is a
`SILENT_BYPASS`. See [`cli/README.md`](cli/README.md).

## Run it yourself

Requires Node 22+ and Foundry.

```sh
cd contracts && forge build && forge test          # 71 tests
cd ../cli && npm ci && npm run build && npm test
cd ../demo && npm ci
cp .env.example .env    # two throwaway testnet mnemonics; fund both from the testnet faucet
rm deployments.testnet.json   # otherwise the scripts reuse the contracts above
npm run all             # setup, deploy, exploit-portcheck, qguard, portcullis, live, attest
cd ../web && npm ci && npm run sync:deployments && npm run dev   # the website, locally
```
The demo registers ML-DSA-87 keys with proof of possession, opens and closes authorisation windows around each step,
and sends transactions on testnet only.

## Repository layout
```
contracts/  Foundry project: kit contracts, demo vaults, tests
cli/        portcheck CLI (TypeScript)
demo/       testnet scripts and the recorded run
web/        project website (Vite + React)
```

## Security audit
The kit went through the two-stage QCAI audit (QoreChain AI Smart Contract Auditor). Reports are in [`docs/audit/`](docs/audit/).
[`docs/AUDIT.md`](docs/AUDIT.md) maps every finding to its resolution: a regression test in
[`contracts/test/AuditRegression.t.sol`](contracts/test/AuditRegression.t.sol), or a stated design reason. No finding was confirmed, so the deployed contracts are unchanged.

## Built with AI

Built by one developer working with Claude Code agents: an orchestrator, builder sessions and independent checker sessions that replayed claims against the chain and had mistakes fixed. [AI_USAGE.md](AI_USAGE.md) sets out the workflow, what the AI generated, the human contribution and the mistakes the checkers caught.

## Limits
- QGuard and Portcullis are opt-in: they protect accounts that adopt them, not the whole EVM lane.
- QGuard's owner must hold the ML-DSA secret to authorise each call; the signature does not bind gas.
- The Foundry tests use a stand-in verifier for the precompiles (Foundry's EVM has none); real ML-DSA-87 verification is exercised on testnet by the transactions above.
- portcheck finds bypasses only where negative tests exist; `scan` results are candidates, not findings.

Further findings from this review are being disclosed privately to the QoreChain team.

## Credits
Built with these open-source projects:
- [Foundry](https://github.com/foundry-rs/foundry) and [forge-std](https://github.com/foundry-rs/forge-std) (MIT / Apache-2.0), vendored in `contracts/lib/forge-std`
- [`@qorechain/sdk`](https://www.npmjs.com/package/@qorechain/sdk) and [`@qorechain/pqc`](https://www.npmjs.com/package/@qorechain/pqc) (Apache-2.0): hybrid signing, ML-DSA-87 keys, authorisation windows
- [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) (MIT), the ML-DSA backend of `@qorechain/pqc`
- [viem](https://viem.sh) (MIT): EVM calls in the CLI, demo and website
- [React](https://react.dev) and [Vite](https://vite.dev) (MIT): the website; [tsx](https://github.com/privatenumber/tsx) and TypeScript for the scripts
- [Tailwind CSS](https://tailwindcss.com) (MIT) and the [Montserrat](https://github.com/JulietaUla/Montserrat) typeface (SIL OFL 1.1, self-hosted via Fontsource): the website
- The website's design system (tokens, window frames, section nav, gradient reveal) is ported from [glade](https://github.com/charlesms1246/glade), by the same author

## License
MIT
