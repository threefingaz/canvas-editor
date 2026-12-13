// The address of a screen in a link: `#/<screen id>`, for example
// `<Button href="#/onboarding/workspace">`. The same address works in the
// prototype and in a frame of the canvas with Preview on.
//
// The runtime, the editor and the tools import this module, thus it has no
// imports and reads no DOM.

// The start of each screen address. Alone it is the address of the list
// of the screens of the prototype.
export const screenPrefix = '#/'

// Reads the id from a screen address: the rest after `#/`, decoded, with no
// slash at the end. The slashes go out after the decoding, thus an encoded
// slash at the end (`%2F`) goes out as a plain one does. Other characters stay:
// `#/%20` gives the id ` `, which no screen has. Gives null for a text that is
// not a screen address. An escape that cannot be decoded gives the raw text,
// which no screen has; it does not throw.
function addressId(href: string): string | null {
  if (!href.startsWith(screenPrefix)) return null
  const raw = href.slice(screenPrefix.length)
  let id = raw
  try {
    id = decodeURIComponent(raw)
  } catch {
    // The raw text.
  }
  return id.replace(/\/+$/, '')
}

// Reads the id of the screen from the hash of the address. Gives null for the
// list of the screens (``, `#`, `#/`) and for a hash that is not a screen
// address (`#top`).
export function screenIdFromHash(hash: string): string | null {
  const id = addressId(hash)
  return id ? id : null
}

// Gives the address of a screen: `onboarding/welcome` gives
// `#/onboarding/welcome`. Each part of the path is encoded, thus
// `screenIdFromHash` gives the id back.
export function screenHash(id: string): string {
  return screenPrefix + id.split('/').map(encodeURIComponent).join('/')
}

export type LinkTarget =
  | { kind: 'screen'; id: string }
  | { kind: 'unknown-screen'; id: string }
  // An address that is not a screen address: no address, `#`, `#top`, `#/`
  // (the list of the screens), a web address, `mailto:`.
  | { kind: 'other' }

// Gives the target of a link address, with the ids of the list of screens.
export function linkTarget(href: string | null, ids: readonly string[]): LinkTarget {
  const id = href === null ? null : addressId(href)
  if (!id) return { kind: 'other' }
  return ids.includes(id) ? { kind: 'screen', id } : { kind: 'unknown-screen', id }
}
