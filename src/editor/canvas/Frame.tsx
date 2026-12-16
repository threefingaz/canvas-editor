import {
  ArrowSquareOutIcon,
  ChatCircleTextIcon,
  CheckCircleIcon,
  CheckIcon,
  CornersInIcon,
  CornersOutIcon,
  LinkBreakIcon,
  SquaresFourIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { takesOptions } from '../../related/groups.ts'
import { frameMark, readyAttribute } from '../../runtime/marks.ts'
import { addressOf } from '../../runtime/route.ts'
import { deviationCount } from '../../requests/format.ts'
import { counted } from '../../words.ts'
import { bubble, openPin } from '../comments/bubble-store.ts'
import { PinButton } from '../comments/Pins.tsx'
import { pinsSourceOf, useFramePins, type PinsSource } from '../comments/use-pins.ts'
import { keepView, type KeepState } from '../edits/keep.ts'
import { optionsAsked } from '../edits/model.ts'
import { edits, useScreenEdits } from '../edits/store.ts'
import { addsToSelection, controlClick, pendingAfter } from '../focus.ts'
import { frameWindowOf } from '../frame-window.ts'
import { useStableCallback } from '../hooks.ts'
import { keepEdit } from '../inspector/edit.ts'
import type { TabEvent } from '../inspector/tabs.ts'
import { useIssues } from '../issues/collect.ts'
import { useScreenIssues } from '../issues/store.ts'
import { usePreview } from '../preview/use-preview.ts'
import { ScreenMenu } from '../screens/ScreenMenu.tsx'
import { moveDrag } from '../selection/drag-store.ts'
import { toFramePoint } from '../selection/geometry.ts'
import { marquee } from '../selection/marquee-store.ts'
import { cn } from '../ui/lib/utils.ts'
import { frameShadow } from './edge.ts'
import type { FrameEntry } from './frame-controls.ts'
import { framePartsOf } from './frame-id.ts'
import { enterFrame, freeHome, holdHome, leftHome, loadAddress } from './frame-place.ts'
import { onFrameReload } from './frame-reload.ts'
import { framePages, screenControls } from './frame-stores.ts'
import { defaultFrameHeight, shownRect, type FrameBox } from './layout.ts'
import { cropClip, partLoc, partSwitch, wholeShown } from './part.ts'
import { frameTitle, markText, markWidth, pinsWidth, presentParts, titleParts } from './title.ts'
import { useMeasureRects } from './use-screen-rects.ts'
import type { Point } from './viewport.ts'
import { watchControls, watchPage } from './watch-controls.ts'
import { watchHeight } from './watch-height.ts'

// One frame of a screen on the canvas: its title above, and an iframe with the
// app at the address of the screen, in the combination of the frame
// (`addressOf`, with the mark of a frame: the app then shows no panel). It
// loads again after a change of a file of the app (`onFrameReload`). Each
// frame reports the controls that the screen declares in its combination
// (`watchControls`). The height follows the content of the frame document
// (`watchHeight`): it is measured at the least height of the layout on load, on
// a size change of the root, and on a change of the frame document.
//
// A transparent layer covers the iframe, thus the canvas gets the pointer and
// the wheel, and a click does not operate the screen: a link does not
// navigate. The layer gives the pointer position in frame coordinates, for
// the selection. With the Preview switch on (`operate.ts`) the pointer goes
// through the layer, and the app works in the frame; when the switch turns
// off, a frame that went to a different address loads its own again.
// The frame keeps the preview of the edits of its screen in its document
// (`usePreview`), and reads the Issues list of the screen from it
// (`useIssues`).
//
// The edge and the rings: a thin edge around the frame keeps one width on
// the screen, and the marks (a kept option, a frame that the editor moved the
// view to, the frame that the Changes tab shows) are rings at a distance from
// it (`frameShadow`).
//
// The title row: the main frame has the title of the screen, and a frame of a
// different combination has that combination (`frameTitle`). Only an option
// has a mark before its title ("Option 1"); a frame with options says how
// many it has. A relation that breaks a rule of the list (`relationError`)
// has a mark with its cause, and so has a marker of a part that breaks a
// rule (`partError`). The count of issues is next to the title. A
// click on the title or on the count shows the Changes tab of the screen in
// the inspector (`tabAfter`); a double click on the title fits the frame
// with its title in the view. The parts of the title that do not fit the
// width of the frame on the screen go out (`titleParts`).
//
// The pins of the comments on the screen and of the lost comments (`pinsOf`)
// are in the title row, after the count of issues; a child reads the edits
// of the screen for them, as the count of issues reads the Issues list. A
// click on one of them opens the bubble with its comments and the Changes
// tab of the screen. The open requests for options of the screen are a mark
// after the pins ("Options asked: 3", `optionsAsked`; not with the Preview
// switch on), from a child that reads the edits of the screen; a click on it
// shows the Changes tab of the screen.
//
// The actions: the button "Comment on the screen" opens the bubble for a new
// comment on the screen, and the button "Ask for options" (not in the title
// of an option) opens the options panel of the screen; neither is there with
// the Preview switch on. A link opens the screen in the prototype, at the
// combination of the frame, in a new tab. The title of an option has the button "Keep
// this option" (`keepBase`), off with the reason of `keepState`; while the
// base has an open `keep` of the option, the button says so and the frame
// has a mark. The last part of the row is the menu of the screen actions
// (`ScreenMenu`: the frames of the screen, rename, title, flow, move in the
// row, delete); it is the last action to go out, and there is none with the
// Preview switch on.
//
// The part: an option of one element (`part` of its entry) shows cropped to
// its block (`part.ts`). The box of the frame is still the box of its
// iframe, and `box.crop` is the part of it that shows: the title row and the
// edge are at the crop (`shownRect`), and the iframe with its overlay is
// clipped to it (`cropClip`), thus the pointer reaches the frame only there.
// The overlay keeps the corner and the size of the iframe, thus a point of
// the pointer is a point of the frame document as in a whole frame. The
// title row of such an option has a switch, "Show the whole screen" and
// "Show the block only" (`wholeShown`, by screen, not saved); with the
// Preview switch on the crop and the switch stay.
//
// The measure: a child that renders nothing measures the targets of the
// edits of the screen for the pins and the marks of the canvas
// (`useMeasureRects`), and the block of a part. The frame reads the edits only
// in these children, and the frame of an option reads the edits of its base,
// thus an edit renders only the children of its screen and the frames of the
// options of that screen again.
//
// The children of the frame that do not draw with the scale (`IssueCount`,
// `FramePreview`, `MeasureRects`, `TitlePins`, `AskedMark` and the menu of
// the screen actions) are memoized and get handlers that keep their identity,
// thus a zoom renders the title row and none of them.

// The button "Keep this option": its state (`keepState`) and the action that
// adds the `keep` item to the edits of the base.
type KeepControl = { state: KeepState; onKeep: () => void }

// The base of an option: its id and the width of its frame, for the `keep`
// item.
export type KeepBase = { id: string; width: number }

type FrameProps = {
  box: FrameBox<FrameEntry>
  // The base of the app, for the addresses.
  base: string
  // The ids of the list of screens: the Issues list reads the links with them.
  screenIds: readonly string[]
  // Tells for an address of a frame which places of the app are a different
  // screen (`elsewhereOf`). The list comes from `App.tsx`: a module that
  // imports it is refreshed at each change of it, and the effects here own the
  // readings of the frame.
  elsewhereAt: (address: string) => (place: Pick<Location, 'pathname' | 'search' | 'hash'>) => boolean
  // The scale of the canvas; the title keeps its size on the screen.
  scale: number
  onHeight: (id: string, height: number) => void
  // Called on each load of the frame document. An edit of the screen file
  // reloads the frame, thus the document is new each time.
  onLoad: (id: string, document: Document) => void
  // The pointer moves above the frame (a point) or leaves it (null).
  onHover: (id: string, point: Point | null) => void
  // A click on the frame. `add`: with Shift, Ctrl or Cmd, which adds the
  // element to the selection or takes it out.
  onPick: (id: string, point: Point, add: boolean) => void
  // A click on the title of the frame, on its count of issues, on the mark of
  // the asked options or on a pin of its title row.
  onTitle: (id: string, event: Exclude<TabEvent, 'pick'>) => void
  // A double click on the title: the view fits the frame with its title.
  onTitleFit: (id: string) => void
  // The editor moved the view to the frame: a mark around it.
  marked: boolean
  // The Changes tab of the inspector shows this screen: a ring around it.
  listed: boolean
  // The count of the options of this screen (`optionsOf`).
  optionCount: number
  // The base of this screen when it is an option, for the button "Keep this
  // option" and the mark of a kept option; null for a screen that is not an
  // option.
  keepBase: KeepBase | null
  // The Preview switch is on: no button "Keep this option".
  operating: boolean
  // The markers of the canvas show: the measure of the frame reads them.
  markers: boolean
}

// Memoized: the props of a frame keep their identity across the renders of
// the editor (`useStableCallback` in `App.tsx`), thus a pan renders no frame,
// and a zoom renders them for the new `scale` of their title rows.
export const Frame = memo(FrameView)

function FrameView({
  box,
  base,
  screenIds,
  elsewhereAt,
  scale,
  onHeight,
  onLoad,
  onHover,
  onPick,
  onTitle,
  onTitleFit,
  marked,
  listed,
  optionCount,
  keepBase,
  operating,
  markers,
}: FrameProps) {
  const { screen } = box
  const address = addressOf({ id: screen.screenId, path: screen.path }, { base, state: screen.state, frame: true })
  const iframeRef = useRef<HTMLIFrameElement>(null)
  // A click with Ctrl on macOS: a context menu at the press, picked at its
  // release (`pendingAfter`). The release of a press that started a rectangle
  // goes to the pointer capture of the canvas, not to this frame: thus each
  // new press, on the window, a blur of the window and Escape end the press.
  // This Escape only ends the press, with no action and no prevented
  // default: the one Escape of the editor (`App.tsx`) does the rest.
  const controlPick = useRef<Point | null>(null)
  useEffect(() => {
    const step = (type: 'press' | 'cancel') => () => {
      controlPick.current = pendingAfter(controlPick.current, { type }).pending
    }
    const press = step('press')
    const cancel = step('cancel')
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel()
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', key, true)
    }
  }, [])
  // The edits of the base of an option; a screen that is not an option reads
  // no list.
  const baseEdits = useScreenEdits(keepBase?.id ?? null)
  const { state: keepNow, kept } = keepView(screen.screenId, keepBase ? baseEdits : null, operating)
  const keep: KeepControl | null =
    keepBase && keepNow
      ? { state: keepNow, onKeep: () => edits.apply(keepBase.id, keepEdit(keepBase.width, screen.screenId)) }
      : null
  // Stops the watch of the current frame document.
  const stop = useRef<(() => void) | null>(null)
  // True after a load of the iframe gave a document with its window.
  const loaded = useRef(false)
  // The current frame document; a reload gives a new one.
  const [frameDocument, setFrameDocument] = useState<Document | null>(null)
  // A screen file with an error has no iframe and no document. After the
  // error the last document stays until the new iframe loads; it has no
  // window, and each reader of a frame checks the window.
  const failed = Boolean(screen.error)
  const liveDocument = failed ? null : frameDocument
  useIssues(screen, liveDocument, screenIds)

  // The watch of the frame lives longer than one render; it calls the latest
  // `onHeight`.
  const heightCallback = useRef(onHeight)
  useLayoutEffect(() => {
    heightCallback.current = onHeight
  })

  // True while the frame loads its own address: from the first load, and after
  // `loadOwn`.
  const asked = useRef(true)
  const loadOwn = () => {
    const frameWindow = iframeRef.current?.contentWindow
    if (!frameWindow) return
    asked.current = true
    loadAddress(frameWindow.location, address)
  }
  // After a change of the code. With Preview on the person works in the app:
  // the page loads again where it is, also at a different screen. A page of a
  // different origin has no code of the app.
  const onChanged = useStableCallback(() => {
    if (!operating || asked.current) loadOwn()
    else iframeRef.current?.contentDocument?.location.reload()
  })
  useEffect(
    () =>
      onFrameReload({
        screenId: screen.screenId,
        shown: () => iframeRef.current?.contentDocument?.documentElement.getAttribute(readyAttribute) ?? null,
        reload: onChanged,
      }),
    [screen.screenId, onChanged],
  )

  // With Preview off the frame shows its screen: one that the person took to a
  // different address goes back.
  useEffect(() => {
    if (!liveDocument) return
    if (operating) {
      holdHome(liveDocument)
      return
    }
    // No document: the page of a different origin.
    const shown = iframeRef.current?.contentDocument ?? null
    if (!asked.current && (shown === null || leftHome(shown))) loadOwn()
    else if (!leftHome(liveDocument)) freeHome(liveDocument)
    // Only a change of the switch.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [operating])

  // What the page shows now, also with Preview on. A new document says it
  // again.
  const frameId = screen.id
  useEffect(() => {
    if (liveDocument === null) return
    const stopPage = watchPage(liveDocument, framePartsOf(frameId).screenId, (page) => framePages.set(frameId, page))
    return () => {
      stopPage()
      framePages.drop(frameId)
    }
  }, [liveDocument, frameId])

  useEffect(() => {
    if (liveDocument === null || operating) return
    const { screenId, state } = framePartsOf(frameId)
    return watchControls(liveDocument, screenId, (controls) => screenControls.report(screenId, state, controls))
  }, [liveDocument, operating, frameId])

  // The layer has the size and the place of the iframe on the screen.
  const framePoint = (event: MouseEvent<HTMLDivElement>) =>
    toFramePoint({ x: event.clientX, y: event.clientY }, event.currentTarget.getBoundingClientRect(), scale)

  // A screen file with an error has no iframe: the watch of its last document
  // stops.
  useEffect(() => {
    if (!failed) return
    stop.current?.()
    stop.current = null
  }, [failed])

  const attach = (iframe: HTMLIFrameElement) => {
    stop.current?.()
    stop.current = null
    const document = iframe.contentDocument
    const view = frameWindowOf(document)
    if (!document || !view) return
    loaded.current = true
    // A hot update of this module attaches the same document again.
    if (document !== frameDocument) {
      enterFrame(document, { operating, asked: asked.current, last: frameDocument, elsewhere: elsewhereAt(address) })
      asked.current = false
    }

    const height = watchHeight(iframe, document, view, defaultFrameHeight, (next) => heightCallback.current(screen.id, next))
    stop.current = height.stop

    height.measure()
    setFrameDocument(document)
    onLoad(screen.id, document)
  }

  // The iframe, and true after its first load. A hot update of this module
  // runs the effects again with the iframe in place: the cleanup stops the
  // watch, and the iframe loads nothing new, thus the effect starts the
  // watch of its document again. The first mount waits for the load.
  const latestAttach = useRef(attach)
  useLayoutEffect(() => {
    latestAttach.current = attach
  })
  useEffect(() => {
    const iframe = iframeRef.current
    if (iframe && loaded.current && stop.current === null) latestAttach.current(iframe)
    return () => {
      stop.current?.()
      stop.current = null
    }
  }, [])

  return (
    <Placed
      box={box}
      base={base}
      width={screen.width}
      scale={scale}
      marked={marked}
      listed={listed}
      optionCount={optionCount}
      keep={keep}
      kept={kept}
      pinsSource={pinsSourceOf(screen, liveDocument)}
      operating={operating}
      onTitle={(event) => onTitle(screen.id, event)}
      onTitleFit={() => onTitleFit(screen.id)}
    >
      <FramePreview frameId={screen.id} width={screen.width} document={liveDocument} />
      {screen.error ? (
        <div
          role="alert"
          className="size-full overflow-auto border border-[color:var(--destructive)] bg-[color:var(--background)] p-6 text-sm"
          data-frame-error=""
          data-canvas-scroll=""
        >
          <strong className="text-[color:var(--destructive)]">The screen file cannot be read</strong>
          <pre className="mt-3 font-mono text-xs whitespace-pre-wrap">{screen.error}</pre>
        </div>
      ) : (
        <>
          {/* The measure sets the height (`measureHeight`); it starts at the
              least height. */}
          <MeasureRects
            screenId={screen.id}
            document={liveDocument}
            enabled={!operating}
            links={screen.links}
            part={partLoc(screen)}
            markers={markers}
          />
          <iframe
            ref={iframeRef}
            className="block w-full border-0 bg-white"
            style={{ height: defaultFrameHeight }}
            onLoad={(event) => attach(event.currentTarget)}
            src={address}
            {...{ [frameMark]: '' }}
            tabIndex={operating ? 0 : -1}
            title={screen.title}
          />
          <div
            className={cn(
              'absolute inset-0 data-[drag-cursor=grab]:cursor-grab data-[drag-cursor=grabbing]:cursor-grabbing',
              operating && 'pointer-events-none',
            )}
            data-frame-overlay={screen.id}
            onPointerMove={(event) => onHover(screen.id, framePoint(event))}
            onPointerLeave={() => onHover(screen.id, null)}
            onClick={(event) => event.button === 0 && onPick(screen.id, framePoint(event), addsToSelection(event))}
            onContextMenu={(event) => {
              // macOS gives a click with Ctrl as a context menu and no click.
              if (!controlClick(event)) return
              event.preventDefault()
              controlPick.current = pendingAfter(controlPick.current, { type: 'menu', point: framePoint(event), control: true }).pending
            }}
            onPointerCancel={() => {
              controlPick.current = pendingAfter(controlPick.current, { type: 'cancel' }).pending
            }}
            onPointerUp={(event) => {
              const { pending, click } = pendingAfter(controlPick.current, { type: event.button === 0 ? 'release' : 'cancel' })
              controlPick.current = pending
              // The release of a drag of the selected element (its listeners
              // on the overlay run first) or of a rectangle picks nothing.
              const dragged = moveDrag.get().drag
              if (click === null || (dragged.kind === 'idle' && dragged.guard) || marquee.guarded()) return
              onPick(screen.id, click, true)
            }}
          />
        </>
      )}
    </Placed>
  )
}

type PlacedProps = {
  // The box of the frame, with its entry (`box.screen`), which the title row
  // names.
  box: FrameBox<FrameEntry>
  base: string
  width: number
  scale: number
  marked: boolean
  listed: boolean
  optionCount: number
  keep: KeepControl | null
  kept: boolean
  // The document of the frame for the pins of the title row, or 'error'.
  pinsSource: PinsSource
  // The Preview switch is on: no pin.
  operating: boolean
  onTitle: (event: Exclude<TabEvent, 'pick'>) => void
  onTitleFit: () => void
  children: ReactNode
}

// The box of a frame in world coordinates, with the title above it.
function Placed({
  box,
  base,
  width,
  scale,
  marked,
  listed,
  optionCount,
  keep,
  kept,
  pinsSource,
  operating,
  onTitle,
  onTitleFit,
  children,
}: PlacedProps) {
  const entry = box.screen
  // The cause that the row shows: a broken relation, or a marker of a part
  // that breaks a rule. A screen has at most one of them.
  const relationError = entry.relationError ?? entry.partError
  // The part of the frame that shows: its crop, or the whole box.
  const shownBox = shownRect(box)
  const { crop } = box
  const parted = partLoc(entry) !== null
  // The width of the pins of the row (0: none), and whether it has a mark of
  // the asked options: `TitlePins` and `AskedMark` report them, thus this
  // frame does not read the edits of its screen, and renders again only when
  // an answer changes.
  const [pinsRoom, setPinsRoom] = useState(0)
  const [hasAsked, setHasAsked] = useState(false)
  const option = entry.optionOf !== undefined
  // The parts of the title row that fit the width of the frame on the screen.
  const present = presentParts({
    related: option,
    options: optionCount > 0,
    relationError: relationError !== undefined,
    pins: pinsRoom > 0,
    asked: hasAsked,
    keep: keep !== null,
    part: parted,
    menu: !operating,
  })
  // The room of the row on the screen: the width of the frame that shows,
  // and for a frame with a crop the width of its column.
  const rowWidth = (box.titleWidth ?? shownBox.width) * scale
  // The mark of an option has its number among the options of its frame,
  // from the layout; the row counts the width of that text.
  const optionNumber = option ? box.optionNumber : undefined
  // The handlers of the memoized children keep their identity, thus a zoom,
  // which renders this row for its new scale, renders none of them.
  const onIssues = useStableCallback(() => onTitle('issues'))
  const onPinOpen = useStableCallback(() => onTitle('pin-of-screen'))
  const onAsked = useStableCallback(() => onTitle('title'))
  const shown = new Set(
    titleParts(rowWidth, present, { pins: pinsRoom, mark: markWidth(optionNumber) }, optionNumber === undefined ? [] : ['mark']),
  )
  return (
    <div
      className="absolute"
      data-frame={entry.id}
      data-frame-marked={marked ? '' : undefined}
      data-frame-kept={kept ? '' : undefined}
      data-frame-listed={listed ? '' : undefined}
      data-frame-cropped={crop ? '' : undefined}
      style={{
        left: shownBox.x,
        top: shownBox.y,
        width: shownBox.width,
        height: shownBox.height,
        // The edge and the mark keep their size on the screen at each zoom.
        boxShadow: frameShadow({ kept, marked, listed }, scale),
      }}
    >
      {/* The title is scaled back, thus its text keeps one size at each zoom.
          The row is as wide as the frame on the screen (a frame with a crop:
          as its column) and clips what does
          not fit, thus at a low zoom it does not cover the title of the next
          frame. The parts that do not fit go out (`titleParts`), and the
          title text is cut last. */}
      <div
        className="absolute bottom-full left-0 flex origin-bottom-left gap-2 overflow-clip pb-1.5 text-xs whitespace-nowrap text-[color:var(--muted-foreground)]"
        style={{ width: rowWidth, transform: `scale(${1 / scale})` }}
        data-frame-row={entry.id}
      >
        {shown.has('mark') && option && (
          <span
            className="shrink-0 rounded-sm bg-[color:var(--muted)] px-1 font-medium text-[color:var(--foreground)]"
            data-frame-relation="option"
            data-frame-option-number={optionNumber}
          >
            {markText(optionNumber, rowWidth)}
          </span>
        )}
        <button
          type="button"
          className="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-[color:var(--foreground)] hover:underline"
          title="Show the issues and the changes of this screen; a double click fits the frame"
          onClick={(event) => event.button === 0 && onTitle('title')}
          onDoubleClick={(event) => event.button === 0 && onTitleFit()}
          data-frame-title={entry.id}
        >
          {frameTitle(entry)}
        </button>
        {shown.has('options') && optionCount > 0 && (
          <span className="shrink-0" data-frame-options={optionCount}>
            {counted(optionCount, 'option')}
          </span>
        )}
        {shown.has('width') && <span className="shrink-0 tabular-nums">{width}</span>}
        {relationError !== undefined && (
          <span
            className="flex min-w-0 shrink items-center gap-1 text-[color:var(--attention)]"
            title={relationError}
            data-frame-relation-error=""
          >
            <LinkBreakIcon className="size-3.5 shrink-0" aria-hidden />
            {/* The icon stays when the text does not fit. */}
            <span className={shown.has('relation') ? 'truncate' : 'sr-only'}>{relationError}</span>
          </span>
        )}
        {shown.has('issues') && <IssueCount screenId={entry.id} onClick={onIssues} />}
        <TitlePins
          screenId={entry.id}
          source={pinsSource}
          enabled={!operating}
          visible={shown.has('pins')}
          onRoom={setPinsRoom}
          onOpen={onPinOpen}
        />
        <AskedMark
          screenId={entry.id}
          enabled={!operating}
          visible={shown.has('asked')}
          onPresent={setHasAsked}
          onClick={onAsked}
        />
        {shown.has('keep') && keep && <KeepButton {...keep} />}
        {shown.has('whole') && parted && <PartSwitch screenId={entry.id} />}
        {shown.has('actions') && !operating && (
          <TitleAction
            label="Comment on the screen"
            onClick={() => bubble.send({ type: 'open-new', target: { screenId: entry.id, loc: null } })}
            data-frame-comment={entry.id}
          >
            <ChatCircleTextIcon className="size-3.5" aria-hidden />
          </TitleAction>
        )}
        {shown.has('actions') && !operating && takesOptions(entry) && (
          <TitleAction
            label="Ask for options of the screen"
            onClick={() => bubble.send({ type: 'open-options', target: { screenId: entry.id, loc: null } })}
            data-frame-ask-options={entry.id}
          >
            <SquaresFourIcon className="size-3.5" aria-hidden />
          </TitleAction>
        )}
        {shown.has('actions') && (
          <a
            className="flex shrink-0 items-center text-inherit hover:text-[color:var(--foreground)]"
            href={addressOf({ id: entry.screenId, path: entry.path }, { base, state: entry.state })}
            target="_blank"
            rel="noreferrer"
            title="Open in the prototype"
            aria-label="Open in the prototype"
            data-frame-open={entry.id}
          >
            <ArrowSquareOutIcon className="size-3.5" aria-hidden />
          </a>
        )}
        {shown.has('menu') && <ScreenMenu frame={entry} />}
      </div>
      {/* The box of the iframe, from the corner of the part that shows. With
          a crop it is clipped to the crop, and takes the pointer only there. */}
      <div
        className="absolute"
        data-frame-box={entry.id}
        style={{
          left: box.x - shownBox.x,
          top: box.y - shownBox.y,
          width: box.width,
          height: box.height,
          clipPath: crop ? cropClip(crop, box) : undefined,
        }}
      >
        {children}
      </div>
    </div>
  )
}

// The switch of an option with a part, in its title row: the frame shows the
// block only, or the whole screen (`wholeShown`). A child of its own reads
// the store, thus a click renders only the switch and the layout again.
function PartSwitch({ screenId }: { screenId: string }) {
  const whole = useSyncExternalStore(wholeShown.subscribe, wholeShown.get).has(screenId)
  const { label, next } = partSwitch(whole)
  const Icon = whole ? CornersInIcon : CornersOutIcon
  return (
    <TitleAction label={label} onClick={() => wholeShown.toggle(screenId)} data-frame-part={next}>
      <Icon className="size-3.5" aria-hidden />
    </TitleAction>
  )
}

// A button with an icon in the title row of a frame: an action on the whole
// screen. Only the main button acts. The data attribute names the action, for
// a check from the console.
function TitleAction({
  label,
  onClick,
  children,
  ...data
}: {
  label: string
  onClick: () => void
  children: ReactNode
  'data-frame-comment'?: string
  'data-frame-ask-options'?: string
  'data-frame-part'?: string
}) {
  return (
    <button
      type="button"
      className="flex shrink-0 cursor-pointer items-center border-0 bg-transparent p-0 text-inherit hover:text-[color:var(--foreground)]"
      title={label}
      aria-label={label}
      onClick={(event) => event.button === 0 && onClick()}
      {...data}
    >
      {children}
    </button>
  )
}

// The button "Keep this option" in the title of an option. Off with the
// reason in its title when the option cannot be kept; with the open `keep` of
// this option it shows "Kept" and is off too: undo or discard takes it away.
function KeepButton({ state, onKeep }: KeepControl) {
  const kept = state.kind === 'kept'
  const reasonId = useId()
  const title =
    state.kind === 'blocked'
      ? state.reason
      : kept
        ? 'The request to keep this option is open. The agent writes it into its base screen.'
        : 'Ask the agent to write this option into its base screen and remove the other options'
  return (
    <button
      type="button"
      className={cn(
        'flex shrink-0 items-center gap-1 rounded-sm border-0 px-1 font-medium',
        kept
          ? 'bg-[color:var(--accent)] text-[color:var(--accent-foreground)]'
          : 'bg-[color:var(--muted)] text-[color:var(--foreground)]',
        state.kind === 'free' ? 'cursor-pointer hover:underline' : 'cursor-default',
        state.kind === 'blocked' && 'opacity-60',
      )}
      title={title}
      aria-disabled={state.kind !== 'free'}
      aria-describedby={reasonId}
      onClick={() => state.kind === 'free' && onKeep()}
      data-frame-keep={state.kind}
    >
      {kept && <CheckIcon className="size-3.5" aria-hidden />}
      {kept ? 'Kept' : 'Keep this option'}
      {/* The reason of the title for a screen reader too. */}
      <span id={reasonId} className="sr-only">
        {title}
      </span>
    </button>
  )
}

// The count of the deviations of a screen (`deviationCount`: its issues but
// the defaults of the library), next to its title; nothing before the first
// reading. A click shows the Issues list of the screen.
const IssueCount = memo(function IssueCount({ screenId, onClick }: { screenId: string; onClick: () => void }) {
  const list = useScreenIssues(screenId)
  if (list === undefined) return null
  const count = deviationCount(list)
  return (
    <button
      type="button"
      className={cn(
        'flex shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 tabular-nums hover:underline',
        count > 0 ? 'text-[color:var(--attention)]' : 'text-inherit',
      )}
      title={`${counted(count, 'deviation')} from the design system: show the Issues list of this screen`}
      aria-label={counted(count, 'deviation')}
      onClick={(event) => event.button === 0 && onClick()}
      data-frame-issues={count}
    >
      {count > 0 ? <WarningCircleIcon className="size-3.5" aria-hidden /> : <CheckCircleIcon className="size-3.5" aria-hidden />}
      {count}
    </button>
  )
})

// The preview of the edits of the screen (`usePreview`), in a child that
// renders nothing, thus an edit does not render the frame again. `width` is the
// width that an edit made in the frame gets.
const FramePreview = memo(function FramePreview({ frameId, width, document }: { frameId: string; width: number; document: Document | null }) {
  usePreview(frameId, width, document)
  return null
})

// The measure of the targets of the edits of the screen, of its links, of
// the block of its part and of its markers (`useMeasureRects`), in a child
// that renders nothing, thus the frame does not read the edits or the
// issues. `links` are the ids that the screen file links to: the arrows of
// the canvas start at their link elements.
const MeasureRects = memo(function MeasureRects({
  screenId,
  document,
  enabled,
  links,
  part,
  markers,
}: {
  screenId: string
  document: Document | null
  enabled: boolean
  links: readonly string[]
  // The location of the block of an option with a part, or null.
  part: string | null
  // The markers show (the switch of the toolbar, and the Preview switch off).
  markers: boolean
}) {
  const issues = useScreenIssues(screenId)
  useMeasureRects(screenId, document, enabled, links, part, markers ? (issues ?? null) : null)
  return null
})

// The pins of the title row: the comments on the screen and the lost
// comments (a stale item, an element that is not found or that the preview
// hides). The child is always mounted, also when the row has no room for the
// pins (`visible` false), thus it reports to the row the room that its pins
// take (`pinsWidth`; 0 with none). While the pins are not known (a reload of
// the frame) it reports nothing, thus the row keeps its parts.
const TitlePins = memo(function TitlePins({
  screenId,
  source,
  enabled,
  visible,
  onRoom,
  onOpen,
}: {
  screenId: string
  source: PinsSource
  enabled: boolean
  visible: boolean
  onRoom: (width: number) => void
  // Before the bubble opens: the Changes tab shows the screen.
  onOpen: () => void
}) {
  // Only null or not null counts here for the rectangle.
  const pins = useFramePins(screenId, source, enabled)
  const inTitle = (pins ?? []).filter((pin) => pin.rect === null)
  const room = pins === null ? null : pinsWidth(inTitle.map((pin) => ({ number: pin.number, count: pin.ids.length })))
  useEffect(() => {
    if (room !== null) onRoom(room)
  }, [room, onRoom])
  if (!visible || inTitle.length === 0) return null
  return (
    <span className="flex shrink-0 items-center gap-1" data-frame-pins={screenId}>
      {inTitle.map((pin) => (
        <PinButton
          key={pin.key}
          pin={pin}
          screenId={screenId}
          className="h-4 min-w-4"
          onClick={() => {
            // The selection first: a change of it closes an open bubble.
            onOpen()
            openPin(screenId, pin)
          }}
        />
      ))}
    </span>
  )
})

// The mark of the open requests for options of a screen (`optionsAsked`), in
// the title row after the pins; none with the Preview switch on (`enabled`
// false). As `TitlePins`, the child is always mounted and reports to the row
// whether it has a mark. A click shows the Changes list of the screen, where
// the requests are.
const AskedMark = memo(function AskedMark({
  screenId,
  enabled,
  visible,
  onPresent,
  onClick,
}: {
  screenId: string
  enabled: boolean
  visible: boolean
  onPresent: (present: boolean) => void
  onClick: () => void
}) {
  const open = optionsAsked(useScreenEdits(screenId))
  const asked = enabled ? open : null
  const present = asked !== null
  useEffect(() => onPresent(present), [present, onPresent])
  if (!visible || !asked) return null
  const requests = counted(asked.requests, 'open request')
  return (
    <button
      type="button"
      className="shrink-0 cursor-pointer rounded-sm border-0 bg-[color:var(--muted)] px-1 font-medium text-[color:var(--foreground)] hover:underline"
      title={`${requests} for options: the agent writes ${asked.options} option screens. Show the changes of this screen`}
      onClick={(event) => event.button === 0 && onClick()}
      data-frame-asked={asked.options}
    >
      Options asked: {asked.options}
    </button>
  )
})
