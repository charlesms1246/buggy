import { useEffect } from 'react'
import { Attestations } from './components/Attestations'
import { Cta } from './components/Cta'
import { Kit } from './components/Kit'
import { Ledger } from './components/Ledger'
import { Pinned } from './components/Pinned'
import { Probe } from './components/Probe'
import { Showcase } from './components/Showcase'
import { Stats } from './components/Stats'

function useReveal() {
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
    const els = document.querySelectorAll('.reveal, .shutter')
    els.forEach((el) => io.observe(el))
    document.documentElement.classList.add('js')
    // Never leave content hidden: reveal whatever is already in view if the observer has not fired yet.
    const t = setTimeout(() => {
      els.forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in')
      })
    }, 1500)
    return () => {
      io.disconnect()
      clearTimeout(t)
    }
  }, [])
}

export default function App() {
  useReveal()
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="nav">
        <a className="nav__mark" href="#top">
          Buggy
        </a>
        <nav aria-label="Sections">
          <a href="#trap">The trap</a>
          <a href="#kit">Kit</a>
          <a href="#portcheck">portcheck</a>
          <a href="#onchain">On chain</a>
        </nav>
      </header>

      <main id="main">
        <section className="hero" id="top" aria-labelledby="hero-h">
          <div className="hero__copy">
            <h1 id="hero-h">Your PQ gate is open on mainnet</h1>
            <div className="hero__sub">
              <p className="hero__lead">
              On QoreChain a switched-off precompile answers every call with success and no data, so a signature check
              that passes its tests on testnet lets every caller through on mainnet. Buggy is the EVM safety kit that
              makes those gates fail closed.
            </p>
              <a className="btn" href="#cli">
                Get portcheck
              </a>
            </div>
          </div>
          <figure className="hero__stage">
            <Probe />
            <figcaption className="fig">fig. 1 — four precompiles, two chains, called from your browser just now</figcaption>
          </figure>
        </section>

        <Stats />
        <Showcase />

        <figure className="band-pic">
          <div className="shutter">
            <img
              src="/img/york.jpg"
              width={1600}
              height={1199}
              alt="A lowered timber portcullis inside the stone gatehouse of Bootham Bar, light showing through the lattice"
              loading="lazy"
            />
          </div>
          <figcaption>
            <p className="band-pic__say">A gate has one job: to come down when it should.</p>
            <span>The portcullis at Bootham Bar, York</span>
          </figcaption>
        </figure>

        <Kit />
        <Pinned />
        <Ledger />
        <Attestations />
        <Cta />
      </main>

      <footer className="foot">
        <span>Buggy, the QoreChain EVM safety kit</span>
        <span className="foot__links">
          <a href="#trap">The trap</a>
          <a href="#kit">Kit</a>
          <a href="#cli">CLI</a>
        </span>
        <span>Further findings are being disclosed privately to the QoreChain team. 2026</span>
        <p className="foot__credits">
          Pictures, all CC0 via Wikimedia Commons, resized: “Portcullis Bootham Bar York” by{' '}
          <a href="https://commons.wikimedia.org/w/index.php?curid=177472286">Malcolmxl5</a>; “Oxwich Castle Gate” by{' '}
          <a href="https://commons.wikimedia.org/w/index.php?curid=27730291">TeleD</a>; “Metal Door Lock” by{' '}
          <a href="https://commons.wikimedia.org/w/index.php?curid=82040964">Earl Butlin</a>; “Almond-Shaped Seal” from the{' '}
          <a href="https://commons.wikimedia.org/w/index.php?curid=77716891">Cleveland Museum of Art</a>.
        </p>
      </footer>
    </>
  )
}
