import { useState } from 'react'
import { Block, Window } from '../ui/ui'
import { buttonClass } from '../ui/cls'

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

  const defs = [
    ['probe', 'Read-only calls to each custom precompile on testnet and mainnet.'],
    ['test', 'Your Foundry tests, twice, with a verdict per test. Exits 1 on any silent bypass.'],
    ['scan', 'Static search for precompile calls that never check the length of the answer.'],
    ['report', 'A canonical JSON report and its keccak256, ready to attest on chain.'],
  ]

  return (
    <Block id="cli" label="Run portcheck">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 className="display-lg">
            Check your gates
            <br />
            <span className="text-fg-soft">before you port</span>
          </h2>
          <form
            className="reveal mt-10 flex flex-wrap items-center gap-3 rounded-full border border-border bg-surface p-1.5 pl-5"
            onSubmit={(e) => {
              e.preventDefault()
              copy()
            }}
          >
            <span className="text-sm text-fg-soft">Run portcheck on</span>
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
              className="code min-w-0 flex-1 bg-transparent py-2 text-fg outline-none placeholder:text-fg-soft"
            />
            <button type="submit" className={buttonClass('primary', 'md')}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </form>
          <p className="mt-3 text-sm text-fg-soft">Copies the test command for that folder. Install from the cli folder of the repo, then:</p>
          <dl className="mt-10 divide-y divide-border">
            {defs.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[6rem_1fr] gap-4 py-3 text-[15px]">
                <dt className="code font-medium text-fg">{k}</dt>
                <dd className="text-fg-soft">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Window title="terminal" className="reveal self-start">
          <pre className="code p-6 text-fg/85">
            <code>{cmds}</code>
          </pre>
        </Window>
      </div>
    </Block>
  )
}
