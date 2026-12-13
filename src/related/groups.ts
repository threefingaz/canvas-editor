// The groups of related screens: a screen with its options. The states of a
// screen are not here: they are values of its controls, not files. The canvas
// and the Project tab read the structure from here. The module takes the list
// as an argument and imports nothing, thus a test gives it plain objects.

// The fields of a screen that the groups read. An entry of
// `virtual:canvas-screens` has them.
export type RelatedScreen = {
  id: string
  flow: string
  optionOf?: string
}

// A base screen and the options that belong to it.
export type ScreenGroup<S extends RelatedScreen = RelatedScreen> = { screen: S; options: S[] }

// True for a screen that is not an option of a different one.
export function isBase(screen: Pick<RelatedScreen, 'optionOf'>): boolean {
  return screen.optionOf === undefined
}

// True for a screen that can have options. An option is a file next to the one
// of its base: an option has none of its own, and a screen of an app with its
// own router (`path`) has no file.
export function takesOptions(screen: Pick<RelatedScreen, 'optionOf'> & { path?: string }): boolean {
  return isBase(screen) && screen.path === undefined
}

// The options of the screen `baseId`, in the order of the list: the screens
// that go with it when it moves or goes to the trash.
export function optionsOf<S extends RelatedScreen>(screens: readonly S[], baseId: string): S[] {
  return screens.filter((screen) => screen.optionOf === baseId)
}

// The count of the options of each screen that has options, in one pass of
// the list; a screen with no options is not in the map.
export function optionTotals(screens: readonly RelatedScreen[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const screen of screens) {
    if (screen.optionOf !== undefined) totals.set(screen.optionOf, (totals.get(screen.optionOf) ?? 0) + 1)
  }
  return totals
}

// The screen that `screen` belongs to, or null when it starts a group of its
// own. The list of `screenList` keeps each relation in the rules (an option
// of a base in the same flow); a relation that breaks them here (a base that
// is not in the list, a chain) makes the screen a group of its own, thus each
// screen of the list has one place.
export function parentOf<S extends RelatedScreen>(screen: S, byId: ReadonlyMap<string, S>): S | null {
  if (screen.optionOf === undefined) return null
  const base = byId.get(screen.optionOf)
  return !base || base === screen || base.flow !== screen.flow || base.optionOf !== undefined ? null : base
}

// One group for each base screen, in the order of the list; the options keep
// the order of the list too. A screen whose relation cannot be placed (see
// `parentOf`) is a group of its own, at its place in the list.
export function screenGroups<S extends RelatedScreen>(screens: readonly S[]): ScreenGroup<S>[] {
  const byId = new Map(screens.map((screen) => [screen.id, screen]))
  const groups = new Map<S, ScreenGroup<S>>()
  for (const screen of screens) {
    if (!parentOf(screen, byId)) groups.set(screen, { screen, options: [] })
  }
  for (const screen of screens) {
    const parent = parentOf(screen, byId)
    if (parent) groups.get(parent)!.options.push(screen)
  }
  return [...groups.values()]
}
