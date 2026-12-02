import { useEffect, useState } from 'react'
import { size } from 'viem'
import deployments from '../data/deployments.testnet.json'
import { mainnet, precompiles } from '../lib/chains'
import { Block } from '../ui/ui'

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
      n: bytes === null ? '…' : bytes === 'error' ? '—' : String(bytes),
      what: bytes === 'error' ? 'mainnet RPC unreachable right now' : 'bytes returned by mainnet pqcVerify, read live just now',
    },
  ]

  return (
    <Block label="The project in numbers" tight>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-5 lg:divide-x lg:divide-border">
        {items.map((i, k) => (
          <div key={i.what} className={`flex flex-col-reverse justify-end ${k === 0 ? 'lg:pr-8' : 'lg:px-8'}`}>
            <dt className="mt-3 text-sm leading-relaxed text-fg-soft">{i.what}</dt>
            <dd className="hero-num text-4xl lg:text-5xl">{i.n}</dd>
          </div>
        ))}
      </dl>
    </Block>
  )
}
