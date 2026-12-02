/** Joins class names, skipping falsy values. */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary:
    'bg-accent text-on-accent font-semibold hover:bg-accent/85 shadow-[0_0_0_1px_color-mix(in_oklab,var(--accent)_60%,transparent)]',
  secondary: 'bg-raised text-fg hover:bg-line',
  ghost: 'text-fg-soft hover:bg-raised hover:text-fg',
}
const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-xs',
  md: 'h-11 px-6 text-sm',
  lg: 'h-14 px-8 text-base',
}

/** Pill button styling, for links and buttons alike. */
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cn(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-colors duration-150 disabled:pointer-events-none disabled:bg-raised disabled:text-fg-soft disabled:shadow-none',
    variants[variant],
    sizes[size],
    extra,
  )

export const REPO = 'https://github.com/charlesms1246/buggy'
