import { useEffect, useState } from 'react'
import { parseAbiItem, type Address, type Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txUrl } from '../lib/deployments'

const attested = parseAbiItem(
  'event Attested(uint256 indexed id, address indexed target, address indexed attester, bytes32 codehash, bytes32 reportHash, bool passed)',
)

type Row = { target: Address; attester: Address; codehash: Hex; reportHash: Hex; passed: boolean; block: bigint; tx: Hex }

// Rows arrive newest first, so the first one seen for a target and attester replaces all later ones.
const isCurrent = (rows: Row[], i: number) =>
  rows.findIndex((r) => r.target === rows[i].target && r.attester === rows[i].attester) === i

const registry = deployments.contracts.Attestations

export function Attestations() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!registry) return
    testnet
      .getLogs({ address: registry, event: attested, fromBlock: BigInt(deployments.deployBlock ?? 0), toBlock: 'latest' })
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
    <section className="attest" id="attestations" aria-labelledby="attest-h">
      <div className="attest__intro">
        <h2 id="attest-h">Attested contracts</h2>
        <p>
          Each entry records a portcheck result for one contract, pass or fail, signed by an attester whose ML-DSA-87 key
          is registered and proven on chain. Anyone with a proven key can attest, so read who signed. The signature is checked through FailClosedPQ, so on a chain without the precompile the
          registry refuses to write rather than recording an unchecked pass.
        </p>
        <p className="attest__status" aria-live="polite">
          {status}
        </p>
        {registry && <p className="attest__addr">Registry {short(registry, 8, 6)}</p>}
        <figure className="attest__seal">
          <img src="/img/seal.jpg" width={1093} height={1100} alt="A small almond-shaped medieval bronze seal matrix with a carved scene and inscription" loading="lazy" />
          <figcaption>A seal says who vouched, and for exactly which document.</figcaption>
        </figure>
      </div>
      <div className="attest__table reveal" data-ui>
        <table>
          <caption className="sr-only">Attested events</caption>
          <thead>
            <tr>
              <th scope="col">Target</th>
              <th scope="col">Code hash</th>
              <th scope="col">Report</th>
              <th scope="col">Result</th>
              <th scope="col">Attester</th>
              <th scope="col">Block</th>
            </tr>
          </thead>
          <tbody>
            {rows && rows.length > 0 ? (
              rows.map((r, i) => (
                <tr key={r.tx + r.reportHash} className={isCurrent(rows, i) ? undefined : 'attest__old'}>
                  <td>
                    <a href={txUrl(r.tx)} target="_blank" rel="noreferrer">
                      {short(r.target)}
                    </a>
                  </td>
                  <td>{short(r.codehash, 8, 4)}</td>
                  <td title={r.reportHash}>{short(r.reportHash, 8, 4)}</td>
                  <td>
                    <span className={r.passed ? 'on' : 'off'}>{r.passed ? 'passed' : 'failed'}</span>
                    <small>{isCurrent(rows, i) ? 'current' : 'superseded'}</small>
                  </td>
                  <td>{short(r.attester)}</td>
                  <td className="tnum">{r.block.toString()}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="attest__empty">
                  {status}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
