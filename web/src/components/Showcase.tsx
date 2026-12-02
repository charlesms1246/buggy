import { useState, type ReactNode } from 'react'
import { Block, Chip, FeatureHead, Window } from '../ui/ui'
import { buttonClass } from '../ui/cls'
import { Rows } from '../ui/Rows'
import { TxLink } from './TxLink'

type Row = {
  stage: string
  net: string
  sig: string
  gate: string
  result: string
  tone: 'good' | 'bad'
  proof: string
  txs: { label: string; text: string }[]
}

function Call({ row, action }: { row: Row; action?: ReactNode }) {
  return (
    <div className="flex h-full flex-col p-6 lg:p-8">
      <div className="flex items-center justify-between gap-3">
        <span className="headline">{row.stage}</span>
        <Chip tone={row.tone}>{row.tone === 'good' ? 'gate held' : 'gate open'}</Chip>
      </div>
      <p className="mt-1 text-sm text-fg-soft">{row.net}</p>
      <code className="code mt-5 block rounded-xl bg-raised px-3 py-2 text-fg/85">vault.withdraw(to, 0.5 QOR, sig)</code>
      <Rows
        className="mt-4"
        rows={[
          ['Signature', row.sig],
          ['pqcVerify', row.gate],
        ]}
      />
      <p className={`mt-5 text-lg font-medium leading-snug ${row.tone === 'good' ? '' : 'underline decoration-2 underline-offset-4'}`}>{row.result}</p>
      <div className="mt-auto pt-6">
        <p className="text-xs text-fg-soft">{row.proof}</p>
        <div className="mt-2 flex flex-col items-start gap-1">
          {row.txs.map((t) => (
            <TxLink key={t.label} label={t.label}>
              {t.text}
            </TxLink>
          ))}
        </div>
        {action}
      </div>
    </div>
  )
}

const refused: Row = {
  stage: 'Tested',
  net: 'testnet 9800, against the active 0x…0a01',
  sig: 'forged, 4,627 bytes',
  gate: 'answered false, 32 bytes',
  result: 'Refused. Even the naive vault looks safe.',
  tone: 'good',
  proof: 'Real transactions on testnet:',
  txs: [
    { label: 'NaiveVaultLive refuses a forged ML-DSA signature', text: 'naive vault: BadSignature' },
    { label: 'GuardedVaultLive refuses a forged ML-DSA signature', text: 'guarded vault: PQSignatureInvalid' },
  ],
}
const bypass: Row = {
  stage: 'Ported',
  net: 'mainnet 9801, what would happen',
  sig: 'any bytes',
  gate: 'call would succeed, 0 bytes',
  result: 'Would pay out. Anyone could withdraw.',
  tone: 'bad',
  proof: 'Reproduced on testnet against the switched-off 0x…0b01, with 4 junk bytes:',
  txs: [{ label: 'NaiveVault drained with a garbage signature', text: 'naive vault paid out' }],
}
const closed: Row = {
  stage: 'Guarded',
  net: 'mainnet 9801, what would happen',
  sig: 'any bytes',
  gate: 'call would succeed, 0 bytes',
  result: 'Would revert: PrecompileInactive(0x…0a01)',
  tone: 'good',
  proof: 'Reproduced on testnet against the switched-off 0x…0b01, with 4 junk bytes:',
  txs: [{ label: 'GuardedVault refuses the same call (PrecompileInactive)', text: 'guarded vault refused' }],
}
const valid: Row = {
  stage: 'Still works',
  net: 'testnet 9800, against the active 0x…0a01',
  sig: 'valid ML-DSA-87, 4,627 bytes',
  gate: 'answered true, 32 bytes',
  result: 'Paid out to the named recipient.',
  tone: 'good',
  proof: 'Real transactions on testnet:',
  txs: [
    { label: 'GuardedVaultLive pays out on a valid ML-DSA-87 signature', text: 'guarded vault paid out' },
    { label: 'GuardedVaultLive refuses the replayed signature', text: 'replay refused' },
  ],
}

export function Showcase() {
  const [guarded, setGuarded] = useState(false)
  return (
    <Block id="trap" label="The trap">
      <FeatureHead
        first="The trap"
        second="passes on testnet, opens on mainnet"
        body="The same vault code, two precompile states. On testnet the PQ precompile is on and says no. On mainnet it is off, the call still succeeds, and a gate that only checks for success opens. FailClosedPQ treats a missing answer as a refusal, and real signatures still go through."
      />
      <Window title="vault.withdraw · one call, three answers" className="reveal mt-12">
        <div className="grid divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <Call row={refused} />
          <Call
            row={guarded ? closed : bypass}
            action={
              <button type="button" className={buttonClass(guarded ? 'secondary' : 'primary', 'sm', 'mt-5')} aria-pressed={guarded} onClick={() => setGuarded((g) => !g)}>
                {guarded ? 'Remove FailClosedPQ' : 'Swap in FailClosedPQ'}
              </button>
            }
          />
          <Call row={valid} />
        </div>
      </Window>
      <p className="mt-6 max-w-3xl text-sm leading-relaxed text-fg-soft">
        The testnet columns are real transactions. The mainnet column says what mainnet would do: nothing was ever sent
        there. The linked 0x…0b01 vaults reproduce it on testnet.
      </p>
    </Block>
  )
}
