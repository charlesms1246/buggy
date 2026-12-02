import { useEffect, useState } from 'react'
import { parseAbi, type Address } from 'viem'
import { testnet } from '../lib/chains'
import { deployments } from '../lib/deployments'
import { Chip } from '../ui/ui'

const abi = parseAbi(['function probe() view returns (bool pqcVerify, bool pqcKeyStatus, bool prism, bool aiRisk, bool aiAnomaly)'])
const names = ['pqcVerify', 'pqcKeyStatus', 'prism', 'aiRisk', 'aiAnomaly']

export function ProbeCard() {
  const [result, setResult] = useState<readonly boolean[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    testnet
      .readContract({ address: deployments.contracts.CapabilityProbe as Address, abi, functionName: 'probe' })
      .then((r) => setResult(r))
      .catch(() => setFailed(true))
  }, [])

  return (
    <div className="p-6 lg:p-8">
      <p className="label">probe() on testnet 9800, read live</p>
      <ul className="mt-3 divide-y divide-border">
        {names.map((n, i) => (
          <li key={n} className="flex items-center justify-between py-2.5 text-sm">
            <span className="num">{n}</span>
            {result ? (
              <Chip tone={result[i] ? 'good' : 'wait'}>{result[i] ? 'answers' : 'off'}</Chip>
            ) : (
              <span className="text-fg-soft">{failed ? 'unreachable' : '…'}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
