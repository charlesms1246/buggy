import { useEffect, useState } from 'react'
import { parseAbi, type Address } from 'viem'
import { testnet } from '../lib/chains'
import { deployments } from '../lib/deployments'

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
    <div className="frag frag--list" data-ui>
      <p className="frag__title">probe() on testnet 9800, read live</p>
      <ul>
        {names.map((n, i) => (
          <li key={n}>
            <span>{n}</span>
            {result ? (
              <b className={result[i] ? 'on' : 'off'}>{String(result[i])}</b>
            ) : (
              <b>{failed ? 'unreachable' : '…'}</b>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
