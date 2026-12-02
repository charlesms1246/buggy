import { useEffect, useSyncExternalStore } from 'react'
import { Attestations } from './components/Attestations'
import { Cta } from './components/Cta'
import { FailClosedFeature, PortcullisFeature, QGuardFeature } from './components/Features'
import { Ledger } from './components/Ledger'
import { Pinned } from './components/Pinned'
import { Probe } from './components/Probe'
import { Showcase } from './components/Showcase'
import { Stats } from './components/Stats'
import { GradientReveal } from './ui/GradientReveal'
import { PublicBar, Screen, SectionNav, Window, Wordmark, type Section } from './ui/ui'
import { buttonClass, REPO } from './ui/cls'

const sections: Section[] = [
  { id: 'top', label: 'Overview' },
  { id: 'trap', label: 'The trap' },
  { id: 'kit', label: 'Kit' },
  { id: 'portcheck', label: 'portcheck' },
  { id: 'onchain', label: 'On chain' },
  { id: 'audit', label: 'Audit' },
]

/** Content rises in as it scrolls into view; anything already on screen is shown at once. */
function useReveal(key: unknown) {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in')
            io.unobserve(e.target)
          }
        }
      },
      { threshold: 0 },
    )
    const els = document.querySelectorAll('.reveal')
    els.forEach((el) => io.observe(el))
    document.documentElement.classList.add('js')
    const t = setTimeout(() => {
      els.forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in')
      })
    }, 1500)
    return () => {
      io.disconnect()
      clearTimeout(t)
    }
  }, [key])
}

/** The gradient reveals pin a full screen, so they only run where a section fits on one: desktop widths. */
const wide = '(min-width: 1024px)'
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(wide)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(wide).matches,
  )
}

/* Hero */

function Hero() {
  return (
    <Screen tone="bg" label="Buggy">
      <div className="mt-4 flex flex-col gap-8 lg:mt-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <div>
          <h1 className="display-xl max-w-[16ch]">Your PQ gate is open on mainnet</h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-fg-soft">
            On QoreChain a switched-off precompile answers every call with success and no data, so a signature check that
            passes its tests on testnet lets every caller through on mainnet. Buggy is the EVM safety kit that makes those
            gates fail closed.
          </p>
        </div>
        <div className="flex shrink-0 gap-3 lg:mb-1">
          <a href="#cli" className={buttonClass('primary', 'md')}>
            Get portcheck
          </a>
          <a href="#trap" className={buttonClass('secondary', 'md')}>
            See the trap
          </a>
        </div>
      </div>
      <div className="relative mt-10 min-h-0 flex-1 rounded-t-[32px] bg-gradient-to-b from-fg/[0.06] to-transparent px-3 pt-3 sm:-mx-6 sm:px-6 sm:pt-6">
        <Window title="Four precompiles, two chains · live" className="lg:fade-b lg:h-full">
          <Probe />
        </Window>
      </div>
    </Screen>
  )
}

/* Why: the precompiles, one sentence and three principles. */

const art = {
  gate: (
    <svg viewBox="0 0 200 140" className="h-32 w-auto" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      <path d="M40 130V40a60 30 0 0 1 120 0v90" />
      {[60, 80, 100, 120, 140].map((x) => (
        <path key={x} d={`M${x} 22v96`} />
      ))}
      {[50, 70, 90, 110].map((y) => (
        <path key={y} d={`M44 ${y}h112`} />
      ))}
      {[60, 80, 100, 120, 140].map((x) => (
        <path key={`t${x}`} d={`M${x - 4} 118l4 8 4-8`} />
      ))}
    </svg>
  ),
  signed: (
    <svg viewBox="0 0 200 140" className="h-32 w-auto" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      <rect x="45" y="14" width="110" height="112" rx="12" />
      <rect x="60" y="32" width="80" height="8" rx="4" />
      <rect x="60" y="48" width="60" height="8" rx="4" />
      <rect x="60" y="64" width="70" height="8" rx="4" />
      <path d="M62 104c10-16 18 8 26-6s14 10 24-2 12 4 18 0" />
    </svg>
  ),
  chain: (
    <svg viewBox="0 0 200 140" className="h-32 w-auto" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={22 + i * 42} y={50} width="32" height="40" rx="6" />
          <path d={`M${30 + i * 42} 62h16M${30 + i * 42} 70h12M${30 + i * 42} 78h14`} />
          {i < 3 && <path d={`M${54 + i * 42} 70h10`} />}
        </g>
      ))}
    </svg>
  ),
}

const principles = [
  { art: art.gate, title: 'Fail closed', body: 'No answer, a short answer or a failed call is a refusal. Never a quiet pass.' },
  { art: art.signed, title: 'Post-quantum where it counts', body: 'QGuard runs a call only with an ML-DSA-87 signature over it.' },
  { art: art.chain, title: 'Every claim on chain', body: 'Each refusal and each pass on this page links to its testnet receipt.' },
]

const names = ['pqcVerify', 'pqcKeyStatus', 'PRISM', 'aiRisk', 'aiAnomaly']

function Manifesto({ ghost }: { ghost?: boolean }) {
  return (
    <Screen tone="feature" label="Why Buggy" ghost={ghost} wave>
      <div className="my-auto py-10">
        <ul aria-label="QoreChain precompiles the kit checks" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-lg font-bold tracking-tight text-fg/80 lg:text-2xl">
          {names.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-12 max-w-5xl text-[1.9rem] font-medium leading-[1.15] tracking-[-0.025em] lg:mt-16 lg:text-[2.6rem]">
          A switched-off precompile says yes to everything. <span className="text-fg-soft">Buggy makes your gates say no.</span>
        </p>
        <ul className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-border">
          {principles.map((p) => (
            <li key={p.title} className="lg:px-10 lg:first:pl-0">
              <div className="flex h-36 items-center justify-center text-fg/50">{p.art}</div>
              <h3 className="mt-6 text-[15px] font-medium">{p.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-soft">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </Screen>
  )
}

/* Results and the close. */

function Results() {
  return (
    <Screen tone="bg" label="Audit and tests" id="audit">
      <div className="my-auto grid gap-3 lg:grid-cols-[1.9fr_1fr]">
        <figure className="flex min-h-[22rem] flex-col justify-between gap-8 rounded-[22px] bg-raised p-8 lg:h-[26rem] lg:p-10">
          <blockquote className="max-w-[26ch] text-[1.7rem] font-medium leading-[1.2] tracking-[-0.02em] lg:text-[2.1rem]">
            Two QCAI audit stages raised 13 findings, mostly the same ones twice. None was confirmed: each is answered by a regression test or a stated design reason.
          </blockquote>
          <figcaption className="flex flex-wrap items-center justify-between gap-3 text-sm text-fg-soft">
            QoreChain AI Smart Contract Auditor · both stages on the same source
            <a href={`${REPO}/blob/main/docs/AUDIT.md`} target="_blank" rel="noreferrer" className="text-fg underline decoration-fg/20 underline-offset-4 hover:decoration-accent">
              Read the finding-by-finding answer ↗
            </a>
          </figcaption>
        </figure>
        <figure className="flex min-h-[22rem] flex-col justify-between gap-8 rounded-[22px] bg-fg p-8 text-bg lg:h-[26rem] lg:p-10">
          <blockquote className="text-[1.7rem] font-medium leading-[1.2] tracking-[-0.02em] lg:text-[2.1rem]">
            71 contract tests pass, and portcheck finds no silent bypass in the kit.
          </blockquote>
          <figcaption className="text-sm opacity-60">forge test · portcheck test, mainnet profile. Only the deliberately naive demo vault is flagged.</figcaption>
        </figure>
      </div>
    </Screen>
  )
}

function Close() {
  return (
    <section aria-label="Get started" className="relative isolate overflow-hidden bg-feature py-32 text-on-feature lg:h-svh lg:py-0">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center text-bg">
        <span className="select-none text-[34vw] font-bold italic leading-none tracking-[-0.08em]">buggy</span>
      </div>
      <div className="flex h-full flex-col items-center justify-center px-5 text-center">
        <h2 className="display-xl">
          Make your PQ gates fail closed.
          <br />
          <span className="text-fg-soft">Check them before you port.</span>
        </h2>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <a href="#cli" className={buttonClass('primary', 'lg')}>
            Get portcheck
          </a>
          <a href={REPO} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'lg')}>
            View the repo
          </a>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-10 text-sm text-fg-soft sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12">
        <span className="flex items-center gap-3">
          <Wordmark className="text-xl" />
          <span>The QoreChain EVM safety kit · MIT</span>
        </span>
        <span>Further findings are being disclosed privately to the QoreChain team.</span>
      </div>
    </footer>
  )
}

/** Everything between the opening and the closing reveals. */
function Body() {
  return (
    <>
      <Stats />
      <Showcase />
      <FailClosedFeature />
      <QGuardFeature />
      <PortcullisFeature />
      <Pinned />
      <Cta />
      <Ledger />
      <Attestations />
    </>
  )
}

/**
 * Landing page: hero, why, the trap, the kit, portcheck, the ledger, attestations, results and a closing call.
 * On desktop two gradient reveals rise: the hero hands to "why", and the results hand to the close. A section after
 * a reveal overlaps the reveal's end by 100svh + (1 − handoff) × travel and sits under it, so it is already in place
 * when the core fills; a ghost copy fades in over the hill meanwhile.
 */
export default function App() {
  const isWide = useWide()
  // Re-run the reveal observer after the layout switches between narrow and wide.
  useReveal(isWide)

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-20 focus:z-[70] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>
      <PublicBar />
      <SectionNav sections={sections} />
      <main id="main">
        <div id="top">
          {isWide ? (
            <>
              <GradientReveal from="var(--bg)" to="var(--feature)" className="z-[4]" next={<Manifesto ghost />}>
                <Hero />
              </GradientReveal>
              <div className="relative isolate z-[3] -mt-[calc(100svh+18vh)] bg-bg">
                <Manifesto />
                <Body />
              </div>
              <GradientReveal from="var(--bg)" to="var(--feature)" handoff={1} className="z-[2]" next={<Close />}>
                <Results />
              </GradientReveal>
              <div className="relative isolate z-[1] -mt-[100svh]">
                <Close />
              </div>
            </>
          ) : (
            <>
              <Hero />
              <Manifesto />
              <Body />
              <Results />
              <Close />
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
