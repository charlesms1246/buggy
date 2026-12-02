<p align="center">
  <img src="docs/images/cover.png" alt="Buggy: your PQ gate is open on mainnet. Buggy shuts it." width="100%">
</p>

<p align="center">
  <a href="https://build.qorechain.io/p/buggy"><img src="https://build.qorechain.io/badge/buggy.svg" alt="Built on QoreChain"></a>
  <a href="https://buggy.charlesms.dev"><img src="https://img.shields.io/badge/live%20demo-buggy.charlesms.dev-c6f24e?labelColor=0a0a0a" alt="Live demo"></a>
  <img src="https://img.shields.io/badge/testnet-diana%20%C2%B7%209800-0a0a0a" alt="Testnet diana, chain id 9800">
  <img src="https://img.shields.io/badge/forge%20tests-71%20passing-c6f24e?labelColor=0a0a0a" alt="71 Foundry tests passing">
  <img src="https://img.shields.io/badge/license-MIT-0a0a0a" alt="MIT license">
</p>

<h1 align="center">Buggy</h1>
<p align="center"><b>The QoreChain EVM safety kit: post-quantum security gates that fail closed.</b></p>

---

**A post-quantum signature check that works on testnet can let everyone through on mainnet.**

On QoreChain, calling a precompile that is switched off does not revert: it **succeeds and returns no data**. The post-quantum precompiles (`pqcVerify` at `0x…0a01`, `pqcKeyStatus` at `0x…0a02`) are switched on for the `qorechain-diana` testnet and off on mainnet. A contract that trusts the call's success flag and reads the verdict only when a reply comes back passes its tests on testnet, then accepts any signature once it is ported.

Buggy is a kit that closes that gap, shown end to end with real transactions on testnet.

- **Website:** **https://buggy.charlesms.dev**. Its chain statuses are read live from both chains; the test counts and the portcheck terminal are recorded output. You can also make an ML-DSA-87 signature in your browser and test it against the deployed contracts, with no wallet needed.
- **Fest entry:** https://build.qorechain.io/p/buggy

<p align="center"><img src="docs/images/phone.png" alt="The website on a phone" width="260"></p>

## Contents

1. [The problem](#the-problem)
2. [The kit](#the-kit)
3. [Architecture](#architecture)
4. [Try it live](#try-it-live)
5. [How each module works](#how-each-module-works)
6. [Proof on testnet](#proof-on-testnet) (and [for jurors](#for-jurors-the-solidity-pqc-features))
7. [Run it yourself](#run-it-yourself)
8. [Security audit](#security-audit)
9. [Built with AI](#built-with-ai)
10. [Limits](#limits)
11. [Credits and license](#credits-and-license)

---

## The problem

The same contract and the same call get two answers on the two chains:

```mermaid
sequenceDiagram
    autonumber
    participant A as Attacker
    participant V as Vault (naive gate)
    participant P as pqcVerify 0x…0a01
    Note over V,P: Testnet: the precompile is on
    A->>V: withdraw(to, amount, forged signature)
    V->>P: staticcall(pubkey, sig, msg)
    P-->>V: success, 32 bytes = false
    V-->>A: revert BadSignature, so the gate looks safe
    Note over V,P: Mainnet: the precompile is off
    A->>V: withdraw(to, amount, any bytes)
    V->>P: staticcall(pubkey, sig, msg)
    P-->>V: success, 0 bytes
    V-->>A: pays out, because no reply was read as a pass
```

The website checks this live, from your browser, every time it loads:

<p align="center"><img src="docs/images/hero.png" alt="Live probe: on testnet three precompiles answer; on mainnet every call succeeds with 0 bytes" width="100%"></p>

A naive gate sees **success on 8 of 8 calls**. A shape check like FailClosedPQ's sees **3 live precompiles on testnet and 0 on mainnet**.

---

## The kit

| Module | What it is | What it stops |
|---|---|---|
| **FailClosedPQ** | Solidity library around the PQ precompiles | An empty or short reply is a hard revert (`PrecompileInactive`), never a pass |
| **CapabilityProbe** | On-chain probe of which precompiles really answer | Contracts and deploy scripts running where the precompiles are switched off |
| **QGuard** | Smart wallet that acts only on an ML-DSA-87 signature over each call | A leaked classical key moving funds: the post-quantum signature is required |
| **Portcullis** | Allowance manager with a hard cap and an expiry on every grant | Token approvals that outlive the owner's authorisation window |
| **portcheck** CLI | Reruns a Foundry project's own tests with the precompiles switched off | Shipping a gate that silently passes. It also probes both chains and scans sources |
| **Attestations** | On-chain registry of ML-DSA-signed portcheck reports | Unverifiable "we checked it" claims |

---

## Architecture

```mermaid
flowchart TB
    U["Owner with an ML-DSA-87 key<br/>signs each call"] --> Q
    RL["Any relayer with an open EVM window"] -->|"execute()"| Q
    O["Token owner"] -->|"approve: cap + expiry"| PO
    T["Your Foundry tests"] --> PC["portcheck CLI"]
    PC -->|"report.json"| AS["Attest script (demo/src/attest.ts)<br/>signs the report hash with ML-DSA-87"]
    AS -->|"attest()"| AT

    subgraph EVM["QoreChain EVM, diana testnet"]
        Q["QGuard wallet"]
        GV["Your contract / GuardedVault"]
        AT["Attestations registry"]
        CP["CapabilityProbe"]
        PO["Portcullis"]
        F{{"FailClosedPQ"}}
        Q --> F
        GV --> F
        AT --> F
    end
    CP -. "encodeVerify only" .-> F
    CP -->|"direct staticcalls"| P1

    F -->|"verify"| P1[("pqcVerify 0x…0a01")]
    F -->|"requireProvenKey"| P2[("pqcKeyStatus 0x…0a02")]
    W["Website in your browser"] -. "read-only eth_call" .-> EVM
    W -. "read-only eth_call" .-> M[("Mainnet 9801")]
```

Among the contracts, FailClosedPQ defines the `pqcVerify` calldata, and every gate except the deliberately vulnerable NaiveVault goes through its checks, so a switched-off precompile can never read as a pass. CapabilityProbe reuses its encoding but calls the precompiles directly, to report which ones answer. The CLI, demo and website encode calls off chain for their own reads.

---

## Try it live

The **Try it live** section of the website runs with no wallet and no funds:

1. **Sign and verify.** Your browser makes a fresh ML-DSA-87 key and signs your message. It then asks `pqcVerify` on both chains to check the signature. Testnet answers `true`; mainnet answers success with 0 bytes. Tamper with the message and testnet answers `false`.
2. **Try to withdraw.** Paste any bytes, or use your signature from step 1. The browser runs `withdraw` on the four deployed vaults as a read-only `eth_call`, and the chain reports what each would do.

<p align="center"><img src="docs/images/try-it.png" alt="Try it live: an ML-DSA-87 signature checked on both chains, and four vaults where only the naive one on the switched-off precompile lets junk through" width="100%"></p>

| Vault | Verifier it calls | Result with junk bytes |
|---|---|---|
| NaiveVault | `0x…0b01`, switched off (stands in for mainnet) | **gate open** |
| GuardedVault | `0x…0b01`, switched off | refused: `PrecompileInactive` |
| NaiveVaultLive | `0x…0a01`, live | refused: `BadSignature` |
| GuardedVaultLive | `0x…0a01`, live | refused: `PQSignatureInvalid` |

---

## How each module works

### FailClosedPQ

```solidity
(bool ok, bytes memory ret) = precompile.staticcall(encodeVerify(pubkey, signature, message));
if (!ok || ret.length < 32) revert PrecompileInactive(precompile);
```

`pqcVerify` returns a 32-byte `false` for a bad signature, so the verdict is decoded and required as well. `requireProvenKey(account)` reads `pqcKeyStatus` and accepts only a registered ML-DSA-87 key with `possessionProven`.

```mermaid
flowchart TD
    A["staticcall pqcVerify"] --> B{"call ok and reply ≥ 32 bytes?"}
    B -- no --> X1["revert PrecompileInactive"]
    B -- yes --> C{"first word"}
    C -- "1 (true)" --> OK["signature valid: continue"]
    C -- "0 (false)" --> X2["revert PQSignatureInvalid"]
    C -- "anything else" --> X3["revert MalformedReturn"]
```

<p align="center"><img src="docs/images/trap.png" alt="The trap on the website: the testnet result, what would happen on mainnet, and a valid signature still paying out" width="100%"></p>

### QGuard

The owner signs, with ML-DSA-87, the raw bytes of:

```solidity
abi.encode(keccak256("BUGGY_QGUARD_EXEC_V1"), chainid, qguard, to, value, keccak256(data), nonce, deadline)
```

`pqcVerify` has no domain separation, replay protection or possession check of its own; QGuard adds all three. The owner's public key is read on chain from `pqcKeyStatus`, so the 2,592-byte key is never passed in calldata. Any account with an open authorisation window can relay the call. Without the owner's ML-DSA signature, nothing moves. ERC-1271 is supported.

```mermaid
sequenceDiagram
    participant O as Owner (ML-DSA-87 key)
    participant R as Relayer
    participant Q as QGuard
    participant K as pqcKeyStatus
    participant P as pqcVerify
    O->>O: sign(chainid, qguard, to, value, data, nonce, deadline)
    O->>R: call + signature
    R->>Q: execute(to, value, data, sig, deadline)
    Q->>Q: deadline not passed
    Q->>K: owner's key, possessionProven?
    K-->>Q: registered ML-DSA-87 key, proven
    Q->>P: verify(key, sig, message)
    P-->>Q: true
    Q->>Q: nonce++, then call target
```

<p align="center"><img src="docs/images/qguard.png" alt="QGuard on the website: live ERC-1271 check returns 0x1626ba7e for the real signature and 0xffffffff for a forged one" width="100%"></p>

### Portcullis

A slim Permit2-style manager. Each `(owner, token, spender)` grant is a packed `(uint160 amount, uint48 expiration, uint48 nonce)`. A contract cannot read the owner's authorisation window, so `approveForWindow` mirrors it as an expiry of at most one day. `lockdown` zeroes grants at once.

```mermaid
stateDiagram-v2
    [*] --> Granted: approve(token, spender, cap, expiry)
    Granted --> Granted: pull within cap and before expiry
    Granted --> Granted: pull above cap reverts InsufficientAllowance (grant unchanged)
    Granted --> Expired: expiry passes
    Granted --> Expired: owner calls lockdown
    Expired --> Expired: any pull reverts AllowanceExpired
    Expired --> Granted: owner approves again
```

<p align="center"><img src="docs/images/portcullis.png" alt="Portcullis on the website: the two testnet grants, one expired and one locked down, with the allowance left read live" width="100%"></p>

### portcheck

```sh
(cd cli && npm ci && npm run build && npm link)                     # puts portcheck on PATH
portcheck probe --network both                                     # which precompiles answer on each chain
portcheck test contracts --match-contract NaiveVaultPortcheckTest  # SILENT_BYPASS, exit 1
portcheck report contracts --match-contract GuardedVaultPortcheckTest --out report.json
portcheck scan contracts                                           # static heuristics
```

```mermaid
flowchart LR
    A["Foundry project"] --> B["Copy to a temp dir"]
    B --> C["Run 1: tests as written, with precompile mocks"]
    B --> D["Run 2: mocks on the 6 QoreChain precompiles disabled"]
    C --> E{"Compare each test"}
    D --> E
    E --> V0["PASS_BOTH: same result without the precompile"]
    E --> V1["FAIL_CLOSED: refuses without the precompile, safe"]
    E --> V2["SILENT_BYPASS: exit 1"]
    E --> V3["DIVERGED / TESTNET_FAIL: exit 2, review"]
    E --> V4["SKIPPED"]
    D -. "no mock disabled" .-> X["exit 2: the run says nothing about mainnet"]
    E --> R["report.json"]
```

A negative test that stops reverting once the precompile is gone is a `SILENT_BYPASS`. See [`cli/README.md`](cli/README.md) for every verdict.

<p align="center"><img src="docs/images/portcheck.png" alt="portcheck verdicts for the demo vaults, as shown on the website: the naive vault's forged-signature test is a silent bypass" width="55%"></p>

---

## Proof on testnet

Network: `qorechain-diana`, EVM chain id 9800. Two demo accounts:

| Account | qor1 | EVM |
|---|---|---|
| Main | `qor15u4una93njpks820jg9dd42ef8sz0mrahz7myf` | `0xa72bc9f4B19c83681d4F920Ad6d55949E027Ec7D` |
| Spender | `qor1v4eyqqqyt0gu4th7dcpmk48deq53503qfgr8sa` | `0x65724000045Bd1CAAEFe6e03bb54edc8291A3E20` |

Both registered ML-DSA-87 keys with proof of possession, and sent every EVM transaction inside an authorisation window opened by a hybrid ML-DSA-87 transaction.

<details>
<summary><b>Deployed contracts</b> (9)</summary>

| Contract | Address |
|---|---|
| CapabilityProbe | `0x78aed1fa90532eaed66ea036cc50544ab1fefc69` |
| Attestations | `0xc3e812ffe44b0e991c6c8e0a332b7e75335d00ed` |
| QGuard | `0x86796b95189ef45bd8d6868284a5e6579b8deb0f` |
| Portcullis | `0xda25085ce24a09ddbfe7bb4e09a280bb75f2eae2` |
| NaiveVault (deliberately vulnerable, on switched-off `0x…0b01`) | `0x5ddb940f46b6a7ab02a564682c0dd1a7b93a72e3` |
| GuardedVault (on switched-off `0x…0b01`) | `0x80119bad22b3f7ae90f54b2de0c2680397424e3e` |
| DemoToken | `0x7482890a5c2d1e7deffe2d8e82084b18ee873b0d` |
| NaiveVaultLive (on the live verifier) | `0x793d41b7e49aa6f5cea834772eba1a16cd14eca5` |
| GuardedVaultLive (on the live verifier) | `0xdc871dce3f132684d4ff63867c4755063c2e7705` |

</details>

### For jurors: the Solidity PQC features

The fest checks *Solidity PQC signature check* and *Solidity PQC key status* by hand, not automatically. Here is where each one is used.

| Feature | In the code | On testnet |
|---|---|---|
| Signature check (`pqcVerify`, `0x…0a01`) | [`FailClosedPQ.sol` L9, L35–L61](contracts/src/FailClosedPQ.sol#L9-L61), called from [`QGuard.sol` L48](contracts/src/QGuard.sol#L48), [`Attestations.sol` L54](contracts/src/Attestations.sol#L54) and [`GuardedVault.sol` L26](contracts/src/demo/GuardedVault.sol#L26) | QGuard signed transfer [`0x9434029c…a1fe49`](https://explore.qore.network/tx/0x9434029cc6e4adb846d08b4c2ccaddfc54d1946ab5514364848bfd54f5a1fe49?network=testnet); GuardedVaultLive valid signature [`0x5640d328…b10132`](https://explore.qore.network/tx/0x5640d328f2cee8b4d9ef7c206570a5277812d01f265756f64d4891fdecb10132?network=testnet) and forged one [`0x59076a99…317689`](https://explore.qore.network/tx/0x59076a99ae896aef485644479e0ed47565e458113d6e352577628af8dd317689?network=testnet) |
| Key status (`pqcKeyStatus`, `0x…0a02`) | [`FailClosedPQ.sol` L10, L63–L81](contracts/src/FailClosedPQ.sol#L10-L81) (`requireProvenKey`), called from [`QGuard.sol` L49](contracts/src/QGuard.sol#L49) and [`Attestations.sol` L53](contracts/src/Attestations.sol#L53) | Every QGuard execution and the attestation [`0x9a08e963…f83cd0`](https://explore.qore.network/tx/0x9a08e963d32ff5eb086fdf1721a5e7a318e5034ca02dff30debc737c30f83cd0?network=testnet) read the signer's key and `possessionProven` first |

### Exploit, then fix

The first two vaults are wired to `0x…0b01`, a precompile that is switched off on diana, to reproduce mainnet safely on testnet.

| Step | Transaction | Result |
|---|---|---|
| NaiveVault drained with a garbage signature | [`0x0d93cf36…c2b893`](https://explore.qore.network/tx/0x0d93cf36bc5d769d71cb43ee93d8679b90e3c6afa68d12109b425f4045c2b893?network=testnet) | ⚠️ success (the bug) |
| GuardedVault refuses the same call | [`0xa23304db…ee832a`](https://explore.qore.network/tx/0xa23304dbaa2aabfac3e801b16f37fe92d3e48e507f207042f4a09900daee832a?network=testnet) | ✅ reverted `PrecompileInactive(0x0b01)` |
| QGuard refuses a forged ML-DSA signature from a valid classical sender | [`0x880d6446…97b325`](https://explore.qore.network/tx/0x880d6446fdd7d0bdd168045c77f2317e5984fa9fcc5cdd89107f33c35d97b325?network=testnet) | ✅ reverted |
| QGuard executes an ML-DSA-87 signed transfer | [`0x9434029c…a1fe49`](https://explore.qore.network/tx/0x9434029cc6e4adb846d08b4c2ccaddfc54d1946ab5514364848bfd54f5a1fe49?network=testnet) | ✅ success |
| QGuard refuses a replayed signature | [`0x0cf8c402…715164`](https://explore.qore.network/tx/0x0cf8c4025ecf58a5f50167f92467fa23107ce872337fb1224fecf255ab715164?network=testnet) | ✅ reverted |
| Spender pulls tokens after the owner's window closed (plain `approve`) | [`0x503438f0…5a9e78`](https://explore.qore.network/tx/0x503438f04b2dde299cee2d421166ba6f27d30001b6e1c41299e2fcbfc35a9e78?network=testnet) | ⚠️ success (the bug) |
| Portcullis refuses a pull above the cap | [`0x6eaf1de2…5dbf5d`](https://explore.qore.network/tx/0x6eaf1de26cf7d2e8ba495fbec5652367b288e4c1e1ec9347f313dbab415dbf5d?network=testnet) | ✅ reverted `InsufficientAllowance` |
| Spender pulls within cap and time | [`0x5a76092e…c89cb8`](https://explore.qore.network/tx/0x5a76092ecacb58a5136c74d67e35b83d512602f28ff6e4fa85ffbeb507c89cb8?network=testnet) | ✅ success |
| Portcullis refuses a pull after expiry | [`0x30a92bde…9e4c82`](https://explore.qore.network/tx/0x30a92bdee9c9f0944d42f966c6f334c08435c0cb08515c02af5f404c699e4c82?network=testnet) | ✅ reverted `AllowanceExpired` |
| ML-DSA-signed attestation for GuardedVault | [`0x9a08e963…f83cd0`](https://explore.qore.network/tx/0x9a08e963d32ff5eb086fdf1721a5e7a318e5034ca02dff30debc737c30f83cd0?network=testnet) | ✅ success |

### Against the live verifier

`NaiveVaultLive` and `GuardedVaultLive` are the same two contracts wired to the live `pqcVerify` at `0x…0a01`. On testnet both refuse a forged signature, which is exactly why the naive vault passes its testnet checks.

| Step | Transaction | Result |
|---|---|---|
| NaiveVaultLive refuses a forged signature (looks safe on testnet: the trap) | [`0xa88b0879…5fbe53`](https://explore.qore.network/tx/0xa88b0879b46be055adc8618836bf899cb540588f4e3db7350d4b84785c5fbe53?network=testnet) | reverted `BadSignature` |
| GuardedVaultLive refuses a forged signature | [`0x59076a99…317689`](https://explore.qore.network/tx/0x59076a99ae896aef485644479e0ed47565e458113d6e352577628af8dd317689?network=testnet) | ✅ reverted `PQSignatureInvalid` |
| GuardedVaultLive pays out on a valid ML-DSA-87 signature | [`0x5640d328…b10132`](https://explore.qore.network/tx/0x5640d328f2cee8b4d9ef7c206570a5277812d01f265756f64d4891fdecb10132?network=testnet) | ✅ success |
| GuardedVaultLive refuses the replayed signature | [`0x6fffcb41…fcbc5c`](https://explore.qore.network/tx/0x6fffcb41266db8bca0598442dedb495727a0444d18935ed513d3492fd2fcbc5c?network=testnet) | ✅ reverted `PQSignatureInvalid` |
| Portcullis grant with a fixed expiration (`approve`) | [`0x80200100…43a386`](https://explore.qore.network/tx/0x8020010024ca63b993a33870a56a1baa6c3afe0dc5c4bb1cea0897e07043a386?network=testnet) | ✅ success |
| Spender pulls within the grant | [`0x0c1231f2…060845`](https://explore.qore.network/tx/0x0c1231f2e2a4f59758ce2974fcb934b0dd12fcec44642041456acca680060845?network=testnet) | ✅ success |
| Owner calls `lockdown` | [`0x10cc59cd…dc99bd`](https://explore.qore.network/tx/0x10cc59cdd9238082c3d89fe16b7fd5c5a6a6e80547950b81a20f5158c5dc99bd?network=testnet) | ✅ success |
| Spender pull after lockdown | [`0x55e341d2…ec7621`](https://explore.qore.network/tx/0x55e341d2d97370e662fafa5416b38476cb4ce5a777f4fd68cd3b73351eec7621?network=testnet) | ✅ reverted `AllowanceExpired(0)` |

QGuard's ERC-1271 `isValidSignature` returns `0x1626ba7e` for a real ML-DSA-87 signature and `0xffffffff` for a forged one. This is a read-only `eth_call`; the hash and signatures are in the deployments file, and the website replays the call live.

> [!NOTE]
> The explorer may label EVM-reverted transactions as successful. Check the receipt status over JSON-RPC to confirm a revert:
> `cast receipt <hash> status --rpc-url https://evm-testnet.qore.host`

All 37 demo transactions, including deployments and funding, are in [`demo/deployments.testnet.json`](demo/deployments.testnet.json). The website's ledger reads each receipt live:

<p align="center"><img src="docs/images/ledger.png" alt="The on-chain ledger on the website: each recorded transaction with its live receipt status" width="100%"></p>

The attested `reportHash` `0xdfbafbef3d70656e695ede32f68c7d287b9230d102045b88eb6bd6ad45733d19` is the keccak256 of [`demo/report.guarded.json`](demo/report.guarded.json). Regenerate it with `portcheck report` (above).

---

## Run it yourself

Requires Node 22+ and Foundry.

```sh
cd contracts && forge build && forge test                         # 71 tests
cd ../cli && npm ci && npm run build && npm test                  # 14 tests
cd ../demo && npm ci
cp .env.example .env            # two throwaway testnet mnemonics; fund both from the testnet faucet
rm deployments.testnet.json     # otherwise the scripts reuse the contracts above
npm run all                     # setup, deploy, exploit-portcheck, qguard, portcullis, live, attest
cd ../web && npm ci && npm run sync:deployments && npm run dev    # the website, locally
```

The demo registers ML-DSA-87 keys with proof of possession, opens and closes authorisation windows around each step, and sends transactions on testnet only.

```text
contracts/   Foundry project: kit contracts, demo vaults, tests
cli/         portcheck CLI (TypeScript)
demo/        testnet scripts and the recorded run
web/         project website (Vite + React + Tailwind)
docs/        audit reports, audit answers, README images
```

---

## Security audit

The kit went through both stages of the QoreChain AI Smart Contract Auditor (QCAI): 45/100, then 65/100, with 13 findings in total. The reports are in [`docs/audit/`](docs/audit/).

[`docs/AUDIT.md`](docs/AUDIT.md) maps every finding to its resolution: either a regression test in [`contracts/test/AuditRegression.t.sol`](contracts/test/AuditRegression.t.sol) or a stated design reason. No finding was confirmed, so the deployed contracts are unchanged.

An internal security review of the contracts by an AI checker session (code review, proof-of-concept and fuzz tests) found no critical or high issues. Its one medium (QGuard gas griefing) and three lows are listed under [Limits](#limits). Patching the contracts would mean redeploying them and re-attesting, and the medium also changes QGuard's signed message, so for this release they are documented rather than patched.

---

## Built with AI

Built by one developer, Charles M S, working with Claude Code agents. An orchestrator split the work between builder sessions, and independent checker sessions replayed claims against the chain and had mistakes fixed. [`AI_USAGE.md`](AI_USAGE.md) sets out the workflow, what the AI generated, the human contribution and the mistakes the checkers caught.

---

## Limits

- QGuard and Portcullis are opt-in: they protect accounts that adopt them, not the whole EVM lane.
- QGuard's owner must hold the ML-DSA secret to authorise each call.
- The Foundry tests use a stand-in verifier for the precompiles, because Foundry's EVM has none. Real ML-DSA-87 verification is exercised on testnet by the transactions above.
- portcheck finds bypasses only where negative tests exist, and a bare `vm.expectRevert()` on an unfunded gate can still read `PASS_BOTH`: fund the contract under test and expect specific errors. Reports depend on the forge version (the attested one used forge 1.7.1). `scan` results are candidates, not findings.
- portcheck runs the project's own tests, so only point it at code you trust. It switches off forge's ffi and file access for those runs, but it does not follow symlinked test files, and a test could fake the marker it uses to confirm the mainnet profile ran.
- Portcullis keeps a grant inside the owner's window only if its expiry is no later than the window's end; closing the window early does not revoke it (use `lockdown`). The owner's one-time token approval to Portcullis itself is unlimited, as with Permit2.
- QGuard's signature does not bind gas, and anyone may submit it. With a target that tolerates failing sub-calls, a submitter can pick just enough gas for the call to succeed while the target skips its work; the nonce is then used up and the signature cannot be replayed. Don't sign calls to such targets. There is no explicit cancel: a signature whose call fails stays usable until its deadline, so keep deadlines short. To cancel a pending signature, sign and execute a no-op, which moves the nonce on.
- Only fund a QGuard whose owner has a proven ML-DSA-87 key on that chain; the constructor does not check it.
- Portcullis is for ERC-20 tokens only (never make it an NFT operator). When re-approving, a spender can still use the old cap just before the new one lands, and so receive up to both.
- An attestation pins a contract's code hash, which does not change when a proxy is upgraded.

Further findings from this review are being disclosed privately to the QoreChain team.

---

## Credits and license

Built with these open-source projects:

- [Foundry](https://github.com/foundry-rs/foundry) and [forge-std](https://github.com/foundry-rs/forge-std) (MIT / Apache-2.0), vendored in `contracts/lib/forge-std`.
- [`@qorechain/sdk`](https://www.npmjs.com/package/@qorechain/sdk) and [`@qorechain/pqc`](https://www.npmjs.com/package/@qorechain/pqc) (Apache-2.0): hybrid signing, ML-DSA-87 keys, authorisation windows.
- [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) (MIT): the ML-DSA backend of `@qorechain/pqc`, and the in-browser signer of the live demo.
- [viem](https://viem.sh) (MIT): EVM calls in the CLI, demo and website.
- [React](https://react.dev) and [Vite](https://vite.dev) (MIT): the website. [tsx](https://github.com/privatenumber/tsx) and TypeScript: the scripts.
- [Tailwind CSS](https://tailwindcss.com) (MIT) and the [Montserrat](https://github.com/JulietaUla/Montserrat) typeface (SIL OFL 1.1, self-hosted via Fontsource): the website.

Released under the [MIT license](LICENSE).
