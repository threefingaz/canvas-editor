import { TrashIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { screens } from 'virtual:canvas-screens'
import { optionsOf } from '../../related/groups.ts'
import type { Reply, Target } from '../../requests/format.ts'
import { stateLabel } from '../../runtime/state.ts'
import { openPin } from '../comments/bubble-store.ts'
import { lostPin, pinOfComment, screenPin } from '../comments/pins.ts'
import { pinsSourceOf, useFramePins } from '../comments/use-pins.ts'
import { QuoteLine } from '../comments/QuoteLine.tsx'
import { frameEntryOf, homeFrame } from '../canvas/frame-controls.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { framePages, screenControls, shownFrames } from '../canvas/frame-stores.ts'
import { mutedDiscard } from '../discard.ts'
import { staleKeep } from '../edits/keep.ts'
import { atPlace, isLive, isPlaced, locOf, type Item } from '../edits/model.ts'
import { edits, useScreenEdits } from '../edits/store.ts'
import { quoteText, replyText, summaryOf, waitsText } from '../edits/summary.ts'
import { useSelectionList } from '../selection/store.ts'
import { PanelIconButton } from '../ui'
import { cn } from '../ui/lib/utils.ts'
import { ListHeader } from './ListHeader.tsx'
import { selectPlace } from './select-place.ts'

// The list of the edits of a screen, in the sequence the user made them. Each
// item has the tag name of its element, a summary of the change, the reply of
// the agent when it has one, and a button that discards it. A click on an
// item selects its element when the element is visible in the frame: an
// element that a remove edit hides cannot be selected; its discard button
// brings it back. An item that was made in a combination of the controls that
// is not the default one names it. The items of each selected element of the
// screen are marked. A stale item (the element is no longer at its place in the
// code, and no other element matches it, see `anchor`) has a warning and no
// preview; it cannot be selected, only discarded. A request for options shows
// its note. A comment shows its text; a click on it selects its element when
// the frame shows it and opens the bubble of its pin on the canvas
// (`CommentBubble.tsx`), where its text changes. A click that selects an
// element moves the canvas to it when it is not in the view (`onReveal`); a
// comment on the screen and a lost comment move the canvas to the title row
// of the frame (`onShowTitle`), where their bubble opens.
// A comment on the screen has no element: its item has the name "Screen". A
// click on a `keep` item moves the canvas to the frame of its option; a `keep`
// whose option is not an option of the screen in the list (the file is gone)
// has a warning and can only be discarded.

type ChangesProps = {
  // The listed frame: the list has the edits of its screen.
  frameId: string
  // The current frame document of the screen; null when it has none.
  document: Document | null
  // Shown when the screen has no edits.
  empty: string
  // Moves the canvas to the frame of a screen.
  onShowScreen: (id: string) => void
  // Lists a frame and moves the canvas to it.
  onOpenFrame: (id: string) => void
  // Moves the canvas to the title row of the frame of a screen when it is
  // not in the view: the bubble of a pin of the row opens there.
  onShowTitle: (id: string) => void
  // Moves the canvas to the selected element when it is not in the view: a
  // click on an item selected it.
  onReveal: () => void
}

// The reply of the agent on an item.
function ReplyLine({ reply }: { reply: Reply }) {
  return (
    <span className="text-[11px] text-[color:var(--attention)]" data-change-reply={reply.status}>
      {replyText[reply.status]}: {reply.text}
    </span>
  )
}

// The place of the element of an item for the title, or "Screen" for a
// comment on the screen.
function placeOf(target: Target | null): string {
  return target ? `${target.tag}, line ${target.line}` : 'Screen'
}

type ItemButtonProps = {
  item: Item
  title: string
  clickable: boolean
  onClick: () => void
  // The text of a comment, below the summary.
  comment?: string
  // The warning of an item that is out of date; with none, the one of a stale
  // item or of an item that waits.
  warning?: string
}

// The warning of a stale item, and of a `keep` item whose option is gone.
const staleText = 'Not found in the code. The element changed or is gone; no preview.'
const goneText = 'The option is gone from the list of screens. It can only be discarded.'

// The closed form of an item: the name of its element, the summary of the
// change, the quote and the text of a comment, the stale warning and the reply
// of the agent.

function ItemButton({ item, title, clickable, onClick, comment, warning }: ItemButtonProps) {
  const { edit } = item
  const shown = warning ?? (item.stale ? staleText : item.waits ? waitsText : undefined)
  const quote = quoteText(edit)
  return (
    <button
      type="button"
      className={cn(
        'flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md border-0 bg-transparent px-1.5 py-1 text-left text-xs text-inherit',
        clickable ? 'cursor-pointer hover:bg-[color:var(--muted)]' : 'cursor-default',
      )}
      title={title}
      onClick={onClick}
    >
      <span className="flex w-full min-w-0 items-baseline gap-2">
        <span className="shrink-0 font-medium">{edit.target ? edit.target.tag : 'Screen'}</span>
        <span className="min-w-0 truncate text-[color:var(--muted-foreground)]" data-change-summary="">
          {summaryOf(edit)}
        </span>
      </span>
      {edit.controls && (
        <span className="w-full truncate text-[11px] text-[color:var(--muted-foreground)]" data-change-controls="">
          {stateLabel(edit.controls)}
        </span>
      )}
      {quote !== null && (
        <QuoteLine lines={2} className="w-full" data-change-quote="">
          {quote}
        </QuoteLine>
      )}
      {comment !== undefined && (
        <span className="line-clamp-3 w-full break-words whitespace-pre-wrap" data-change-comment="">
          {comment}
        </span>
      )}
      {shown !== undefined && (
        <span className="flex items-start gap-1 text-[11px] text-[color:var(--attention)]" data-change-stale="">
          <WarningCircleIcon className="mt-px size-3.5 shrink-0" aria-hidden />
          {shown}
        </span>
      )}
      {edit.reply && <ReplyLine reply={edit.reply} />}
    </button>
  )
}

type CommentItemProps = {
  item: Item
  text: string
  // Opens the bubble of the pin of the comment.
  onOpen: () => void
}

// A comment: a click opens the bubble of its pin on the canvas, where its
// text changes.
function CommentItem({ item, text, onOpen }: CommentItemProps) {
  const { edit } = item
  const quote = quoteText(edit)
  const title = `${placeOf(edit.target)}: ${summaryOf(edit)}: ${quote === null ? '' : `${quote} `}${text}. Click to open its pin.`
  return <ItemButton item={item} title={title} clickable onClick={onOpen} comment={text} />
}

type EditItemProps = {
  frameId: string
  item: Item
  document: Document | null
  onReveal: () => void
}

// An edit with a preview, or a request for options: a click selects its
// element when it is visible. A request for options shows its full note below
// the summary. An item takes no click with no frame document, and a removal
// whose preview hides its element neither.
function EditItem({ frameId, item, document, onReveal }: EditItemProps) {
  const { edit } = item
  const hidden = edit.change.kind === 'remove' && isLive(item)
  const clickable = isPlaced(edit) && atPlace(item) && document !== null && !hidden
  const select = () => {
    if (document && clickable && selectPlace(frameId, document, locOf(edit.target))) onReveal()
  }
  const note = edit.change.kind === 'options' && edit.change.note !== '' ? edit.change.note : undefined
  const title = `${placeOf(edit.target)}: ${summaryOf(edit)}`
  return <ItemButton item={item} title={title} clickable={clickable} onClick={select} comment={note} />
}

type KeepItemProps = {
  screenId: string
  item: Item
  onShowScreen: (id: string) => void
}

// A request to keep an option: a click shows the frame of the option. With
// an option that is gone, the item has a warning and does nothing.
function KeepItem({ screenId, item, onShowScreen }: KeepItemProps) {
  const { change } = item.edit
  const options = optionsOf(screens, screenId).map((entry) => entry.id)
  const stale = staleKeep(item.edit, options)
  const title = stale ? `${summaryOf(item.edit)}: ${goneText}` : `${summaryOf(item.edit)}: click to show the option`
  return (
    <ItemButton
      item={item}
      title={title}
      clickable={!stale}
      onClick={() => !stale && change.kind === 'keep' && onShowScreen(change.option)}
      warning={stale ? goneText : undefined}
    />
  )
}

export function Changes({ frameId, document, empty, onShowScreen, onOpenFrame, onShowTitle, onReveal }: ChangesProps) {
  const screenId = screenIdOf(frameId)
  const items = useScreenEdits(screenId)
  const selected = useSelectionList()
  // The pins of the screen, as the canvas has them: a click on a comment opens
  // the bubble of its pin. Only null or not null counts for the rectangle.
  const screen = frameEntryOf(screens, frameId)
  const pins = useFramePins(frameId, screen ? pinsSourceOf(screen, document) : document, true)
  // The places of the selected elements of this screen: one, or those of a
  // group, which can have elements of other screens too.
  const selectedLocs = new Set(selected.filter((entry) => entry.screenId === frameId).map((entry) => entry.loc))

  // A comment on an element that the frame shows selects the element first
  // (a new element closes an open bubble), then the bubble opens. The pins of
  // the title row (the screen, the lost comments) show the title row first.
  //
  // A comment of a different combination is in the frame of that one, when the
  // canvas has it: the row lists that frame and opens the pin there.
  const openComment = (item: Item) => {
    const home = homeFrame(item.edit, screenId, shownFrames.get(), framePages.get(screenId), screenControls.get().get(screenId))
    if (home !== frameId) {
      onOpenFrame(home)
      openPin(home, pinOfComment(null, item))
      return
    }
    const pin = pinOfComment(pins, item)
    if (pin.key === screenPin || pin.key === lostPin) onShowTitle(frameId)
    else if (document && selectPlace(frameId, document, pin.key)) onReveal()
    openPin(frameId, pin)
  }

  return (
    <section className="flex flex-col" data-changes={frameId}>
      <ListHeader title="Changes" name="changes" count={items.length} />
      {items.length === 0 ? (
        <p className="m-0 px-3 pb-3 text-xs text-[color:var(--muted-foreground)]">{empty}</p>
      ) : (
        <ul className="m-0 list-none p-0 pb-2">
          {items.map((item) => {
            const { edit } = item
            const mine = isPlaced(edit) && atPlace(item) && selectedLocs.has(locOf(edit.target))
            return (
              <li
                key={edit.id}
                className={cn('group flex items-start gap-1 px-1.5', mine && 'bg-[color:var(--muted)] shadow-[inset_2px_0_0_var(--accent)]')}
                data-change={edit.id}
                data-change-mine={mine ? '' : undefined}
              >
                {edit.change.kind === 'comment' ? (
                  <CommentItem item={item} text={edit.change.text} onOpen={() => openComment(item)} />
                ) : edit.change.kind === 'keep' ? (
                  <KeepItem screenId={screenId} item={item} onShowScreen={onShowScreen} />
                ) : (
                  <EditItem frameId={frameId} item={item} document={document} onReveal={onReveal} />
                )}
                <span className="shrink-0" data-change-discard="">
                  <PanelIconButton
                    label="Discard the change"
                    className={mutedDiscard}
                    onClick={() => edits.discard(screenId, edit.id)}
                  >
                    <TrashIcon />
                  </PanelIconButton>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
