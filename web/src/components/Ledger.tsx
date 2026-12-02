import { useEffect, useState } from 'react'
import type { Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txUrl, type Tx } from '../lib/deployments'

const names: Record<string, string> = {
  deploy: 'Deploy',
  'exploit-portcheck': 'Port trap',
  qguard: 'QGuard',
  portcullis: 'Portcullis',
  live: 'Live verifier',
  attest: 'Attest',
}
const notes: Record<string, string> = {
  deploy: 'Kit and demo contracts',
  'exploit-portcheck': 'Exploit, then the fix',
  qguard: 'PQ-signed wallet',
  portcullis: 'Expiring allowance',
  live: 'Active pqcVerify',
  attest: 'Signed record',
}

const txs: Tx[] = deployments.txs
const steps = [...new Set(txs.map((t) => t.step))]

type Receipt = 'success' | 'reverted' | 'unknown'

// The EVM result comes from the receipt; the explorer page shows the outer chain status.
function useReceipts() {
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({})
  useEffect(() => {
    for (const t of txs) {
      if (!t.hash) continue
      const hash = t.hash
      testnet
        .getTransactionReceipt({ hash: hash as Hex })
        .then((r): Receipt => r.status)
        .catch((): Receipt => 'unknown')
        .then((status) => setReceipts((m) => ({ ...m, [hash]: status })))
    }
  }, [])
  return receipts
}

function CopyHash({ hash }: { hash: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="band__copy"
      aria-label={`Copy transaction hash ${hash}`}
      onClick={async () => {
        await navigator.clipboard.writeText(hash)
        setDone(true)
        setTimeout(() => setDone(false), 1400)
      }}
    >
      {done ? 'Copied' : 'Copy hash'}
    </button>
  )
}

export function Ledger() {
  const [step, setStep] = useState(steps[0])
  const rows = txs.filter((t) => t.step === step)
  const receipts = useReceipts()

  return (
    <section className="ledger" id="onchain" aria-labelledby="ledger-h">
      <div className="ledger__head">
        <h2 id="ledger-h">
          <span className="soft">Every claim here</span> has a transaction
        </h2>
        <a className="btn" href={`${deployments.explorer}/?network=testnet`} target="_blank" rel="noreferrer">
          Open the explorer
        </a>
      </div>
      <div className="ledger__body reveal">
        <div className="ledger__tabs" aria-label="Demo steps">
          {steps.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === step}
              aria-controls="ledger-panel"
              className="ledger__tab"
              onClick={() => setStep(s)}
            >
              <span>{names[s] ?? s}</span>
              <small>{notes[s] ?? ''}</small>
            </button>
          ))}
        </div>
        <ul
          className="ledger__bands"
          id="ledger-panel"
          aria-live="polite"
          aria-label={`${names[step] ?? step} transactions`}
        >
          {rows.map((t) => {
            const r = t.hash ? receipts[t.hash] : undefined
            return (
              <li key={t.label} className="band">
                <span className="band__out">
                  <span className={`chip chip--${r ?? 'wait'}`}>{r === 'unknown' ? 'no answer' : (r ?? 'checking')}</span>
                  <small>receipt</small>
                </span>
                <span className="band__label">
                  {t.label}
                  <small>
                    {t.outcome !== 'reverted'
                      ? 'Included in a testnet block.'
                      : t.reason
                        ? `Reverted as expected: ${t.reason}`
                        : 'Reverting is the fix working.'}
                  </small>
                </span>
                {t.hash ? (
                  <span className="band__hash">
                    <a href={txUrl(t.hash)} target="_blank" rel="noreferrer" title={t.hash}>
                      {short(t.hash, 10, 6)}
                    </a>
                    <CopyHash hash={t.hash} />
                  </span>
                ) : (
                  <span className="band__hash band__hash--none">Not broadcast yet</span>
                )}
              </li>
            )
          })}
        </ul>
        <p className="ledger__note">
          The EVM result is read from each transaction receipt on testnet. The explorer shows the outer chain status,
          which can read success for a call that reverted inside the EVM.
        </p>
      </div>
    </section>
  )
}
