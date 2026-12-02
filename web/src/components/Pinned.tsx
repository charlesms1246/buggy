import { useEffect, useRef, useState } from 'react'
import { Block, FeatureHead, Window } from '../ui/ui'
import { cn, REPO } from '../ui/cls'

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
  const [stacked, setStacked] = useState(() => window.matchMedia('(max-width: 1023px)').matches)
  const refs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)')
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
    <Block id="portcheck" label="portcheck">
      <FeatureHead
        first="portcheck"
        second="find it before you port"
        body="A command line tool that runs your Foundry tests twice, the second time with every QoreChain precompile mock switched off, and fails the build on every gate that silently opens."
        href={`${REPO}/tree/main/cli`}
        cta="Read the CLI"
      />
      <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
        <div>
          {steps.map((s, i) => (
            <div
              key={s.say}
              data-i={i}
              ref={(el) => {
                refs.current[i] = el
              }}
              className={cn('border-l-2 py-6 pl-6 transition-colors lg:py-[18vh]', i === active ? 'border-accent' : 'border-border')}
            >
              <p className={cn('headline transition-colors', i === active ? 'text-fg' : 'text-fg-soft')}>{s.say}</p>
              <p className="mt-3 max-w-md text-[15px] leading-relaxed text-fg-soft">{s.sub}</p>
            </div>
          ))}
        </div>
        <div className="lg:sticky lg:top-24 lg:self-start">
          <Window title={`portcheck · ${stacked ? 'all steps' : steps[active].label}`}>
            <pre className="code max-h-[70vh] overflow-auto p-6 text-fg/85" aria-live="polite">
              <code>{`${head}\n\n${stacked ? steps.map((x) => `# ${x.label}\n${x.out}`).join('\n\n') : steps[active].out}`}</code>
            </pre>
          </Window>
          <p className="mt-3 text-sm text-fg-soft">The same suite, testnet profile then mainnet profile. Output from the demo vaults.</p>
        </div>
      </div>
    </Block>
  )
}
