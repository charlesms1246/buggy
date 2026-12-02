import { useEffect, useRef, useState } from 'react'

const head = `$ portcheck test contracts \\
    --match-contract PortcheckTest`

const steps = [
  {
    say: 'Run your tests as they are.',
    label: 'testnet profile',
    sub: 'portcheck copies your Foundry project and runs forge test as written, with your mocked precompiles on: the testnet profile.',
    out: `GuardedVaultPortcheckTest
  test_acceptsValidSignature()
    testnet pass
  test_rejectsForgedSignature()
    testnet pass

NaiveVaultPortcheckTest
  test_acceptsValidSignature()
    testnet pass
  test_rejectsForgedSignature()
    testnet pass`,
  },
  {
    say: 'Then run them with the precompiles off.',
    label: 'both profiles',
    sub: 'The same suite again with every mock of a custom precompile rewired away, so each call gets the empty success that mainnet gives today.',
    out: `GuardedVaultPortcheckTest
  test_acceptsValidSignature()
    testnet pass   mainnet FAIL
    PrecompileInactive(0x…0a01)
  test_rejectsForgedSignature()
    testnet pass   mainnet pass

NaiveVaultPortcheckTest
  test_acceptsValidSignature()
    testnet pass   mainnet pass
  test_rejectsForgedSignature()
    testnet pass   mainnet FAIL
    next call did not revert
    as expected`,
  },
  {
    say: 'Ship only what fails closed.',
    label: 'verdicts',
    sub: 'Each test gets a verdict. A revert on mainnet is safe. An expected revert that never came is a gate anyone can walk through, and the build stops.',
    out: `GuardedVaultPortcheckTest
  test_acceptsValidSignature()
    FAIL_CLOSED
  test_rejectsForgedSignature()
    PASS_BOTH

NaiveVaultPortcheckTest
  test_acceptsValidSignature()
    PASS_BOTH
  test_rejectsForgedSignature()
    SILENT_BYPASS

PASS_BOTH: 2  FAIL_CLOSED: 1
SILENT_BYPASS: 1
CRITICAL: a call that must revert
goes through when the precompile
is inactive.
exit 1`,
  },
]

export function Pinned() {
  const [active, setActive] = useState(0)
  // Below 1100px the terminal sits under the steps instead of beside them, so it shows every step at once.
  const [stacked, setStacked] = useState(() => window.matchMedia('(max-width: 1100px)').matches)
  const refs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)')
    const onChange = () => setStacked(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i))
      },
      { rootMargin: '-45% 0px -45% 0px' },
    )
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <section className="pinned" id="portcheck" aria-labelledby="pc-h">
      <div className="pinned__text">
        <h2 id="pc-h">How portcheck finds it</h2>
        {steps.map((s, i) => (
          <div
            key={s.say}
            className={`pinned__step ${i === active ? 'is-active' : ''}`}
            data-i={i}
            ref={(el) => {
              refs.current[i] = el
            }}
          >
            <p className="pinned__say">{s.say}</p>
            <p className="pinned__sub">{s.sub}</p>
          </div>
        ))}
      </div>
      <div className="pinned__stage">
        <figure>
          <pre className="frag frag--code frag--term pinned__term" data-ui aria-live="polite">
            <code>{`${head}\n\n${stacked ? steps.map((x) => `# ${x.label}\n${x.out}`).join('\n\n') : steps[active].out}`}</code>
          </pre>
          <figcaption className="fig fig--on-stage">fig. 4 — the same suite, testnet profile then mainnet profile</figcaption>
        </figure>
      </div>
    </section>
  )
}
