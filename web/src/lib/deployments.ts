import data from '../data/deployments.testnet.json'

export type Tx = { step: string; label: string; hash: string | null; outcome: string; expected?: string; reason?: string }

export type Erc1271 = {
  contract: `0x${string}`
  hash: `0x${string}`
  signature: `0x${string}`
  forgedSignature: `0x${string}`
}

type Deployments = {
  explorer: string
  deployBlock: number
  contracts: Record<string, `0x${string}` | null>
  txs: Tx[]
  erc1271?: Erc1271
}

export const deployments = data as unknown as Deployments

export const txUrl = (hash: string) => `${deployments.explorer}/tx/${hash}?network=testnet`

export const txByLabel = (label: string) => deployments.txs.find((t) => t.label === label && t.hash)
