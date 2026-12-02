import { txByLabel, txUrl } from '../lib/deployments'

export function TxLink({ label, children, className }: { label: string; children: string; className?: string }) {
  const hash = txByLabel(label)?.hash
  if (!hash) return <span className="txlink txlink--none">{children}: not on testnet yet</span>
  return (
    <a className={className ?? 'txlink'} href={txUrl(hash)} target="_blank" rel="noreferrer" title={label}>
      {children}
    </a>
  )
}
