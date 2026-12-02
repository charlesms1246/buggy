import { useEffect, useState } from 'react'
import { decodeFunctionData, formatEther, parseAbi, parseEventLogs, size, type Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txByLabel } from '../lib/deployments'
import { Rows } from '../ui/Rows'
import { Chip } from '../ui/ui'
import { TxLink } from './TxLink'

const abi = parseAbi([
  'function execute(address to, uint256 value, bytes data, bytes mldsaSig, uint256 deadline) returns (bytes)',
  'function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)',
  'event Executed(uint256 indexed nonce, address indexed to, uint256 value, bool success, bytes returndata)',
  'event Approval(address indexed owner, address indexed token, address indexed spender, uint160 amount, uint48 expiration)',
  'function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function symbol() view returns (string)',
])

// undefined while reading, null when the testnet RPC did not answer.
function useRead<T>(read: () => Promise<T>) {
  const [value, setValue] = useState<T | null>()
  useEffect(() => {
    read().then(setValue, () => setValue(null))
  }, [read])
  return value
}

const pending = (v: unknown) => (v === null ? 'testnet did not answer' : 'reading testnet…')

const EXECUTED = 'QGuard executes an ML-DSA-87 signed transfer'

async function readExecution() {
  const hash = txByLabel(EXECUTED)?.hash as Hex
  const [tx, receipt] = await Promise.all([testnet.getTransaction({ hash }), testnet.getTransactionReceipt({ hash })])
  const { args } = decodeFunctionData({ abi, data: tx.input })
  const [to, value, data, signature, deadline] = args as readonly [Hex, bigint, Hex, Hex, bigint]
  const [executed] = parseEventLogs({ abi, eventName: 'Executed', logs: receipt.logs })
  return { to, value, data, signature, deadline, nonce: executed.args.nonce }
}

async function readSignatureCheck() {
  const check = deployments.erc1271
  if (!check) return 'absent' as const
  const ask = (signature: Hex) =>
    testnet.readContract({ address: check.contract, abi, functionName: 'isValidSignature', args: [check.hash, signature] })
  const [valid, forged] = await Promise.all([ask(check.signature), ask(check.forgedSignature)])
  return { valid, forged }
}

function Wait({ v, text }: { v: unknown; text?: string }) {
  return <p className="py-3 text-sm text-fg-soft">{text ?? pending(v)}</p>
}

export function QGuardCard() {
  const run = useRead(readExecution)
  const check = useRead(readSignatureCheck)
  const answer = (v: Hex): [string, string, 'good' | 'bad'] => [v, v === '0x1626ba7e' ? 'valid' : 'invalid', v === '0x1626ba7e' ? 'good' : 'bad']
  return (
    <div className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
      <div className="p-6 lg:p-8">
        <p className="label">A signed call that ran on testnet</p>
        {run ? (
          <Rows
            className="mt-3"
            rows={[
              ['to', <span key="to" title={run.to}>{short(run.to)}</span>],
              ['value', `${formatEther(run.value)} QOR`],
              ['data', size(run.data) === 0 ? 'empty' : `${size(run.data)} bytes`],
              ['nonce', run.nonce.toString()],
              ['deadline', `${new Date(Number(run.deadline) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`],
              ['signature', `ML-DSA-87, ${size(run.signature).toLocaleString('en-US')} bytes`],
            ]}
          />
        ) : (
          <Wait v={run} />
        )}
        <TxLink label={EXECUTED} className="mt-4">
          View the transaction
        </TxLink>
      </div>
      <div className="p-6 lg:p-8" aria-live="polite">
        <p className="label">isValidSignature (ERC-1271), called just now</p>
        {check && check !== 'absent' ? (
          <div className="mt-3 space-y-3">
            {([['ML-DSA-87 signed', check.valid], ['forged', check.forged]] as const).map(([k, v]) => {
              const [code, word, tone] = answer(v)
              return (
                <div key={k} className="flex items-center justify-between gap-4 rounded-2xl bg-raised px-4 py-4">
                  <span className="text-sm text-fg-soft">{k}</span>
                  <span className="flex items-center gap-3">
                    <span className="num text-sm">{code}</span>
                    <Chip tone={tone}>{word}</Chip>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <Wait v={check} text={check === 'absent' ? 'No stored signature yet.' : undefined} />
        )}
        <p className="mt-4 text-sm leading-relaxed text-fg-soft">
          The hash and both signatures were recorded by the demo; your browser asks the deployed QGuard to check them now.
        </p>
      </div>
    </div>
  )
}

const LOCKED = 'Owner locks the grant down'
const PULL_AFTER = 'Portcullis refuses a pull after lockdown'

const grants = [
  { label: 'Owner grants 100 tokens for 180 seconds', after: 'Portcullis refuses a pull after expiry', afterText: 'Refused after expiry' },
  { label: 'Owner grants 100 tokens with an explicit expiration', after: LOCKED, afterText: 'Locked down' },
]

async function readGrants() {
  const found = grants.filter((g) => txByLabel(g.label))
  const rows = await Promise.all(
    found.map(async (g) => {
      const receipt = await testnet.getTransactionReceipt({ hash: txByLabel(g.label)!.hash as Hex })
      const [approval] = parseEventLogs({ abi, eventName: 'Approval', logs: receipt.logs })
      return { ...g, ...approval.args }
    }),
  )
  const { owner, token, spender } = rows[rows.length - 1]
  const [symbol, [left]] = await Promise.all([
    testnet.readContract({ address: token, abi, functionName: 'symbol' }),
    testnet.readContract({
      address: deployments.contracts.Portcullis!,
      abi,
      functionName: 'allowance',
      args: [owner, token, spender],
    }),
  ])
  return { rows, symbol, left }
}

function fromNow(seconds: number) {
  const diff = seconds - Date.now() / 1000
  const abs = Math.abs(diff)
  const span =
    abs < 3600 ? `${Math.ceil(abs / 60)} min` : abs < 172800 ? `${Math.floor(abs / 3600)} h` : `${Math.floor(abs / 86400)} days`
  return diff > 0 ? `expires in ${span}` : `expiry passed ${span} ago`
}

export function PortcullisCard() {
  const data = useRead(readGrants)
  return (
    <div className="p-6 lg:p-8">
      <p className="label">Grants made on testnet</p>
      {data ? (
        <>
          <ul className="mt-3 divide-y divide-border">
            {data.rows.map((g) => (
              <li key={g.label} className="grid gap-3 py-4 lg:grid-cols-[1fr_1fr_1.4fr] lg:items-center">
                <span className="hero-num text-2xl">
                  {formatEther(g.amount)} <span className="text-base font-medium text-fg-soft">{data.symbol} cap</span>
                </span>
                <span className="text-sm text-fg-soft" title={g.spender}>
                  spender <span className="num text-fg">{short(g.spender)}</span>
                  <span className="block">
                    {g.after === LOCKED && txByLabel(LOCKED)
                      ? `expiry was ${new Date(g.expiration * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC, revoked first by lockdown`
                      : fromNow(g.expiration)}
                  </span>
                </span>
                <span className="flex flex-col items-start gap-1">
                  <TxLink label={g.label}>Grant</TxLink>
                  <TxLink label={g.after}>{g.afterText}</TxLink>
                  {g.after === LOCKED && <TxLink label={PULL_AFTER}>{`Next pull refused: ${txByLabel(PULL_AFTER)?.reason ?? 'reverted'}`}</TxLink>}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between gap-4 rounded-2xl bg-raised px-4 py-4">
            <span className="text-sm text-fg-soft">Allowance left for the latest spender, read just now</span>
            <span className="num shrink-0 whitespace-nowrap text-lg">
              {formatEther(data.left)} {data.symbol}
            </span>
          </div>
        </>
      ) : (
        <Wait v={data} />
      )}
    </div>
  )
}
