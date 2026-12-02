import { useState } from 'react'

export function Cta() {
  const [path, setPath] = useState('')
  const [copied, setCopied] = useState(false)
  const raw = path.trim() || './contracts'
  const dir = /\s/.test(raw) ? `"${raw.replace(/"/g, '\\"')}"` : raw
  const cmds = `cd cli && npm install && npm run build && npm link && cd ..

portcheck probe --network both
portcheck test ${dir}
portcheck scan ${dir}
portcheck report ${dir}`

  const copy = async () => {
    await navigator.clipboard.writeText(`portcheck test ${dir}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section className="cta" id="cli" aria-labelledby="cta-h">
      <div className="cta__main">
        <h2 id="cta-h" className="reveal">
          Check your gates before you port
        </h2>
        <form
          className="cta__form reveal"
          onSubmit={(e) => {
            e.preventDefault()
            copy()
          }}
        >
          <span>Run portcheck on</span>
          <label className="sr-only" htmlFor="cta-path">
            Path to your Foundry project
          </label>
          <input
            id="cta-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="./contracts"
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit" className="btn">
            {copied ? 'Copied' : 'Copy'}
          </button>
        </form>
        <p className="cta__after reveal">Copies the test command for that folder. Install from the cli folder of the repo, then:</p>
        <pre className="frag frag--code frag--term cta__cmds reveal" data-ui>
          <code>{cmds}</code>
        </pre>
        <dl className="cta__defs reveal">
          <div>
            <dt>probe</dt>
            <dd>Read-only calls to each custom precompile on testnet and mainnet.</dd>
          </div>
          <div>
            <dt>test</dt>
            <dd>Your Foundry tests, twice, with a verdict per test. Exits 1 on any silent bypass.</dd>
          </div>
          <div>
            <dt>scan</dt>
            <dd>Static search for precompile calls that never check the length of the answer.</dd>
          </div>
          <div>
            <dt>report</dt>
            <dd>A canonical JSON report and its keccak256, ready to attest on chain.</dd>
          </div>
        </dl>
      </div>
      <figure className="cta__pic reveal">
        <img src="/img/oxwich.jpg" width={933} height={1400} alt="An open stone gateway at Oxwich Castle with no gate in it, a gravel path running through" loading="lazy" />
        <figcaption>Oxwich Castle. Still a gateway; nothing in it closes.</figcaption>
      </figure>
    </section>
  )
}
