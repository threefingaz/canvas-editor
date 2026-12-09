import { useEffect, useMemo, useReducer, useSyncExternalStore } from 'react'
import { screens } from 'virtual:canvas-screens'
import { counted } from '../../words.ts'
import { locOf } from '../edits/model.ts'
import { edits } from '../edits/store.ts'
import { commentEdit, optionsEdit } from '../inspector/edit.ts'
import { optionsTotal } from '../selection/group.ts'
import { isGroup, selectionKey, useSelectionList } from '../selection/store.ts'
import { useGroup } from '../selection/use-group.ts'
import { PanelSurface } from '../ui'
import { bubble } from './bubble-store.ts'
import { commentedLocs, groupDraftKey, groupTexts, type GroupPanelKind } from './bubble.ts'
import { CommentBox } from './CommentBox.tsx'
import { FloatingHeader } from './FloatingHeader.tsx'
import { rowAnchor, titleAnchor, usePanelPlace } from './floating.ts'
import { OptionsBox } from './OptionsBox.tsx'
import { elementPresets, groupPresets, linkPresets } from './presets.ts'
import { QuickRequests } from './QuickRequests.tsx'

// The panel of a group: more than one selected element, also of more than one
// screen. One floating panel in the layer of the bubble
// (`CommentBubble.tsx`), next to the bar of the group (`GroupBar`), which
// opens it (the buttons Comment and Ask for options, the key C). The panel
// `comment` has the box of a new comment and the quick requests that each
// element has (`groupPresets`), and no list of comments: the comments of an
// element are in the bubble of its pin. "Add" and a quick request make one
// comment for each place in the code (`groupChanges`), each with the target
// of its own element and the width of its own frame, in one step of the
// history (`applyAll`): the request files get usual comments, as if the user
// had written each one. The panel stays open after a comment, thus the user
// adds a second request; a quick request that each element has already shows
// as done (`groupTexts`), and one that some of them have adds its comment
// only to the others (`commentedLocs`).
//
// The panel `options` has the options box (`OptionsBox`): a request makes one
// `options` item for each place, each with its own target and width, in one
// step of the history, and the box says the total before the request
// (`optionsTotal`). The panel closes when the items went to the store, as
// the options panel of one element does; the title row of each frame then
// counts its open requests. The box is off with its reason when the group
// takes no edit, and when one element is on an option screen or inside an
// own component (`groupOff`, as the button of the bar).
//
// The text of the comment box and the note of the options box are drafts by
// the key of the panel and of the elements of the group (`groupDraftKey`),
// kept while the panel is closed: the same elements, selected again, have the
// text, and a different group does not. A group that takes no edit
// (`groupBlock`: a screen with an open `keep`, an element with no place in
// the code, a screen that left the list) has the reason in the place of the
// box. The panel closes with each change of the selection, as each panel does
// (`bubbleAfter`).

// The anchor of the panel in the editor document, and the layer of the bar.
const barSelector = '[data-selection-bar]'
const layerSelector = '[data-selection-layer]'

export function GroupPanel({ panel }: { panel: GroupPanelKind }) {
  const selected = useSelectionList()
  const { sites, entries, screenIds, blocked, off, places, apply } = useGroup(selected, screens)
  // The drafts of the panel are those of this group (`groupDraftKey`). The
  // panel closes with each change of the selection by the user, thus a new
  // list of keys while it is open follows the screen file (an element at a
  // new place, an element that is gone): the change gave the drafts to the
  // key of the group as it is now (`moveGroupDrafts`) before this render,
  // thus a box keeps its text.
  const keys = useMemo(() => selected.map(selectionKey), [selected])

  // The texts that each place has as a comment already, as one text: the
  // store gives a new list of items at each change.
  const doneText = () => {
    const lists = screenIds.map((screenId) => edits.get(screenId))
    return JSON.stringify(groupTexts(lists, selected.map((entry) => entry.loc)))
  }
  const done = JSON.parse(useSyncExternalStore(edits.subscribe, doneText, doneText)) as string[]

  // The panel is at the right of the bar of the group, and hidden while the
  // bar is (no rectangle of the group is known). The bar moves also with no
  // render of this panel (a new size of a selected node), thus the panel is
  // placed again when the bar comes, goes or gets a new place.
  const place = usePanelPlace((layer) => rowAnchor(titleAnchor(layer, [barSelector])))
  const [, again] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    const layer = document.querySelector(layerSelector)
    if (!layer) return
    const observer = new MutationObserver(() => {
      watch()
      again()
    })
    const watch = () => {
      observer.disconnect()
      observer.observe(layer, { childList: true })
      const bar = layer.querySelector(barSelector)
      if (bar) observer.observe(bar, { attributes: true, attributeFilter: ['style'] })
    }
    watch()
    return () => observer.disconnect()
  }, [])

  if (!isGroup(selected.length)) return null

  if (panel === 'options') {
    // One item for each place of the group; true when one went to the store.
    const ask = (count: number, note: string): boolean => {
      if (!apply((_, target, width) => optionsEdit(target, width, count, note))) return false
      bubble.send({ type: 'close' })
      return true
    }
    const name = `Options of ${counted(selected.length, 'element')}`
    const title = `${name}: one request for each of them`
    return (
      <PanelSurface
        ref={place}
        className="pointer-events-auto invisible absolute top-0 left-0 flex w-72 flex-col rounded-lg shadow-lg select-text"
        data-options-panel="group"
        data-group-panel={panel}
      >
        <section className="flex flex-col" aria-label={title}>
          <FloatingHeader name={name} title={title} closeLabel="Close the options panel of the group" />
          {/* The reason why the group takes no request for options, as the
              button of the bar has it: the panel can be open when it comes
              (an open `keep`). */}
          <OptionsBox
            name="group-panel"
            blocked={off.options}
            autoFocus={off.options === null}
            className="border-t border-[color:var(--editor-line)] p-3"
            onSubmit={ask}
            initial={bubble.draft(groupDraftKey('options', keys))}
            onChange={(note) => bubble.setDraft(groupDraftKey('options', keys), note)}
            totalOf={(count) => optionsTotal(places, count)}
          />
        </section>
      </PanelSurface>
    )
  }

  // One comment for each place of the group; true when one went to the store.
  const add = (text: string): boolean => apply((_, target, width) => commentEdit(target, width, text)) === true

  // A quick request: its comment for each place that does not have it yet.
  // It is on while one place lacks it (`groupTexts`), and a comment never
  // merges, thus a place that has it would else get it a second time.
  const addQuick = (text: string): boolean => {
    const has = commentedLocs(
      screenIds.map((screenId) => edits.get(screenId)),
      text,
    )
    return apply((_, target, width) => (has.has(locOf(target)) ? null : commentEdit(target, width, text))) === true
  }

  // The quick requests that each element has, and the screens that each
  // element can link to.
  const presets = groupPresets(
    sites.map((site, index) => (site ? elementPresets(site.origin, entries[index]?.optionOf !== undefined) : [])),
  )
  const links = groupPresets(screenIds.map((screenId) => linkPresets(screens, screenId)))
  const quick = blocked === null && (presets.length > 0 || links.length > 0)

  const name = `Comment on ${counted(selected.length, 'element')}`
  const title = `${name}: one comment for each of them`
  return (
    <PanelSurface
      ref={place}
      className="pointer-events-auto invisible absolute top-0 left-0 flex max-h-[min(28rem,calc(100%-1rem))] w-72 flex-col rounded-lg shadow-lg select-text"
      data-comment-bubble="group"
      data-group-panel={panel}
    >
      <section className="flex min-h-0 flex-1 flex-col" aria-label={title}>
        <FloatingHeader name={name} title={title} closeLabel="Close the comment of the group" />
        {quick && <QuickRequests presets={presets} links={links} texts={done} onAdd={addQuick} />}
        {blocked === null ? (
          <CommentBox
            name="group"
            submit="Add to each"
            label="Comment for the agent, on each element"
            initial={bubble.draft(groupDraftKey('comment', keys))}
            mode="new"
            onChange={(text) => bubble.setDraft(groupDraftKey('comment', keys), text)}
            autoFocus
            className={quick ? 'p-3' : 'border-t border-[color:var(--editor-line)] p-3'}
            onSubmit={add}
          />
        ) : (
          <p className="m-0 border-t border-[color:var(--editor-line)] p-3 text-xs text-[color:var(--attention)]" data-bubble-blocked="group">
            {blocked}
          </p>
        )}
      </section>
    </PanelSurface>
  )
}
