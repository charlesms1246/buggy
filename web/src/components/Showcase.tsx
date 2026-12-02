import { useState, type ReactNode } from 'react'
import { TxLink } from './TxLink'

type Row = {
  net: string
  sig: string
  gate: string
  result: string
  tone: 'ok' | 'bad' | 'safe'
  proof: string
  txs: { label: string; text: string }[]
}

function Call({ row, children }: { row: Row; children?: ReactNode }) {
  return (
    <div className={`call call--${row.tone}`} data-ui>
      <div className="call__head">
        <code>vault.withdraw(to, 0.5 QOR, sig)</code>
        <span>{row.net}</span>
      </div>
      <div className="call__body">
        <span className="call__k">Signature</span>
        <span>{row.sig}</span>
        <span className="call__k">pqcVerify</span>
        <span>{row.gate}</span>
        <span className="call__k">Result</span>
        <strong className="call__result">{row.result}</strong>
      </div>
      <p className="call__proof">
        <span>{row.proof}</span>
        {row.txs.map((t) => (
          <TxLink key={t.label} label={t.label}>
            {t.text}
          </TxLink>
        ))}
      </p>
      {children}
    </div>
  )
}

const refused: Row = {
  net: 'testnet 9800',
  sig: 'forged, 4,627 bytes',
  gate: 'answered false, 32 bytes',
  result: 'Refused. Even the naive vault looks safe.',
  tone: 'safe',
  proof: 'On testnet, against the active 0x0a01:',
  txs: [
    { label: 'NaiveVaultLive refuses a forged ML-DSA signature', text: 'naive vault: BadSignature' },
    { label: 'GuardedVaultLive refuses a forged ML-DSA signature', text: 'guarded vault: PQSignatureInvalid' },
  ],
}
const bypass: Row = {
  net: 'mainnet 9801, would happen',
  sig: 'any bytes',
  gate: 'call would succeed, 0 bytes',
  result: 'Would pay out. Anyone could withdraw.',
  tone: 'bad',
  proof: 'Reproduced on testnet against the switched-off 0x0b01, with 4 junk bytes:',
  txs: [{ label: 'NaiveVault drained with a garbage signature', text: 'naive vault paid out' }],
}
const closed: Row = {
  net: 'mainnet 9801, would happen',
  sig: 'any bytes',
  gate: 'call would succeed, 0 bytes',
  result: 'Would revert: PrecompileInactive(0x…0a01)',
  tone: 'safe',
  proof: 'Reproduced on testnet against the switched-off 0x0b01, with 4 junk bytes:',
  txs: [{ label: 'GuardedVault refuses the same call (PrecompileInactive)', text: 'guarded vault refused' }],
}
const valid: Row = {
  net: 'testnet 9800',
  sig: 'valid ML-DSA-87, 4,627 bytes',
  gate: 'answered true, 32 bytes',
  result: 'Paid out to the named recipient.',
  tone: 'ok',
  proof: 'On testnet, against the active 0x0a01:',
  txs: [
    { label: 'GuardedVaultLive pays out on a valid ML-DSA-87 signature', text: 'guarded vault paid out' },
    { label: 'GuardedVaultLive refuses the replayed signature', text: 'replay refused' },
  ],
}

export function Showcase() {
  const [guarded, setGuarded] = useState(false)
  return (
    <section className="showcase" id="trap" aria-labelledby="trap-h">
      <h2 id="trap-h">
        One call, three answers
      </h2>
      <div className="showcase__rows">
        <div className="showcase__row reveal">
          <p className="state">Tested</p>
          <Call row={refused} />
        </div>
        <div className="showcase__row reveal">
          <p className="state">{guarded ? 'Guarded' : 'Ported'}</p>
          <Call row={guarded ? closed : bypass}>
            <button type="button" className="call__fix" aria-pressed={guarded} onClick={() => setGuarded((g) => !g)}>
              {guarded ? 'Remove FailClosedPQ' : 'Swap in FailClosedPQ'}
            </button>
          </Call>
        </div>
        <div className="showcase__row reveal">
          <p className="state">Still works</p>
          <Call row={valid} />
        </div>
      </div>
      <aside className="showcase__aside reveal">
        <figure>
          <img src="/img/lock.jpg" width={880} height={1200} alt="Painting of an old iron door handle above a pointed keyhole plate" loading="lazy" />
          <figcaption>A lock only works if someone checks that it turned.</figcaption>
        </figure>
        <p className="showcase__note">
        The same contract, the same forged signature. On testnet the PQ precompile is on and says no. On mainnet it is
        off, the call still succeeds, and a gate that only checks for success opens. FailClosedPQ treats a missing answer
        as a refusal, and real signatures still go through.
        </p>
        <p className="showcase__note showcase__fine">
          The testnet rows are real transactions. The mainnet rows say what mainnet would do: nothing was ever sent
          there. The linked 0x0b01 vaults reproduce it on testnet.
        </p>
      </aside>
    </section>
  )
}
