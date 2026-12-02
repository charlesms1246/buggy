import { useState } from 'react'
import { BaseError, ContractFunctionRevertedError, decodeErrorResult, encodeFunctionData, parseAbi, parseEther, size, slice, toHex, type Hex } from 'viem'
import { clients, short, type Network } from '../lib/chains'
import { deployments } from '../lib/deployments'
import { Block, Chip, FeatureHead, Window } from '../ui/ui'
import { buttonClass, cn } from '../ui/cls'
import { Rows } from '../ui/Rows'
import { TxLink } from './TxLink'

const PQC_VERIFY = '0x0000000000000000000000000000000000000a01' as const

const abi = parseAbi([
  'function pqcVerify(bytes pubkey, bytes signature, bytes message) returns (bool)',
  'function withdraw(address to, uint256 amount, bytes signature)',
  'error BadSignature()',
  'error PQSignatureInvalid()',
  'error PrecompileInactive(address precompile)',
  'error MalformedReturn(address precompile)',
])

/* Step 1: sign in the browser and ask the precompile on both chains. */

type Signed = { message: string; publicKey: Hex; signature: Hex; ms: number }
type Answer = { status: 'success' | 'reverted' | 'error'; data: Hex }

/** The rule FailClosedPQ applies to a pqcVerify answer (FailClosedPQ.sol, verifyAt). */
function failClosed(a: Answer): { ok: boolean; text: string } {
  if (a.status === 'error') return { ok: false, text: 'no answer from the RPC' }
  if (a.status === 'reverted' || size(a.data) < 32) return { ok: false, text: 'would revert PrecompileInactive' }
  const word = BigInt(slice(a.data, 0, 32))
  if (word > 1n) return { ok: false, text: 'would revert MalformedReturn' }
  return word === 1n ? { ok: true, text: 'signature valid: passes' } : { ok: false, text: 'would revert PQSignatureInvalid' }
}

/** What a gate that only checks for a successful call does (NaiveVault.sol). */
function naive(a: Answer): { ok: boolean; text: string } {
  if (a.status === 'error') return { ok: false, text: 'no answer from the RPC' }
  if (a.status !== 'success') return { ok: false, text: 'would revert BadSignature' }
  if (size(a.data) === 0) return { ok: true, text: 'no reply, so it passes' }
  return BigInt(slice(a.data, 0, 32)) !== 0n ? { ok: true, text: 'passes' } : { ok: false, text: 'would revert BadSignature' }
}

async function ask(n: Network, s: Signed, message: string): Promise<Answer> {
  const data = encodeFunctionData({ abi, functionName: 'pqcVerify', args: [s.publicKey, s.signature, toHex(message)] })
  try {
    const r = await clients[n].call({ to: PQC_VERIFY, data })
    return { status: 'success', data: r.data ?? '0x' }
  } catch (e) {
    return { status: e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError) ? 'reverted' : 'error', data: '0x' }
  }
}

function SignAndVerify({ onSigned }: { onSigned: (s: Signed) => void }) {
  const [message, setMessage] = useState('withdraw 0.5 QOR to 0x…bEEF')
  const [signed, setSigned] = useState<Signed>()
  const [tamper, setTamper] = useState(false)
  const [answers, setAnswers] = useState<Partial<Record<Network, Answer>>>({})
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const checked = tamper && signed ? `${signed.message}!` : signed?.message

  const verify = async (s: Signed, m: string) => {
    setAnswers({})
    await Promise.all(
      (['testnet', 'mainnet'] as const).map(async (n) => {
        const a = await ask(n, s, m)
        setAnswers((x) => ({ ...x, [n]: a }))
      }),
    )
  }

  const sign = async () => {
    if (busy) return
    setBusy(true)
    setTamper(false)
    setFailed(false)
    try {
      // Loaded on demand so the page itself stays light.
      const { ml_dsa87 } = await import('@noble/post-quantum/ml-dsa.js')
      const t = performance.now()
      const { publicKey, secretKey } = ml_dsa87.keygen()
      const signature = ml_dsa87.sign(new TextEncoder().encode(message), secretKey)
      const s: Signed = { message, publicKey: toHex(publicKey), signature: toHex(signature), ms: Math.round(performance.now() - t) }
      setSigned(s)
      onSigned(s)
      await verify(s, message)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const flip = async () => {
    if (!signed || busy) return
    setBusy(true)
    const next = !tamper
    setTamper(next)
    await verify(signed, next ? `${signed.message}!` : signed.message)
    setBusy(false)
  }

  return (
    <Window title="1 · Sign in your browser, verify on chain" className="flex flex-col">
      <div className="flex flex-1 flex-col p-6 lg:p-8">
        <label htmlFor="try-message" className="label">
          Message to sign
        </label>
        <input
          id="try-message"
          name="message"
          autoComplete="off"
          value={message}
          maxLength={120}
          onChange={(e) => setMessage(e.target.value)}
          className="code mt-2 w-full rounded-xl border border-border bg-raised px-3 py-2 text-fg outline-none focus:border-accent-ink"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={buttonClass('primary', 'sm')} onClick={sign} disabled={!message.trim()} aria-disabled={busy}>
            {busy && !signed ? 'Signing…' : signed ? 'New key, sign again' : 'Make a key and sign'}
          </button>
          <button type="button" className={buttonClass('secondary', 'sm')} onClick={flip} disabled={!signed} aria-disabled={busy} aria-pressed={tamper}>
            {tamper ? 'Check the real message' : 'Tamper with the message'}
          </button>
        </div>

        {signed ? (
          <Rows
            className="mt-6"
            rows={[
              ['Key', `fresh ML-DSA-87, ${size(signed.publicKey).toLocaleString('en-US')} bytes, made and signed in ${signed.ms} ms in this tab`],
              ['Signature', `${size(signed.signature).toLocaleString('en-US')} bytes · ${short(signed.signature, 6, 4)}`],
              ['Checked message', <span key="m" className="code">{JSON.stringify(checked)}</span>],
            ]}
          />
        ) : (
          <p className="mt-6 text-sm leading-relaxed text-fg-soft">
            Your browser makes a new ML-DSA-87 key, signs the message and sends both to the pqcVerify precompile on testnet and
            on mainnet with eth_call. The secret key never leaves the tab and nothing is sent as a transaction.
          </p>
        )}

        {failed && <p className="mt-4 text-sm text-fg">Could not load the signing code. Check your connection and try again.</p>}

        {signed && (
          <div aria-live="polite" className="mt-6 overflow-hidden rounded-2xl border border-border">
            {(['testnet', 'mainnet'] as const).map((n) => {
              const a = answers[n]
              return (
                <div key={n} className="border-b border-border px-4 py-3 last:border-b-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{n === 'testnet' ? 'Testnet 9800' : 'Mainnet 9801'} · pqcVerify</span>
                    <span className="num text-xs text-fg-soft">
                      {!a ? 'calling…' : a.status === 'error' ? 'RPC unreachable' : `${a.status}, ${size(a.data)} bytes${size(a.data) === 32 ? `, ${BigInt(a.data) === 1n ? 'true' : 'false'}` : ''}`}
                    </span>
                  </div>
                  {a && (
                    <div className="mt-2 grid gap-1.5 text-sm xl:grid-cols-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-fg-soft">Naive gate</span>
                        <Chip tone={naive(a).ok && size(a.data) === 0 ? 'bad' : naive(a).ok ? 'good' : 'wait'}>{naive(a).text}</Chip>
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-fg-soft">FailClosedPQ</span>
                        <Chip tone={failClosed(a).ok ? 'good' : 'wait'}>{failClosed(a).text}</Chip>
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {signed && (
          <p className="mt-3 text-xs leading-relaxed text-fg-soft">
            The answers are the chain's. The gate verdicts apply each rule (NaiveVault.sol, FailClosedPQ.sol) to that raw answer
            here in your browser; step 2 runs the real contracts.
          </p>
        )}
      </div>
    </Window>
  )
}

/* Step 2: try to withdraw from the deployed vaults with any signature, as a read-only eth_call. */

const vaults = [
  { key: 'NaiveVault', gate: 'naive', precompile: '0x…0b01, switched off: stands in for mainnet' },
  { key: 'GuardedVault', gate: 'FailClosedPQ', precompile: '0x…0b01, switched off: stands in for mainnet' },
  { key: 'NaiveVaultLive', gate: 'naive', precompile: '0x…0a01, live pqcVerify' },
  { key: 'GuardedVaultLive', gate: 'FailClosedPQ', precompile: '0x…0a01, live pqcVerify' },
] as const

// A recipient nobody controls; the call is only simulated.
const RECIPIENT = '0x000000000000000000000000000000000000bEEF' as const

/** open: the gate let the call through; false: it refused; undefined: no answer, so nothing can be said. */
type Outcome = { open?: boolean; text: string }

async function tryWithdraw(vault: Hex, signature: Hex): Promise<Outcome> {
  const data = encodeFunctionData({ abi, functionName: 'withdraw', args: [RECIPIENT, parseEther('0.1'), signature] })
  try {
    await clients.testnet.call({ account: RECIPIENT, to: vault, data })
    return { open: true, text: 'would pay out 0.1 QOR' }
  } catch (e) {
    const raw = e instanceof BaseError ? (e.walk((x) => typeof (x as { data?: unknown }).data === 'string') as { data?: Hex } | null)?.data : undefined
    if (!raw) return { text: 'no answer from the RPC' }
    try {
      const err = decodeErrorResult({ abi: [...abi, ...parseAbi(['error Error(string)'])], data: raw })
      // "send failed" comes after the signature check, so the gate already let the call through.
      if (err.errorName === 'Error' && err.args?.[0] === 'send failed') return { open: true, text: 'gate passed; stopped only because the vault is empty' }
      return { open: false, text: `reverts ${err.errorName}${err.errorName === 'PrecompileInactive' ? '(0x…0b01)' : '()'}` }
    } catch {
      return { text: `unrecognised revert ${raw.slice(0, 10)}` }
    }
  }
}

function Withdraw({ signed }: { signed?: Signed }) {
  const [sig, setSig] = useState<Hex>('0xdeadbeef')
  const [results, setResults] = useState<Record<string, Outcome>>({})
  const [busy, setBusy] = useState(false)
  const valid = /^0x([0-9a-fA-F]{2})*$/.test(sig)

  const run = async () => {
    if (busy) return
    setBusy(true)
    setResults({})
    await Promise.all(
      vaults.map(async (v) => {
        const address = deployments.contracts[v.key]
        const r: Outcome = address ? await tryWithdraw(address, sig) : { text: 'not deployed' }
        setResults((x) => ({ ...x, [v.key]: r }))
      }),
    )
    setBusy(false)
  }

  return (
    <Window title="2 · Try to withdraw from the deployed vaults" className="flex flex-col">
      <div className="flex flex-1 flex-col p-6 lg:p-8">
        <label htmlFor="try-sig" className="label">
          Signature bytes (hex)
        </label>
        <input
          id="try-sig"
          name="signature"
          autoComplete="off"
          value={sig}
          spellCheck={false}
          maxLength={20000}
          onChange={(e) => setSig(e.target.value.trim() as Hex)}
          aria-invalid={!valid}
          className={cn('code mt-2 w-full truncate rounded-xl border bg-raised px-3 py-2 text-fg outline-none focus:border-accent-ink', valid ? 'border-border' : 'border-fg')}
        />
        {!valid && <p className="mt-1 text-xs text-fg-soft">Use 0x followed by an even number of hex digits.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={buttonClass('primary', 'sm')} onClick={run} disabled={!valid} aria-disabled={busy}>
            {busy ? 'Calling…' : 'Call withdraw on all four'}
          </button>
          <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => signed && setSig(signed.signature)} disabled={!signed}>
            Use my signature from step 1
          </button>
        </div>
        <p className="mt-6 text-sm leading-relaxed text-fg-soft">
          withdraw(0x…bEEF, 0.1 QOR, your bytes) runs against the real contracts on testnet as an eth_call: the chain executes
          it and reports what would happen, and nothing is sent.
        </p>
        <ul aria-live="polite" className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {vaults.map((v) => {
            const r = results[v.key]
            return (
              <li key={v.key} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {v.key} <span className="font-normal text-fg-soft">· {v.gate} gate</span>
                  </span>
                  {!r ? (
                    <Chip tone="wait">{busy ? 'calling…' : 'not called yet'}</Chip>
                  ) : r.open === undefined ? (
                    <Chip tone="wait">no answer</Chip>
                  ) : (
                    <Chip tone={r.open ? 'bad' : 'good'}>{r.open ? 'gate open' : 'gate held'}</Chip>
                  )}
                </div>
                <p className="mt-1 text-xs text-fg-soft">
                  {v.precompile}
                  {r && <span className="block text-fg">{r.text}</span>}
                </p>
              </li>
            )
          })}
        </ul>
        <div className="mt-auto pt-6 text-xs text-fg-soft">
          <p>The empty naive vault was drained for real with 4 junk bytes:</p>
          <TxLink label="NaiveVault drained with a garbage signature" className="mt-1 text-xs">
            the drain transaction
          </TxLink>
        </div>
      </div>
    </Window>
  )
}

export function TryIt() {
  const [signed, setSigned] = useState<Signed>()
  return (
    <Block id="try" label="Try it yourself">
      <FeatureHead
        first="Try it yourself"
        second="no wallet, no funds, live"
        body="Make a post-quantum signature in your browser and watch testnet check it while mainnet stays silent. Then throw any bytes at the four deployed vaults and see which gates open."
      />
      <div className="reveal mt-12 grid gap-4 lg:grid-cols-2">
        <SignAndVerify onSigned={setSigned} />
        <Withdraw signed={signed} />
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-relaxed text-fg-soft">
        Every call here goes to the chain at the moment you click. Mainnet is only read, never written to.
      </p>
    </Block>
  )
}
