import { useEffect, useState } from 'react'
import { decodeFunctionData, formatEther, parseAbi, parseEventLogs, size, type Hex } from 'viem'
import { short, testnet } from '../lib/chains'
import { deployments, txByLabel } from '../lib/deployments'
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

export function QGuardCard() {
  const run = useRead(readExecution)
  const check = useRead(readSignatureCheck)
  const answer = (v: Hex) => (
    <dd className={v === '0x1626ba7e' ? 'on' : 'off'}>
      {v} {v === '0x1626ba7e' ? 'valid' : 'invalid'}
    </dd>
  )
  return (
    <div className="frag frag--sign" data-ui>
      <p className="frag__title">A signed call that ran on testnet</p>
      {run ? (
        <dl>
          <dt>to</dt><dd title={run.to}>{short(run.to)}</dd>
          <dt>value</dt><dd>{formatEther(run.value)} QOR</dd>
          <dt>data</dt><dd>{size(run.data) === 0 ? 'empty' : `${size(run.data)} bytes`}</dd>
          <dt>nonce</dt><dd className="tnum">{run.nonce.toString()}</dd>
          <dt>deadline</dt><dd>{new Date(Number(run.deadline) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC</dd>
          <dt>signature</dt><dd>ML-DSA-87, {size(run.signature).toLocaleString('en-US')} bytes</dd>
        </dl>
      ) : (
        <p className="frag__wait">{pending(run)}</p>
      )}
      <p className="frag__title">isValidSignature, called just now</p>
      {check && check !== 'absent' ? (
        <dl aria-live="polite">
          <dt>signed</dt>{answer(check.valid)}
          <dt>forged</dt>{answer(check.forged)}
        </dl>
      ) : (
        <p className="frag__wait">{check === 'absent' ? 'No stored signature yet.' : pending(check)}</p>
      )}
      <TxLink label={EXECUTED} className="frag__btn">View the transaction</TxLink>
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
    <div className="frag frag--allow" data-ui>
      <p className="frag__title">Grants made on testnet</p>
      {data ? (
        <>
          {data.rows.map((g) => (
            <div key={g.label} className="allow">
              <span>cap {formatEther(g.amount)} {data.symbol}</span>
              <span title={g.spender}>spender {short(g.spender)}</span>
              <span>
                {g.after === LOCKED && txByLabel(LOCKED)
                  ? `expiry was ${new Date(g.expiration * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC, revoked first by lockdown`
                  : fromNow(g.expiration)}
              </span>
              <TxLink label={g.label}>Grant</TxLink>
              <TxLink label={g.after}>{g.afterText}</TxLink>
              {g.after === LOCKED && (
                <TxLink label={PULL_AFTER}>{`Next pull refused: ${txByLabel(PULL_AFTER)?.reason ?? 'reverted'}`}</TxLink>
              )}
            </div>
          ))}
          <p className="frag__wait">
            Allowance left for the latest spender, read just now: {formatEther(data.left)} {data.symbol}
          </p>
        </>
      ) : (
        <p className="frag__wait">{pending(data)}</p>
      )}
    </div>
  )
}
