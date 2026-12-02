import { encodeFunctionData, parseAbi } from "viem";
import { NETWORKS, PRECOMPILES, type NetworkName, type PrecompileName } from "./precompiles.js";

const abi = parseAbi([
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) returns (bool)",
  "function pqcKeyStatus(address account) returns (bool, uint8, bytes, bool)",
  "function rlConsensusParams() returns (uint256, uint256, uint256, uint256)",
]);

// A selector no precompile implements: an active one rejects it, an inactive one returns nothing.
const UNKNOWN_SELECTOR = "0xdeadbeef";

const CALLS: Record<PrecompileName, { data: `0x${string}`; minBytes: number }> = {
  crossVmBridge: { data: UNKNOWN_SELECTOR, minBytes: 32 },
  pqcVerify: { data: encodeFunctionData({ abi, functionName: "pqcVerify", args: ["0x", "0x", "0x"] }), minBytes: 32 },
  pqcKeyStatus: {
    data: encodeFunctionData({ abi, functionName: "pqcKeyStatus", args: ["0x0000000000000000000000000000000000000001"] }),
    minBytes: 160,
  },
  aiRisk: { data: UNKNOWN_SELECTOR, minBytes: 32 },
  aiAnomaly: { data: UNKNOWN_SELECTOR, minBytes: 32 },
  prism: { data: encodeFunctionData({ abi, functionName: "rlConsensusParams" }), minBytes: 128 },
};

export type Status = "active" | "inactive" | "malformed" | "unknown";

export interface PrecompileResult {
  name: PrecompileName;
  address: string;
  status: Status;
  returnBytes: number | null;
  detail?: string;
}

export interface NetworkResult {
  network: NetworkName;
  rpc: string;
  chainId: number;
  precompiles: PrecompileResult[];
  qorNamespace: "present" | "absent" | "unknown";
}

export interface RpcReply {
  result?: unknown;
  error?: { code: number; message: string };
}

export type Rpc = (method: string, params: unknown[]) => Promise<RpcReply>;

export function httpRpc(url: string): Rpc {
  return async (method, params) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as RpcReply;
  };
}

export function classifyCall(name: PrecompileName, reply: RpcReply): Omit<PrecompileResult, "name" | "address"> {
  if (reply.error) {
    const { message } = reply.error;
    // Only an error raised by the precompile itself proves it is dispatched.
    const answered = message.toLowerCase().includes(PRECOMPILES[name]) || /execution reverted/i.test(message);
    return { status: answered ? "active" : "unknown", returnBytes: null, detail: message };
  }
  if (typeof reply.result !== "string" || !reply.result.startsWith("0x")) {
    return { status: "unknown", returnBytes: null, detail: "no result in RPC reply" };
  }
  const returnBytes = (reply.result.length - 2) / 2;
  if (returnBytes === 0) return { status: "inactive", returnBytes };
  return { status: returnBytes >= CALLS[name].minBytes ? "active" : "malformed", returnBytes };
}

export async function probeNetwork(network: NetworkName, rpc: Rpc = httpRpc(NETWORKS[network].rpc)): Promise<NetworkResult> {
  const { chainId, rpc: url } = NETWORKS[network];
  const idReply = await rpc("eth_chainId", []);
  if (Number(idReply.result) !== chainId) {
    throw new Error(`${url} reported chain id ${String(idReply.result)}, expected ${chainId}`);
  }
  const precompiles: PrecompileResult[] = [];
  for (const name of Object.keys(PRECOMPILES) as PrecompileName[]) {
    const address = PRECOMPILES[name];
    let outcome: Omit<PrecompileResult, "name" | "address">;
    try {
      outcome = classifyCall(name, await rpc("eth_call", [{ to: address, data: CALLS[name].data }, "latest"]));
    } catch (e) {
      outcome = { status: "unknown", returnBytes: null, detail: (e as Error).message };
    }
    precompiles.push({ name, address, ...outcome });
  }
  let qorNamespace: NetworkResult["qorNamespace"] = "unknown";
  try {
    const reply = await rpc("qor_getPQCKeyStatus", []);
    // -32601: method not found. -32602: method exists but rejects the empty argument list.
    if (reply.error?.code === -32601) qorNamespace = "absent";
    else if (reply.error?.code === -32602 || reply.result !== undefined) qorNamespace = "present";
  } catch {
    // transport failure leaves the answer unknown
  }
  return { network, rpc: url, chainId, precompiles, qorNamespace };
}

export function formatProbe(results: NetworkResult[]): string {
  const lines: string[] = [];
  for (const r of results) {
    lines.push(`${r.network} (chain ${r.chainId}) ${r.rpc}`);
    for (const p of r.precompiles) {
      const size = p.returnBytes === null ? "reverted/error" : `${p.returnBytes} bytes`;
      const note = p.status === "inactive" ? "  <- call succeeds and returns nothing" : "";
      lines.push(`  ${p.name.padEnd(14)} ${p.address}  ${p.status.toUpperCase().padEnd(9)} ${size}${note}`);
      if (p.status === "unknown" && p.detail) lines.push(`      ${p.detail}`);
    }
    lines.push(`  qor_ JSON-RPC namespace: ${r.qorNamespace}`, "");
  }
  return lines.join("\n");
}
