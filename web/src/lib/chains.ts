import { createPublicClient, defineChain, encodeFunctionData, http, parseAbi, type Hex } from 'viem'

export const diana = defineChain({
  id: 9800,
  name: 'QoreChain testnet (diana)',
  nativeCurrency: { name: 'QOR', symbol: 'QOR', decimals: 18 },
  rpcUrls: { default: { http: ['https://evm-testnet.qore.host'] } },
})

export const vladi = defineChain({
  id: 9801,
  name: 'QoreChain mainnet (vladi)',
  nativeCurrency: { name: 'QOR', symbol: 'QOR', decimals: 18 },
  rpcUrls: { default: { http: ['https://evm.qore.host'] } },
})

export const testnet = createPublicClient({ chain: diana, transport: http(undefined, { batch: true }) })
// Mainnet is only ever read: eth_call and eth_blockNumber, never a transaction.
export const mainnet = createPublicClient({ chain: vladi, transport: http(undefined, { batch: true }) })

export type Network = 'testnet' | 'mainnet'
export const clients = { testnet, mainnet }

export type Precompile = {
  address: Hex
  name: string
  call: string
  data: Hex
  // Smallest well-formed answer; anything shorter means the precompile is not really there.
  minBytes: number
}

const abi = parseAbi([
  'function pqcVerify(bytes pubkey, bytes signature, bytes message) returns (bool)',
  'function pqcKeyStatus(address account) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
  'function rlConsensusParams() returns (uint256, uint256, uint256, uint256)',
])

export const precompiles: Precompile[] = [
  {
    address: '0x0000000000000000000000000000000000000a01',
    name: 'PQC verify',
    call: 'pqcVerify(pk, sig, msg)',
    data: encodeFunctionData({ abi, functionName: 'pqcVerify', args: ['0x01', '0x02', '0x03'] }),
    minBytes: 32,
  },
  {
    address: '0x0000000000000000000000000000000000000a02',
    name: 'PQC key status',
    call: 'pqcKeyStatus(0x…dEaD)',
    data: encodeFunctionData({ abi, functionName: 'pqcKeyStatus', args: ['0x000000000000000000000000000000000000dEaD'] }),
    minBytes: 160,
  },
  {
    address: '0x0000000000000000000000000000000000000b01',
    name: 'AI risk',
    call: 'empty calldata',
    data: '0x',
    minBytes: 32,
  },
  {
    address: '0x0000000000000000000000000000000000000c01',
    name: 'PRISM consensus',
    call: 'rlConsensusParams()',
    data: encodeFunctionData({ abi, functionName: 'rlConsensusParams' }),
    minBytes: 128,
  },
]

export const short = (a: string, head = 6, tail = 4) => (a.length <= head + tail + 1 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`)
