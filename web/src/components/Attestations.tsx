import { useEffect, useState } from 'react'
import { parseAbi, parseAbiItem, type Address, type Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txUrl } from '../lib/deployments'
import { Block, Chip, FeatureHead, Window } from '../ui/ui'

const attested = parseAbiItem(
  'event Attested(uint256 indexed id, address indexed target, address indexed attester, bytes32 codehash, bytes32 reportHash, bool passed)',
)

type Row = { target: Address; attester: Address; codehash: Hex; reportHash: Hex; passed: boolean; block: bigint; tx: Hex }

// Rows arrive newest first, so the first one seen for a target and attester replaces all later ones.
const isCurrent = (rows: Row[], i: number) =>
  rows.findIndex((r) => r.target === rows[i].target && r.attester === rows[i].attester) === i

const registry = deployments.contracts.Attestations

// The RPC refuses log queries wider than 10,000 blocks, so walk forward from the deploy block in windows until every
// record the registry counts has been found.
const WINDOW = 10_000n
async function readAll(address: Address) {
  const [count, head] = await Promise.all([
    testnet.readContract({ address, abi: parseAbi(['function count() view returns (uint256)']), functionName: 'count' }),
    testnet.getBlockNumber(),
  ])
  const logs = []
  for (let from = BigInt(deployments.deployBlock ?? 0); from <= head && BigInt(logs.length) < count; from += WINDOW) {
    const to = from + WINDOW - 1n < head ? from + WINDOW - 1n : head
    logs.push(...(await testnet.getLogs({ address, event: attested, fromBlock: from, toBlock: to })))
  }
  return logs
}

export function Attestations() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!registry) return
    readAll(registry)
      .then((logs) =>
        setRows(
          logs.reverse().map((l) => ({
            target: l.args.target!,
            attester: l.args.attester!,
            codehash: l.args.codehash!,
            reportHash: l.args.reportHash!,
            passed: l.args.passed!,
            block: l.blockNumber,
            tx: l.transactionHash,
          })),
        ),
      )
      .catch(() => setFailed(true))
  }, [])

  const status = !registry
    ? 'The registry address appears here once it is deployed on testnet.'
    : failed
      ? 'The testnet RPC did not answer. Reload to try again.'
      : rows === null
        ? 'Reading Attested events from testnet…'
        : rows.length === 0
          ? 'No attestations yet.'
          : `${rows.length} attestation${rows.length === 1 ? '' : 's'}, newest first, read live from testnet.`

  return (
    <Block id="attestations" label="Attestations">
      <FeatureHead
        first="Attestations"
        second="who vouched, for which code"
        body="Each entry records a portcheck result for one contract, pass or fail, pinned to its code hash and signed by an attester whose ML-DSA-87 key is registered and proven on chain. The signature is checked through FailClosedPQ, so on a chain without the precompile the registry refuses to write rather than recording an unchecked pass."
      />
      <Window title={registry ? `Attestations ${short(registry, 8, 6)} · Attested events` : 'Attestations'} className="reveal mt-12">
        <p className="border-b border-border px-5 py-3 text-sm text-fg-soft" aria-live="polite">
          {status}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm sm:min-w-[44rem]">
            <caption className="sr-only">Attested events</caption>
            <thead>
              <tr className="border-b border-border">
                {['Target', 'Code hash', 'Report', 'Result', 'Attester', 'Block'].map((h) => (
                  <th key={h} scope="col" className={`label px-3 py-3 sm:px-5 ${['Code hash', 'Report', 'Attester'].includes(h) ? 'hidden sm:table-cell' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows && rows.length > 0 ? (
                rows.map((r, i) => {
                  const current = isCurrent(rows, i)
                  return (
                    <tr key={r.tx + r.reportHash} className={current ? undefined : 'text-fg-soft'}>
                      <td className="px-3 py-4 sm:px-5">
                        <a href={txUrl(r.tx)} target="_blank" rel="noreferrer" className="num underline decoration-fg/20 underline-offset-4 hover:decoration-accent">
                          {short(r.target)}
                        </a>
                      </td>
                      <td className="num hidden px-5 py-4 sm:table-cell">{short(r.codehash, 8, 4)}</td>
                      <td className="num hidden px-5 py-4 sm:table-cell" title={r.reportHash}>
                        {short(r.reportHash, 8, 4)}
                      </td>
                      <td className="px-3 py-4 sm:px-5">
                        <span className="flex flex-wrap items-center gap-2">
                          <Chip tone={r.passed ? (current ? 'good' : 'wait') : 'bad'}>{r.passed ? 'passed' : 'failed'}</Chip>
                          <span className="text-xs text-fg-soft">{current ? 'current' : 'superseded'}</span>
                        </span>
                      </td>
                      <td className="num hidden px-5 py-4 sm:table-cell">{short(r.attester)}</td>
                      <td className="num px-3 py-4 sm:px-5">{r.block.toString()}</td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-fg-soft">
                    {status}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Window>
    </Block>
  )
}
