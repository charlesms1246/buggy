import { useEffect, useState, type ReactNode } from 'react'

function Countdown({ from }: { from: number }) {
  const [left, setLeft] = useState(from)
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : from)), 1000)
    return () => clearInterval(t)
  }, [from])
  const m = String(Math.floor(left / 60)).padStart(2, '0')
  const s = String(left % 60).padStart(2, '0')
  return (
    <span className="tnum">
      {m}:{s}
    </span>
  )
}

const failClosed = `(bool ok, bytes memory ret) =
  precompile.staticcall(
    encodeVerify(pubkey, signature, message));
if (!ok || ret.length < 32)
  revert PrecompileInactive(precompile);
uint256 word = _word(ret, 0);
if (word > 1) revert MalformedReturn(precompile);
return word == 1;`

const cliOut = `$ portcheck test contracts \\
    --match-contract PortcheckTest
NaiveVaultPortcheckTest
  test_rejectsForgedSignature()
    pass -> FAIL   SILENT_BYPASS
    next call did not revert as expected

PASS_BOTH: 2  FAIL_CLOSED: 1
SILENT_BYPASS: 1
exit 1`

type Cell = { title: string; text: string; ui: ReactNode; fig?: string }

const cells: Cell[] = [
  {
    title: 'FailClosedPQ',
    fig: 'fig. 2 — the check inside FailClosedPQ.isValidAt',
    text: 'A Solidity library for every PQ precompile call. No answer, a short answer or a failed call reverts. Empty success never counts as yes.',
    ui: (
      <pre className="frag frag--code" data-ui>
        <code>{failClosed}</code>
      </pre>
    ),
  },
  {
    title: 'CapabilityProbe',
    text: 'One view call that says which precompiles really answer on this chain, so a deploy script can stop before it ships a gate that cannot close.',
    ui: (
      <div className="frag frag--list" data-ui>
        <p className="frag__title">probe() on testnet 9800</p>
        <ul>
          <li><span>pqcVerify</span><b className="on">true</b></li>
          <li><span>pqcKeyStatus</span><b className="on">true</b></li>
          <li><span>prism</span><b className="on">true</b></li>
          <li><span>aiRisk</span><b className="off">false</b></li>
          <li><span>aiAnomaly</span><b className="off">false</b></li>
        </ul>
      </div>
    ),
  },
  {
    title: 'QGuard',
    text: 'A smart wallet that runs a call only with an ML-DSA-87 signature over it, bound to chain, wallet, nonce and deadline. The EVM lane gets a post-quantum key.',
    ui: (
      <div className="frag frag--sign" data-ui>
        <p className="frag__title">Sign to execute</p>
        <dl>
          <dt>to</dt><dd>0x7a2c…91e0</dd>
          <dt>value</dt><dd>5.00 QOR</dd>
          <dt>data</dt><dd>keccak 0x3f1d…c2a8</dd>
          <dt>nonce</dt><dd className="tnum">7</dd>
          <dt>deadline</dt><dd>in 10 min</dd>
          <dt>scheme</dt><dd>ML-DSA-87, 4,627 byte signature</dd>
        </dl>
        <span className="frag__btn">Sign with ML-DSA-87</span>
      </div>
    ),
  },
  {
    title: 'Portcullis',
    text: 'Allowances that expire. Every grant carries a deadline no further out than a set maximum, and one lockdown call zeroes a list of them.',
    ui: (
      <div className="frag frag--allow" data-ui>
        <p className="frag__title">Active grants</p>
        <div className="allow">
          <span>250.00 fUSD</span>
          <span>spender 0x51be…0d4c</span>
          <span>
            expires <Countdown from={581} />
          </span>
        </div>
        <div className="allow allow--dead">
          <span>1,000.00 fUSD</span>
          <span>spender 0x9e07…aa13</span>
          <span>expired</span>
        </div>
        <span className="frag__btn frag__btn--quiet">Lockdown all</span>
      </div>
    ),
  },
  {
    title: 'portcheck',
    fig: 'fig. 3 — portcheck on the demo vaults, exit 1',
    text: 'A command line tool that runs your Foundry tests twice, once with the precompiles off, and fails the build on every gate that silently opens.',
    ui: (
      <pre className="frag frag--code frag--term" data-ui>
        <code>{cliOut}</code>
      </pre>
    ),
  },
  {
    title: 'Attestations',
    text: 'An on-chain record of one contract’s portcheck result, pass or fail, signed with the attester’s proven ML-DSA-87 key and pinned to the contract’s code hash.',
    ui: (
      <div className="frag frag--rec" data-ui>
        <p className="frag__title">Attested</p>
        <dl>
          <dt>target</dt><dd>GuardedVault</dd>
          <dt>codehash</dt><dd>pinned at attest time</dd>
          <dt>report</dt><dd>keccak256 of the portcheck report</dd>
          <dt>passed</dt><dd className="on">true</dd>
          <dt>signed</dt><dd>ML-DSA-87, key proven on chain</dd>
        </dl>
      </div>
    ),
  },
]

export function Kit() {
  return (
    <section className="kit" id="kit" aria-labelledby="kit-h">
      <h2 id="kit-h">
        The kit, in six parts
      </h2>
      <div className="kit__grid">
        {cells.map((c, i) => (
          <article key={c.title} className={`kit__cell reveal ${i % 2 === 1 ? 'kit__cell--flip' : ''}`}>
            <div className="kit__text">
              <h3>{c.title}</h3>
              <p>{c.text}</p>
              {c.fig && <p className="fig">{c.fig}</p>}
            </div>
            <div className="kit__ui">{c.ui}</div>
          </article>
        ))}
      </div>
    </section>
  )
}
