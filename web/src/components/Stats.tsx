import { useEffect, useState } from 'react'
import { size } from 'viem'
import deployments from '../data/deployments.testnet.json'
import { mainnet, precompiles } from '../lib/chains'

// Counted with `forge test --list` in the contracts project.
const CONTRACT_TESTS = 71

const txs = deployments.txs
const reverts = txs.filter((t) => t.outcome === 'reverted').length
const contracts = Object.values(deployments.contracts).filter(Boolean).length

export function Stats() {
  const [bytes, setBytes] = useState<number | null | 'error'>(null)

  useEffect(() => {
    const verify = precompiles[0]
    mainnet
      .call({ to: verify.address, data: verify.data })
      .then(({ data = '0x' }) => setBytes(size(data)))
      .catch(() => setBytes('error'))
  }, [])

  const items = [
    { n: String(txs.length), what: 'testnet transactions, each linked to its receipt' },
    { n: String(reverts), what: 'deliberate reverts, mined so each refusal is on chain' },
    { n: String(CONTRACT_TESTS), what: 'contract tests in the kit' },
    { n: String(contracts), what: 'contracts deployed on testnet' },
    {
      n: bytes === null ? '…' : bytes === 'error' ? 'no answer' : `${bytes} bytes`,
      what: bytes === 'error' ? 'mainnet RPC unreachable right now' : 'returned by mainnet pqcVerify, read live just now',
    },
  ]

  return (
    <section className="stats" aria-labelledby="stats-h">
      <h2 id="stats-h" className="sr-only">
        The project in numbers
      </h2>
      <dl className="stats__list">
        {items.map((i) => (
          <div key={i.what} className="stats__item">
            <dt>{i.what}</dt>
            <dd>{i.n}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
