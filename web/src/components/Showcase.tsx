import { useState, type ReactNode } from 'react'

type Row = { net: string; sig: string; gate: string; result: string; tone: 'ok' | 'bad' | 'safe' }

function Call({ row, children }: { row: Row; children?: ReactNode }) {
  return (
    <div className={`call call--${row.tone}`} data-ui>
      <div className="call__head">
        <code>vault.withdraw(1 QOR, sig)</code>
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
      {children}
    </div>
  )
}

const refused: Row = {
  net: 'testnet 9800',
  sig: 'forged, 4,627 bytes',
  gate: 'answered false, 32 bytes',
  result: 'Refused. The gate works.',
  tone: 'safe',
}
const bypass: Row = {
  net: 'mainnet 9801',
  sig: 'forged, 4,627 bytes',
  gate: 'call succeeded, 0 bytes',
  result: 'Paid out. Anyone can withdraw.',
  tone: 'bad',
}
const closed: Row = {
  net: 'mainnet 9801',
  sig: 'forged, 4,627 bytes',
  gate: 'call succeeded, 0 bytes',
  result: 'Reverted: PrecompileInactive(0x…0a01)',
  tone: 'safe',
}
const valid: Row = {
  net: 'testnet 9800',
  sig: 'valid ML-DSA-87, 4,627 bytes',
  gate: 'answered true, 32 bytes',
  result: 'Paid out to the key holder.',
  tone: 'ok',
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
          The mainnet rows are an illustration. We showed the bypass on testnet, pointing a vault at the switched-off
          0x0b01; nothing was ever sent to mainnet.
        </p>
      </aside>
    </section>
  )
}
