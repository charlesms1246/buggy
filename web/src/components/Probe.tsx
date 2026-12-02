import { useCallback, useEffect, useState } from 'react'
import { precompiles, short, type Network } from '../lib/chains'
import { probe, type CallResult, type ProbeResult } from '../lib/probe'
import { Chip } from '../ui/ui'
import { buttonClass, cn } from '../ui/cls'

type State = Partial<Record<Network, ProbeResult>>

function Cell({ r }: { r?: CallResult }) {
  if (!r) return <td className="px-3 py-4 text-sm text-fg-soft sm:px-5">calling…</td>
  if (r.status === 'error')
    return (
      <td className="px-3 py-4 text-sm text-fg-soft sm:px-5">
        no answer
        <span className="block text-xs">RPC unreachable</span>
      </td>
    )
  return (
    <td className="px-3 py-4 sm:px-5">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={cn('text-sm', r.status === 'success' ? 'text-fg' : 'font-semibold')}>{r.status}</span>
        <span className="num text-xs text-fg-soft">{r.bytes} bytes</span>
        <Chip tone={r.live ? 'good' : 'bad'}>
          {r.live ? (
            'live'
          ) : (
            <>
              <span className="sm:hidden">off</span>
              <span className="hidden sm:inline">switched off</span>
            </>
          )}
        </Chip>
      </span>
    </td>
  )
}

/** Read-only eth_calls to each QoreChain precompile on both networks, made from the visitor's browser. */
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
  const block = (n: Network) => (state[n]?.block != null ? `block ${state[n]!.block!.toLocaleString('en-US')}` : ' ')

  return (
    <div aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <span className="text-sm text-fg-soft">eth_call, read-only, from your browser just now</span>
        <button type="button" className={buttonClass('secondary', 'sm')} onClick={run} disabled={busy}>
          {busy ? 'Calling…' : 'Call again'}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left sm:min-w-[34rem]">
          <caption className="sr-only">Precompile calls on QoreChain testnet and mainnet</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="label px-3 py-3 sm:px-5">
                Precompile
              </th>
              {(['testnet', 'mainnet'] as const).map((n) => (
                <th key={n} scope="col" className="px-3 py-3 sm:px-5">
                  <span className="text-sm font-medium">{n === 'testnet' ? 'Testnet 9800' : 'Mainnet 9801'}</span>
                  <span className="num block text-xs text-fg-soft">{block(n)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {precompiles.map((p) => (
              <tr key={p.address}>
                <th scope="row" className="px-3 py-4 align-top sm:px-5">
                  <span className="text-sm font-medium">{p.name}</span>
                  <span className="hidden text-xs font-normal text-fg-soft sm:block">
                    {short(p.address, 4, 4)} · {p.call}
                  </span>
                </th>
                <Cell r={state.testnet?.results[p.address]} />
                <Cell r={state.mainnet?.results[p.address]} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid border-t border-border sm:grid-cols-2 sm:divide-x sm:divide-border">
        <div className="px-5 py-4">
          <dt className="label">A naive gate sees</dt>
          <dd className="mt-1 text-lg font-medium">
            {!done ? '…' : answered.length ? `success on ${succeeded} of ${answered.length} calls` : 'no RPC answered'}
          </dd>
        </div>
        <div className="border-t border-border px-5 py-4 sm:border-t-0">
          <dt className="label">FailClosedPQ sees</dt>
          <dd className="mt-1 text-lg font-medium text-accent-ink">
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
