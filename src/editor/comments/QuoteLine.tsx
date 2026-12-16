import type { HTMLAttributes } from 'react'
import { cn } from '../ui/lib/utils.ts'

// The quote of a comment (`quoteText`): a muted line with a bar at its left,
// cut after `lines` lines. The bubble and the Changes list show it.
export function QuoteLine({ lines, className, ...rest }: { lines: 2 | 3; children: string } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        lines === 2 ? 'line-clamp-2' : 'line-clamp-3',
        'border-l-2 border-[color:var(--editor-line)] pl-1.5 text-[11px] break-words text-[color:var(--muted-foreground)]',
        className,
      )}
      {...rest}
    />
  )
}
