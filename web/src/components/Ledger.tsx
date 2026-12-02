import { useEffect, useState } from 'react'
import type { Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txUrl, type Tx } from '../lib/deployments'
import { Block, Chip, FeatureHead, Window } from '../ui/ui'
import { cn } from '../ui/cls'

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
      className="text-xs text-fg-soft transition-colors hover:text-fg"
      aria-label={`Copy transaction hash ${hash}`}
      onClick={async () => {
        await navigator.clipboard.writeText(hash)
        setDone(true)
        setTimeout(() => setDone(false), 1400)
      }}
    >
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

// Lime when the receipt matches the outcome the demo recorded; inverted when it does not.
const tone = (t: Tx, r?: Receipt): 'good' | 'bad' | 'wait' => (!r || r === 'unknown' ? 'wait' : r === t.outcome ? 'good' : 'bad')

export function Ledger() {
  const [step, setStep] = useState(steps[0])
  const rows = txs.filter((t) => t.step === step)
  const receipts = useReceipts()

  return (
    <Block id="onchain" label="On chain">
      <FeatureHead
        first="Every transaction"
        second="read back from chain"
        body={`${txs.length} testnet transactions from our two accounts, each read back from its receipt by your browser. Reverts are the fixes working: they were mined on purpose so each refusal is on chain.`}
        href={`${deployments.explorer}/?network=testnet`}
        cta="Open the explorer"
      />
      <Window title="Demo ledger · qorechain-diana 9800" className="reveal mt-12">
        <div className="grid lg:grid-cols-[15rem_1fr]">
          <div role="group" aria-label="Demo steps" className="flex gap-1 overflow-x-auto border-b border-border p-2 lg:flex-col lg:border-b-0 lg:border-r">
            {steps.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === step}
                aria-controls="ledger-panel"
                onClick={() => setStep(s)}
                onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
                className={cn(
                  'shrink-0 rounded-xl px-3 py-2 text-left transition-colors',
                  s === step ? 'bg-fg/10 text-fg' : 'text-fg-soft hover:text-fg',
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', s === step ? 'bg-accent' : 'bg-fg/25')} />
                  {names[s] ?? s}
                </span>
                <span className="hidden pl-3.5 text-xs text-fg-soft lg:block">{notes[s] ?? ''}</span>
              </button>
            ))}
          </div>
          <ul id="ledger-panel" aria-live="polite" aria-label={`${names[step] ?? step} transactions`} className="divide-y divide-border">
            {rows.map((t) => {
              const r = t.hash ? receipts[t.hash] : undefined
              return (
                <li key={t.label} className="grid gap-2 px-5 py-4 sm:grid-cols-[7.5rem_1fr_auto] sm:items-center sm:gap-5">
                  <span>
                    <Chip tone={tone(t, r)}>{r === 'unknown' ? 'no answer' : (r ?? 'checking')}</Chip>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px]">{t.label}</span>
                    <span className="block text-xs text-fg-soft">
                      {t.outcome !== 'reverted'
                        ? 'Included in a testnet block.'
                        : t.reason
                          ? `Reverted as expected: ${t.reason}`
                          : 'Reverting is the fix working.'}
                    </span>
                  </span>
                  {t.hash ? (
                    <span className="flex items-center gap-3">
                      <a href={txUrl(t.hash)} target="_blank" rel="noreferrer" title={t.hash} className="num text-sm underline decoration-fg/20 underline-offset-4 hover:decoration-accent">
                        {short(t.hash, 10, 6)}
                      </a>
                      <CopyHash hash={t.hash} />
                    </span>
                  ) : (
                    <span className="text-sm text-fg-soft">Not broadcast yet</span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </Window>
      <p className="mt-6 max-w-3xl text-sm leading-relaxed text-fg-soft">
        The EVM result is read from each transaction receipt on testnet. The explorer shows the outer chain status, which
        can read success for a call that reverted inside the EVM.
      </p>
    </Block>
  )
}
