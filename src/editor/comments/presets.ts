import { isBase } from '../../related/groups.ts'
import type { Origin } from '../../requests/format.ts'

// The quick requests: comments with a fixed text, which the user adds with
// one click and no typing. A preset is not a new kind of request: the item
// in the request file is a plain comment with `text`, thus the agent needs
// no new rule. Each text is a whole task that an agent can do with only the
// guide of the requests: it names the result, and where the guide has a form
// for it (a state as a value of a control, the address of a screen), it names
// that form. The functions are pure; the bubble gives them the origin of the
// element, the screen and the list of screens.

export type Preset = {
  // Unique in its list; the value of `data-quick-request`.
  key: string
  // The text of the button, two to four words.
  label: string
  // The comment that the agent gets.
  text: string
}

const rebuild: Preset = {
  key: 'rebuild',
  label: 'Rebuild with the library',
  text: 'Rebuild this element with parts of the library; keep its content.',
}

const duplicate: Preset = {
  key: 'duplicate',
  label: 'Duplicate',
  text: 'Duplicate this element, and put the copy after it.',
}

const standOutMore: Preset = {
  key: 'stand-out-more',
  label: 'Stand out more',
  text: 'Make this element stand out more on the screen. Stay inside the rules of the design skills, and use only the parts and the tokens of the library.',
}

const standOutLess: Preset = {
  key: 'stand-out-less',
  label: 'Stand out less',
  text: 'Make this element stand out less on the screen. Stay inside the rules of the design skills, and use only the parts and the tokens of the library.',
}

const shortenText: Preset = {
  key: 'shorten-text',
  label: 'Shorten the text',
  text: 'Shorten the text of this element; keep its meaning.',
}

const betterPart: Preset = {
  key: 'better-part',
  label: 'Use a better part',
  text: 'Replace this with the part of the library that fits its purpose better; keep its content.',
}

const nextState: Preset = {
  key: 'next-state',
  label: 'Add the next state',
  text: 'Show the screen after a person uses this control: make the control work, and add the state as a value of a control of the prototype (`useControl`), with the sample data that it needs.',
}

const errorState: Preset = {
  key: 'error-state',
  label: 'Add its error state',
  text: 'Add the state of the screen where this element shows an error (a wrong or a missing value), as a value of a control of the prototype (`useControl`). The message is at the element and says the cause and the fix.',
}

const choices: Preset = {
  key: 'choices',
  label: 'Make it a list of choices',
  text: 'Change this control to a control that offers its possible values as a list of choices (a select, radio buttons or checkboxes, as the design skills say for the count of the values). Keep its label.',
}

const useTokens: Preset = {
  key: 'use-tokens',
  label: 'Use tokens',
  text: 'Write each value of this element with a token of the library: the token that is equal to the value, else the nearest one. Name each change that a person can see.',
}

const simplifyPart: Preset = {
  key: 'simplify',
  label: 'Simplify',
  text: 'Remove what the task of the screen does not need in this part.',
}

// The quick requests of an element. An element that is not from the library
// gets the rebuild first, because that is its most likely task, and no
// "better part": the rebuild already chooses the part. `option`: the screen
// is an option, which has no states, thus no next state is drawn from it.
export function elementPresets(origin: Origin, option: boolean): Preset[] {
  return [
    ...(origin === 'library' ? [] : [rebuild]),
    duplicate,
    standOutMore,
    standOutLess,
    shortenText,
    ...(origin === 'library' ? [betterPart, choices, useTokens] : []),
    ...(option ? [] : [nextState, errorState]),
    simplifyPart,
  ]
}

type LinkScreen = { id: string; title: string; optionOf?: string; path?: string }

// One request for each screen that a control can link to: each screen but the
// current one and the options, because no screen links to an option. The
// label is the title of the screen, with its id when a second screen of the
// list has the same title. A screen of an app with its own router (`path`) has
// no `#/<id>`: the control goes to its address, in the way of that router.
export function linkPresets(screens: readonly LinkScreen[], currentId: string): Preset[] {
  const targets = screens.filter((screen) => screen.id !== currentId && screen.optionOf === undefined)
  return targets.map((screen) => {
    const twice = targets.some((other) => other !== screen && other.title === screen.title)
    return {
      key: `link:${screen.id}`,
      label: twice ? `${screen.title} (${screen.id})` : screen.title,
      text:
        screen.path === undefined
          ? `Link this control to the screen \`${screen.id}\`: \`href="#/${screen.id}"\`.`
          : `Link this control to the screen \`${screen.id}\`, the address \`${screen.path}\` of the app, as the app links its other pages.`,
    }
  })
}

// The states that a screen most often has, each as its own quick request:
// the user asks for one of them by a click, in place of the words "add a
// state for an empty list".
const stateKinds = [
  { key: 'empty', label: 'Add the empty state', what: 'with nothing to show yet (an empty list, no result)' },
  { key: 'loading', label: 'Add the loading state', what: 'during a wait (the content loads, or an action runs)' },
  { key: 'error', label: 'Add the error state', what: 'after an error that the system can know (the content did not load, a value is wrong)' },
] as const

// A width of this size or less is a phone.
const mobileWidth = 480

type PresetScreen = { id: string; width: number; optionOf?: string; path?: string }

// The quick requests of the whole screen. Only a base screen gets new states
// and work on a different width. `widths` are the widths of the options. A
// screen of an app with its own router (`path`) has no screen file: a new
// screen is a route, and `canvas check` does not read it.
export function screenPresets(screen: PresetScreen, widths: readonly number[]): Preset[] {
  const base = isBase(screen)
  const routed = screen.path !== undefined
  const others = [...new Set(widths)].filter((width) => width !== screen.width)
  return [
    ...(base
      ? [
          {
            key: 'missing-states',
            label: 'Add the missing states',
            text: 'Add the states that this screen can have and that no control shows yet (after an error, during a wait, with nothing to show, after an action), each as a value of a control of the prototype (`useControl`), with the sample data that it needs. Name each state that you do not add.',
          },
          ...stateKinds.map(({ key, label, what }) => ({
            key: `state-${key}`,
            label,
            text: `Add the state of this screen ${what}, as a value of a control of the prototype (\`useControl\`), with the sample data that it needs. If a control already shows this state, change that state.`,
          })),
          {
            key: 'next-screen',
            label: 'Draw the next screen',
            text: routed
              ? 'Draw the screen that a person reaches after this one, as a new route of the app, and link the control that leads to it. Name in your reply the entry (`{ id, title, path }`) that the option `screens` of the plugin needs for it.'
              : 'Draw the screen that a person reaches after this one, as a new screen file in the same flow, and link the control that leads to it.',
          },
          ...others.map((width) => ({
            key: `width-${width}`,
            label: width <= mobileWidth ? `Mobile width (${width} px)` : `Fit to ${width} px`,
            text: `Make this screen work at the width ${width} px too, ${routed ? 'at the same address' : 'in the same file'}.`,
          })),
        ]
      : []),
    {
      key: 'fix-deviations',
      label: 'Fix the deviations',
      text: `Fix the deviations of this screen from the design system: ${routed ? '' : `run \`canvas check -- ${screen.id}\` as AGENTS.md says, `}read the issues file of the screen, link each value to a token, and rebuild each element that is not from the library with parts of the library. Do not change what an edit or a comment of the user asked for. Name what cannot be fixed.`,
    },
    {
      key: 'design-check',
      label: 'Check the design',
      text: 'Check this screen against the design skills and fix what fails; name each change. Do not change what an edit or a comment of the user asked for.',
    },
    {
      key: 'simplify-screen',
      label: 'Simplify',
      text: 'Make this screen simpler: remove each step, field and element that the task does not need.',
    },
    {
      key: 'link-flow',
      label: 'Link the flow',
      text: 'Link the controls of this screen to the screens that they lead to; name each control whose target is not drawn.',
    },
  ]
}

// The quick requests of a group of elements: the requests that the list of
// each element has (by their key), in the sequence of the first list. Each
// text says "this element", and each element gets it as its own comment. No
// list gives none.
export function groupPresets(lists: readonly (readonly Preset[])[]): Preset[] {
  const [first, ...others] = lists
  if (first === undefined) return []
  return first.filter((preset) => others.every((list) => list.some((other) => other.key === preset.key)))
}

// The texts that each place of a group has as a comment (`texts`: the texts
// of the comments of each place): a quick request with such a text is done
// for the group. No place gives none.
export function sharedTexts(texts: readonly (readonly string[])[]): string[] {
  const [first, ...others] = texts
  if (first === undefined) return []
  return [...new Set(first)].filter((text) => others.every((list) => list.includes(text)))
}

// The keys of the presets whose text is already a comment of the place: the
// bubble shows them as done, thus a second click adds no second comment.
export function donePresets(presets: readonly Preset[], texts: readonly string[]): Set<string> {
  return new Set(presets.filter((preset) => texts.includes(preset.text)).map((preset) => preset.key))
}

// True for a key that opens the popup of a list (`select`): Space, F4, or Alt
// with an up or down arrow. A change after it is a choice in the popup, not a
// step of a closed list.
export function opensList(key: string, altKey: boolean): boolean {
  return key === ' ' || key === 'F4' || (altKey && (key === 'ArrowDown' || key === 'ArrowUp'))
}
