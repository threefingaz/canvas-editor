// The classes of the trash button of a discard, in the bubble of a comment and
// in the Changes list: muted until the pointer is on its row (the nearest
// `group`) or the button has the focus, because a discard deletes the item.
export const mutedDiscard =
  'text-[color:var(--muted-foreground)] group-hover:text-[color:var(--foreground)] focus-visible:text-[color:var(--foreground)]'
