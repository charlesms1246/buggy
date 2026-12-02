import { size, type Hex } from 'viem'
import { clients, precompiles, type Network } from './chains'

export type CallResult = {
  // 'success' is what a naive `(bool ok, ) = staticcall(...)` sees; it is true for a switched-off precompile too.
  status: 'success' | 'reverted' | 'error'
  bytes: number
  data: Hex
  live: boolean
}

export type ProbeResult = {
  network: Network
  block: bigint | null
  results: Record<Hex, CallResult>
}

export async function probe(network: Network): Promise<ProbeResult> {
  const client = clients[network]
  const [block, ...calls] = await Promise.all([
    client.getBlockNumber().catch(() => null),
    ...precompiles.map(async (p): Promise<[Hex, CallResult]> => {
      try {
        const { data = '0x' } = await client.call({ to: p.address, data: p.data })
        const bytes = size(data)
        return [p.address, { status: 'success', bytes, data, live: bytes >= p.minBytes }]
      } catch (e) {
        const reverted = e instanceof Error && /revert/i.test(e.message)
        return [p.address, { status: reverted ? 'reverted' : 'error', bytes: 0, data: '0x', live: false }]
      }
    }),
  ])
  return { network, block, results: Object.fromEntries(calls) as Record<Hex, CallResult> }
}
