// "Copy for the agent" on the panel of the page of the prototype, in the dev
// server only: the counts of the open changes of all screens
// (`GET /__canvas/requests`), the copy of the one sentence, and what the
// button says. It has the texts of the button of the canvas
// (`copy-texts.ts`), thus the two places say the same. The panel loads it
// inside a literal `if (import.meta.env.DEV)`, thus a build has none of it.

import { failedPrefix, type CopyState } from '../../editor/copy-state.ts'
import { appSentence } from '../../editor/requests/agent-sentence.ts'
import type { Fetch } from '../../editor/requests/client.ts'
import { copyButtonTexts, copySaid, copyStatus } from '../../editor/requests/copy-texts.ts'
import { requestsAddress, type RequestCounts } from '../../requests/api.ts'

// What the button shows. `title`: its tooltip; `label`: its accessible name;
// `count` and `replied`: the badges, none while the counts are not known;
// `off`: no change to apply (as on the canvas, the button is off then);
// `said`: the text of the short tooltip above the button for a result of a
// copy (the button keeps its size: only its icon changes); `status`: what a
// screen reader announces; `failed`: after a refused copy, the text and the
// sentence of the popover at the button, which the person selects to give it
// by hand.
export type CopyAction = {
  title: string
  label: string
  count?: number
  replied?: number
  off: boolean
  said: string | null
  status: string
  failed: { text: string; sentence: string } | null
}

// The icon of the button in each state of the copy: the paths on a box of 24
// by 24, as the icons of the panel (`panel.ts`).
export const copyIcons: Record<CopyState, string> = {
  idle: 'M9 4h6v3H9zM9 5.5H6V20h12V5.5h-3M9 12h6M9 16h4',
  copied: 'M5 12.5l4.5 4.5L19 7.5',
  failed: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18M12 8v5M12 16.5h.01',
}

export function copyAction(counts: RequestCounts | null, copy: CopyState): CopyAction {
  const common = {
    ...copyButtonTexts(counts, copy, appSentence),
    // "Copied" alone: a tooltip has no room for the long text of the canvas.
    said: copySaid(copy),
    status: copyStatus(copy, appSentence),
    failed: copy === 'failed' ? { text: failedPrefix, sentence: appSentence } : null,
  }
  if (counts === null) return { off: false, ...common }
  return {
    count: counts.changes,
    ...(counts.replied > 0 ? { replied: counts.replied } : {}),
    off: counts.changes === 0,
    ...common,
  }
}

function isCounts(value: unknown): value is RequestCounts {
  const counts = value as Partial<RequestCounts> | null
  return typeof counts?.changes === 'number' && typeof counts.replied === 'number'
}

// The counts of the open changes of all screens; null when the dev server
// does not give them (the button then shows no count and still copies).
export async function loadCounts(fetch: Fetch): Promise<RequestCounts | null> {
  try {
    const response = await fetch(requestsAddress, { cache: 'no-store' })
    if (!response.ok) return null
    const counts: unknown = await response.json()
    return isCounts(counts) ? counts : null
  } catch {
    return null
  }
}
