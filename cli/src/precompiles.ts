export type PrecompileName = "crossVmBridge" | "pqcVerify" | "pqcKeyStatus" | "aiRisk" | "aiAnomaly" | "prism";

export const PRECOMPILES: Record<PrecompileName, `0x${string}`> = {
  crossVmBridge: "0x0000000000000000000000000000000000000901",
  pqcVerify: "0x0000000000000000000000000000000000000a01",
  pqcKeyStatus: "0x0000000000000000000000000000000000000a02",
  aiRisk: "0x0000000000000000000000000000000000000b01",
  aiAnomaly: "0x0000000000000000000000000000000000000b02",
  prism: "0x0000000000000000000000000000000000000c01",
};

export const NETWORKS = {
  testnet: { name: "testnet", chainId: 9800, rpc: "https://evm-testnet.qore.host" },
  mainnet: { name: "mainnet", chainId: 9801, rpc: "https://evm.qore.host" },
} as const;

export type NetworkName = keyof typeof NETWORKS;
