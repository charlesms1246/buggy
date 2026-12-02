import { useCallback, useEffect, useState } from 'react'
import { precompiles, short, type Network } from '../lib/chains'
import { probe, type CallResult, type ProbeResult } from '../lib/probe'

type State = Partial<Record<Network, ProbeResult>>

function Cell({ r }: { r?: CallResult }) {
  if (!r) return <td className="cell cell--wait">calling…</td>
  if (r.status === 'error')
    return (
      <td className="cell cell--wait">
        <span>no answer</span>
        <span className="bytes">RPC unreachable</span>
      </td>
    )
  return (
    <td className="cell">
      <span className={r.status === 'success' ? 'ok' : 'bad'}>{r.status}</span>
      <span className="bytes">{r.bytes} bytes</span>
      <span className={r.live ? 'verdict verdict--live' : 'verdict verdict--off'}>{r.live ? 'live' : 'switched off'}</span>
    </td>
  )
}

export function Probe() {
  const [state, setState] = useState<State>({})
  const [busy, setBusy] = useState(false)

  const run = useCallback(async () => {
    setBusy(true)
    setState({})
    await Promise.all(
      (['testnet', 'mainnet'] as const).map(async (n) => {
        const res = await probe(n)
        setState((s) => ({ ...s, [n]: res }))
      }),
    )
    setBusy(false)
  }, [])

  useEffect(() => {
    run()
  }, [run])

  const all = [state.testnet, state.mainnet].flatMap((p) => (p ? Object.values(p.results) : []))
  const done = all.length === precompiles.length * 2
  const answered = all.filter((r) => r.status !== 'error')
  const succeeded = answered.filter((r) => r.status === 'success').length
  const reached = (n: Network) => state[n] && Object.values(state[n]!.results).some((r) => r.status !== 'error')
  const liveOn = (n: Network) => (state[n] ? Object.values(state[n]!.results).filter((r) => r.live).length : 0)

  return (
    <div className="probe" data-ui aria-live="polite">
      <div className="probe__bar">
        <span>eth_call, read-only, from your browser</span>
        <button type="button" className="probe__again" onClick={run} disabled={busy}>
          {busy ? 'Calling…' : 'Call again'}
        </button>
      </div>
      <table>
        <caption className="sr-only">Precompile calls on QoreChain testnet and mainnet</caption>
        <thead>
          <tr>
            <th scope="col">Precompile</th>
            <th scope="col">
              Testnet 9800
              <small>{state.testnet?.block != null ? `block ${state.testnet.block.toLocaleString()}` : ' '}</small>
            </th>
            <th scope="col">
              Mainnet 9801
              <small>{state.mainnet?.block != null ? `block ${state.mainnet.block.toLocaleString()}` : ' '}</small>
            </th>
          </tr>
        </thead>
        <tbody>
          {precompiles.map((p) => (
            <tr key={p.address}>
              <th scope="row">
                {p.name}
                <small>
                  {short(p.address, 4, 4)} · {p.call}
                </small>
              </th>
              <Cell r={state.testnet?.results[p.address]} />
              <Cell r={state.mainnet?.results[p.address]} />
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="probe__sum">
        <div>
          <dt>A naive gate sees</dt>
          <dd>{!done ? '…' : answered.length ? `success on ${succeeded} of ${answered.length} calls` : 'no RPC answered'}</dd>
        </div>
        <div>
          <dt>FailClosedPQ sees</dt>
          <dd>
            {!done
              ? '…'
              : (['testnet', 'mainnet'] as const)
                  .map((n) => (reached(n) ? `${liveOn(n)} live on ${n}` : `${n} unreachable`))
                  .join(', ')}
          </dd>
        </div>
      </dl>
    </div>
  )
}
