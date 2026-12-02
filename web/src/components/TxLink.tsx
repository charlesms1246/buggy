import { txByLabel, txUrl } from '../lib/deployments'
import { cn } from '../ui/cls'

/** Link to the explorer page of a recorded demo transaction, looked up by its label. */
export function TxLink({ label, children, className }: { label: string; children: string; className?: string }) {
  const hash = txByLabel(label)?.hash
  if (!hash) return <span className={cn('text-sm text-fg-soft', className)}>{children}: not on testnet yet</span>
  return (
    <a
      className={cn('inline-flex items-center gap-1 text-sm text-fg-soft underline decoration-fg/20 underline-offset-4 transition-colors hover:text-fg hover:decoration-accent', className)}
      href={txUrl(hash)}
      target="_blank"
      rel="noreferrer"
      title={label}
    >
      {children} <span aria-hidden>↗</span>
    </a>
  )
}
