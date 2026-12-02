import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { cn, REPO } from './cls'

/** A framed view, with three window dots and a title. */
export function Window({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-[22px] border border-border bg-surface', className)}>
      <div className="flex items-center gap-3 border-b border-border px-5 py-3 text-xs text-fg-soft">
        <span aria-hidden className="flex shrink-0 gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
        </span>
        <span className="min-w-0 truncate">{title}</span>
        {right && <span className="ml-auto shrink-0">{right}</span>}
      </div>
      {children}
    </div>
  )
}

/** A section at its natural height. */
export function Block({ id, label, tight, children, className }: { id?: string; label: string; tight?: boolean; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-label={label} className={cn('scroll-mt-16', className)}>
      <div className={cn('mx-auto max-w-7xl px-5 sm:px-8 lg:px-12', tight ? 'pb-8 pt-16 lg:pt-20' : 'py-16 lg:py-24')}>{children}</div>
    </section>
  )
}

/** A one-screen section. `ghost` is the copy faded in over the previous reveal (no id, no landmark). */
export function Screen({
  tone,
  label,
  id,
  ghost,
  wave,
  natural,
  children,
}: {
  tone: 'bg' | 'feature'
  label: string
  id?: string
  ghost?: boolean
  wave?: boolean
  /** Grow with the content instead of filling exactly one screen. */
  natural?: boolean
  children: ReactNode
}) {
  const surface = tone === 'feature' ? 'bg-feature text-on-feature' : 'bg-bg'
  return (
    <section
      id={ghost ? undefined : id}
      aria-label={ghost ? undefined : label}
      className={cn(ghost ? (tone === 'feature' ? 'text-on-feature' : '') : surface, 'relative isolate min-h-svh', !natural && 'lg:h-svh')}
    >
      <div className="mx-auto flex h-full max-w-7xl flex-col px-5 pb-12 pt-24 sm:px-8 lg:px-12">{children}</div>
      {wave && !ghost && <WaveFade to="var(--bg)" />}
    </section>
  )
}

/** Feature header: two-line title on the left; one paragraph and a link on the right. */
export function FeatureHead({ first, second, body, href, cta }: { first: string; second: string; body: ReactNode; href?: string; cta?: string }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-16">
      <h2 className="display-lg">
        {first}
        <br />
        <span className="text-fg-soft">{second}</span>
      </h2>
      <div className="lg:pt-2">
        <div className="max-w-lg text-lg leading-relaxed text-fg/85 lg:text-xl">{body}</div>
        {href && cta && (
          <a
            href={href}
            target={href.startsWith('http') ? '_blank' : undefined}
            rel={href.startsWith('http') ? 'noreferrer' : undefined}
            className="mt-6 inline-flex items-center gap-1.5 text-sm text-fg-soft transition-colors hover:text-fg"
          >
            {cta} <span aria-hidden>→</span>
          </a>
        )}
      </div>
    </div>
  )
}

/** What a feature includes: label on the left, two columns of items. */
export function FeatureList({ items }: { items: string[] }) {
  const half = Math.ceil(items.length / 2)
  const col = (xs: string[]) => (
    <ul className="space-y-2">
      {xs.map((x) => (
        <li key={x} className="flex items-center gap-2 text-fg/85">
          {x}
          <span aria-hidden className="text-fg-soft">
            +
          </span>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="mt-10 grid gap-4 text-[15px] lg:grid-cols-2 lg:gap-16">
      <p className="text-fg-soft">What it does</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-border">
        <div className="sm:pr-8">{col(items.slice(0, half))}</div>
        <div className="sm:pl-8">{col(items.slice(half))}</div>
      </div>
    </div>
  )
}

/**
 * A soft, wave-shaped fade at the bottom of a section into the colour of the next one: three layered sine waves in
 * that colour at rising opacity, slightly blurred so they melt together.
 */
export function WaveFade({ to = 'var(--bg)', className }: { to?: string; className?: string }) {
  const layers = [
    { d: 'M0 70 C240 30 480 110 720 70 C960 30 1200 110 1440 70 V200 H0Z', o: 0.3 },
    { d: 'M0 105 C240 145 480 65 720 105 C960 145 1200 65 1440 105 V200 H0Z', o: 0.55 },
    { d: 'M0 140 C240 115 480 170 720 140 C960 110 1200 168 1440 140 V200 H0Z', o: 1 },
  ]
  return (
    <svg
      aria-hidden
      viewBox="0 0 1440 200"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-x-0 bottom-0 h-48 w-full', className)}
      style={{ filter: 'blur(6px)' }}
    >
      {layers.map((l) => (
        <path key={l.o} d={l.d} fill={to} opacity={l.o} />
      ))}
      <rect y="185" width="1440" height="15" fill={to} />
    </svg>
  )
}

/* Theme */

type Theme = 'dark' | 'light'
const THEME_KEY = 'buggy-theme'

const read = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

/** Watches the <html data-theme> attribute, so every toggle on the page stays in sync. */
function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => mo.disconnect()
}

function apply(t: Theme) {
  document.documentElement.setAttribute('data-theme', t)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#ffffff' : '#0a0a0a')
  try {
    localStorage.setItem(THEME_KEY, t)
  } catch {
    // Private mode: the theme still applies for this visit.
  }
}

/** One round button that flips between dark and light. Shows the theme you would switch to. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => 'dark' as Theme)
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      onClick={() => apply(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn('glass grid h-10 w-10 place-items-center rounded-full text-fg-soft transition-colors hover:text-fg', className)}
    >
      {theme === 'dark' ? (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  )
}

/* Brand */

/** The Buggy wordmark: heavy, tight, slanted, with a lime dot for the gate that held. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline font-bold italic tracking-[-0.06em] text-fg', className)}>
      buggy<span className="text-accent-ink">.</span>
    </span>
  )
}

/** No navbar: the wordmark sits top left; the repo button and theme toggle top right. */
export function PublicBar() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-4 z-50 flex items-center justify-between px-4 sm:px-6">
      <a href="#top" aria-label="Buggy, back to top" className="glass pointer-events-auto rounded-full px-4 py-1.5 text-2xl leading-none">
        <Wordmark />
      </a>
      <span className="pointer-events-auto flex items-center gap-2">
        <a
          href={REPO}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center rounded-full bg-accent px-5 text-sm font-bold text-on-accent transition-colors hover:bg-accent/85"
        >
          GitHub
        </a>
        <ThemeToggle />
      </span>
    </header>
  )
}

/* Section list */

export type Section = { id: string; label: string }

/** Quick-scroll list fixed at the bottom right; the section in view is highlighted. */
export function SectionNav({ sections }: { sections: Section[] }) {
  const [active, setActive] = useState(sections[0].id)
  useEffect(() => {
    const onScroll = () => {
      // The active section is the last one whose top has passed a third of the way down the screen.
      const line = window.innerHeight / 3
      let cur = sections[0].id
      for (const s of sections.slice(1)) {
        const el = document.getElementById(s.id)
        if (el && el.getBoundingClientRect().top <= line) cur = s.id
      }
      setActive(cur)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [sections])
  const go = (id: string) => {
    if (id === sections[0].id) return window.scrollTo({ top: 0, behavior: 'smooth' })
    // A section pinned inside a reveal stage is reached through the stage, not its sticky inner box.
    const target = document.getElementById(id)
    const el = (target?.closest('.sticky')?.parentElement as HTMLElement | null) ?? target
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: 'smooth' })
  }
  return (
    <nav aria-label="Sections" className="glass fixed bottom-6 right-6 z-50 hidden flex-col gap-0.5 rounded-2xl p-1.5 text-[13px] 2xl:flex">
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => go(s.id)}
          aria-current={active === s.id ? 'true' : undefined}
          className={cn(
            'flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-left transition-colors',
            active === s.id ? 'bg-fg/10 font-medium text-fg' : 'text-fg-soft hover:text-fg',
          )}
        >
          <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', active === s.id ? 'bg-accent' : 'bg-fg/25')} />
          {s.label}
        </button>
      ))}
    </nav>
  )
}

/** A small status dot and word: lime for a gate that held or a live answer, outlined for anything else. */
export function Chip({ tone, children }: { tone: 'good' | 'bad' | 'wait'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full min-[360px]:whitespace-nowrap px-2.5 py-0.5 text-xs font-medium',
        tone === 'good' && 'bg-accent/15 text-accent-ink',
        tone === 'bad' && 'bg-fg text-bg',
        tone === 'wait' && 'bg-raised text-fg-soft',
      )}
    >
      <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', tone === 'good' ? 'bg-accent-ink' : tone === 'bad' ? 'bg-bg' : 'bg-fg/30')} />
      {children}
    </span>
  )
}
