import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  EthNativeSigner,
  buildRegisterPqcKeyMsg,
  closeEvmWindowMsg,
  deriveUnifiedAccount,
  fetchEvmWindow,
  fetchPqcStatus,
  openEvmWindowMsg,
  pqcSign,
  signProofOfPossession,
  type UnifiedAccount,
} from "@qorechain/sdk";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  defineChain,
  encodeDeployData,
  encodeFunctionData,
  formatEther,
  http,
  toHex,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const CHAIN_ID = "qorechain-diana";
export const EVM_CHAIN_ID = 9800;
export const REST = "https://api-testnet.qore.host";
export const EVM_RPC = "https://evm-testnet.qore.host";
export const EXPLORER = "https://explore.qore.network";

/** Not an active precompile on any network: calls to it succeed and return nothing. */
export const INACTIVE_PRECOMPILE: Address = "0x0000000000000000000000000000000000000b01";
export const PQC_VERIFY: Address = "0x0000000000000000000000000000000000000a01";

const chain = defineChain({
  id: EVM_CHAIN_ID,
  name: "QoreChain testnet",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [EVM_RPC] } },
});

export const evm = createPublicClient({ chain, transport: http(EVM_RPC, { retryCount: 8, retryDelay: 800 }) });

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rest(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(REST + path, init);
    if ((res.status === 429 || res.status >= 500) && attempt < 8) {
      await sleep(800 * (attempt + 1));
      continue;
    }
    return { status: res.status, body: await res.json() };
  }
}

// ---- accounts ----

export interface Actors {
  main: UnifiedAccount;
  spender: UnifiedAccount;
}

export async function actors(): Promise<Actors> {
  const envFile = fileURLToPath(new URL("../.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const load = (name: string) => {
    const mnemonic = process.env[name];
    if (!mnemonic) throw new Error(`${name} is not set (see .env.example)`);
    return deriveUnifiedAccount(mnemonic);
  };
  return { main: await load("MNEMONIC"), spender: await load("MNEMONIC_SPENDER") };
}

export const address = (a: UnifiedAccount) => a.evm as Address;

export const mldsaSign = (a: UnifiedAccount, message: Hex): Hex =>
  toHex(pqcSign(a.pqc.secretKey, Buffer.from(message.slice(2), "hex")));

// ---- native lane ----

const transport = {
  async broadcastTx(tx: Uint8Array) {
    const sent = await rest("/cosmos/tx/v1beta1/txs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tx_bytes: Buffer.from(tx).toString("base64"), mode: "BROADCAST_MODE_SYNC" }),
    });
    let r = sent.body.tx_response;
    if (!r) throw new Error(`broadcast failed: ${JSON.stringify(sent.body)}`);
    for (let i = 0; r.code === 0; i++) {
      await sleep(1500);
      const found = await rest(`/cosmos/tx/v1beta1/txs/${r.txhash}`);
      if (found.status === 200) {
        r = found.body.tx_response;
        break;
      }
      if (i > 40) throw new Error(`native tx ${r.txhash} not included`);
    }
    return { code: r.code as number, transactionHash: r.txhash as string, rawLog: r.raw_log as string };
  },
};

async function sendNative(a: UnifiedAccount, message: any, gas: number, signMode: "hybrid" | "classical" = "hybrid") {
  const { body } = await rest(`/cosmos/auth/v1beta1/accounts/${a.cosmos}`);
  const signer = new EthNativeSigner(a, { rest: REST, signBytesVersion: "auto", signMode });
  const result = await signer.signAndBroadcast(transport, {
    chainId: CHAIN_ID,
    accountNumber: BigInt(body.account.account_number),
    sequence: BigInt(body.account.sequence),
    messages: [message],
    fee: { gas: String(gas), amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.15)) }] },
  });
  if (result.code !== 0) throw new Error(`native tx ${result.transactionHash} code ${result.code}: ${result.rawLog}`);
  return result.transactionHash;
}

/** Registers the account's ML-DSA-87 key with proof of possession, once. */
export async function ensureKey(a: UnifiedAccount) {
  let status = await fetchPqcStatus({ rest: REST, address: a.cosmos });
  if (!status.registered) {
    const proofOfPossession = signProofOfPossession({ chainId: CHAIN_ID, account: a.cosmos, keypair: a.pqc });
    const msg = buildRegisterPqcKeyMsg(a.cosmos, { pqcKeypair: a.pqc, ecdsaPubkey: Buffer.from(a.publicKey.slice(2), "hex"), proofOfPossession });
    console.log(`  registered ML-DSA-87 key: ${await sendNative(a, msg, 600_000, "classical")}`);
    status = await fetchPqcStatus({ rest: REST, address: a.cosmos });
  }
  if (!status.possessionProven) throw new Error(`${a.cosmos}: PQC key lacks proof of possession`);
}

export interface WindowScope {
  allowedTargets?: Address[];
  validators?: Address[];
}

/** Opens an EVM authorisation window around `fn` and always closes it afterwards. */
export async function withWindow<T>(a: UnifiedAccount, scope: WindowScope, fn: () => Promise<T>): Promise<T> {
  const msg = openEvmWindowMsg({ sender: a.cosmos, blocks: 900, maxTxs: 12, maxValue: "20000000", ...scope });
  console.log(`  window opened (${scope.allowedTargets ? "scoped" : "unscoped"}): ${await sendNative(a, msg, 400_000)}`);
  try {
    return await fn();
  } finally {
    console.log(`  window closed: ${await sendNative(a, closeEvmWindowMsg(a.cosmos), 400_000)}`);
  }
}

export const windowState = (a: UnifiedAccount) => fetchEvmWindow({ rest: REST, address: a.cosmos });

// ---- EVM lane ----

export function artifact(name: string): { abi: Abi; bytecode: Hex } {
  const file = new URL(`../../contracts/out/${name}.sol/${name}.json`, import.meta.url);
  const json = JSON.parse(readFileSync(file, "utf8"));
  return { abi: json.abi, bytecode: json.bytecode.object };
}

async function sendRaw(a: UnifiedAccount, tx: { to?: Address; data?: Hex; value?: bigint; gas?: bigint }) {
  const account = privateKeyToAccount(a.privateKey as Hex);
  const gas = tx.gas ?? ((await evm.estimateGas({ account, to: tx.to, data: tx.data, value: tx.value })) * 13n) / 10n;
  // Read after any window transaction: opening one advances the same counter.
  const nonce = await evm.getTransactionCount({ address: account.address, blockTag: "pending" });
  const serialized = await account.signTransaction({
    type: "legacy",
    chainId: EVM_CHAIN_ID,
    nonce,
    gas,
    gasPrice: await evm.getGasPrice(),
    to: tx.to,
    data: tx.data,
    value: tx.value ?? 0n,
  });
  const hash = await evm.sendRawTransaction({ serializedTransaction: serialized });
  return evm.waitForTransactionReceipt({ hash, timeout: 90_000, retryCount: 20 });
}

export interface Call {
  contract: string;
  to: Address;
  fn: string;
  args: unknown[];
}

const callData = (c: Call) => encodeFunctionData({ abi: artifact(c.contract).abi, functionName: c.fn, args: c.args });

export function read<T>(contract: string, to: Address, fn: string, args: unknown[] = []): Promise<T> {
  return evm.readContract({ address: to, abi: artifact(contract).abi, functionName: fn, args }) as Promise<T>;
}

/** Sends a call that must succeed. */
export async function send(a: UnifiedAccount, step: string, label: string, c: Call) {
  const receipt = await sendRaw(a, { to: c.to, data: callData(c) });
  record(step, label, receipt.transactionHash, receipt.status);
  if (receipt.status !== "success") throw new Error(`${label}: reverted unexpectedly (${receipt.transactionHash})`);
  return receipt;
}

/** Simulates a call that must revert with `error`, then mines it so the refusal is on chain. */
export async function sendExpectingRevert(a: UnifiedAccount, step: string, label: string, c: Call, error: string) {
  const reason = await expectRevert(a, c, error);
  const receipt = await sendRaw(a, { to: c.to, data: callData(c), gas: 700_000n });
  record(step, label, receipt.transactionHash, receipt.status);
  if (receipt.status !== "reverted") throw new Error(`${label}: succeeded but must revert`);
  return reason;
}

export async function expectRevert(a: UnifiedAccount, c: Call, error: string): Promise<string> {
  try {
    await evm.simulateContract({
      account: address(a),
      address: c.to,
      abi: artifact(c.contract).abi,
      functionName: c.fn,
      args: c.args,
    });
  } catch (e) {
    const cause = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    const data = cause instanceof ContractFunctionRevertedError ? cause.data : undefined;
    if (data?.errorName !== error) throw new Error(`expected ${error}, got: ${e instanceof Error ? e.message : e}`);
    const reason = `${error}(${(data.args ?? []).join(", ")})`;
    console.log(`  eth_call ${c.contract}.${c.fn} reverts with ${reason}`);
    return reason;
  }
  throw new Error(`${c.contract}.${c.fn} did not revert (expected ${error})`);
}

export async function transfer(a: UnifiedAccount, step: string, label: string, to: Address, value: bigint) {
  const receipt = await sendRaw(a, { to, value });
  record(step, label, receipt.transactionHash, receipt.status);
  if (receipt.status !== "success") throw new Error(`${label}: reverted (${receipt.transactionHash})`);
}

export async function deploy(
  a: UnifiedAccount,
  name: string,
  args: unknown[] = [],
  { key = name, step = "deploy" } = {},
): Promise<Address> {
  const existing = state.contracts[key];
  if (existing && (await evm.getCode({ address: existing }))) {
    console.log(`  ${key} already deployed at ${existing}`);
    return existing;
  }
  const { abi, bytecode } = artifact(name);
  const receipt = await sendRaw(a, { data: encodeDeployData({ abi, bytecode, args }) });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`${name}: deployment failed (${receipt.transactionHash})`);
  }
  state.contracts[key] = receipt.contractAddress;
  state.deployBlock ||= Number(receipt.blockNumber);
  record(step, `Deploy ${key}`, receipt.transactionHash, receipt.status);
  return receipt.contractAddress;
}

export const qor = (wei: bigint) => `${formatEther(wei)} QOR`;

// ---- deployment record ----

const STATE_FILE = new URL("../deployments.testnet.json", import.meta.url);

interface State {
  chainId: number;
  explorer: string;
  deployer: string;
  deployBlock: number;
  contracts: Record<string, Address>;
  txs: {
    step: string;
    label: string;
    hash: string;
    outcome: "success" | "reverted";
    expected?: "success" | "reverted";
    reason?: string;
  }[];
  erc1271?: Record<string, string>;
}

export const state: State = existsSync(STATE_FILE)
  ? JSON.parse(readFileSync(STATE_FILE, "utf8"))
  : { chainId: EVM_CHAIN_ID, explorer: EXPLORER, deployer: "", deployBlock: 0, contracts: {}, txs: [] };

export const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");

function record(step: string, label: string, hash: string, outcome: "success" | "reverted") {
  state.txs = state.txs.filter((t) => t.label !== label);
  state.txs.push({ step, label, hash, outcome });
  save();
  console.log(`  [${outcome}] ${label}: ${hash}`);
}

export function deployed(name: string): Address {
  const a = state.contracts[name];
  if (!a) throw new Error(`${name} is not deployed; run the deploy step first`);
  return a;
}
