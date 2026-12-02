import type { ReactNode } from 'react'
import { cn } from './cls'

/** Label and value pairs, one per line, divided by hairlines. */
export function Rows({ rows, className }: { rows: [ReactNode, ReactNode, ('good' | 'bad')?][]; className?: string }) {
  return (
    <dl className={cn('divide-y divide-border text-sm', className)}>
      {rows.map(([k, v, tone], i) => (
        <div key={i} className="flex items-baseline justify-between gap-6 py-2.5">
          <dt className="shrink-0 text-fg-soft">{k}</dt>
          <dd className={cn('num min-w-0 text-right [overflow-wrap:anywhere]', tone === 'good' && 'text-accent-ink', tone === 'bad' && 'font-semibold')}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  )
}
