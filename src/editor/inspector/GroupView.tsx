import { useMemo, useState } from 'react'
import { library, screens } from 'virtual:canvas-screens'
import { ownTextNode } from '../preview/apply.ts'
import { locReader } from '../selection/pick.ts'
import { selectionKey, type Selected } from '../selection/store.ts'
import { useGroup, type Group } from '../selection/use-group.ts'
import { useTokenFile } from '../tokens/editor-tokens.ts'
import { Alert, AlertDescription, AlertTitle, PanelContentSurface, PanelSection } from '../ui'
import { ContentSection } from './ContentSection.tsx'
import { isLayoutProperty } from './edit.ts'
import {
  actionBuild,
  groupNames,
  groupTitle,
  layoutBuild,
  overLimit,
  overLimitText,
  pickBuild,
  textBuild,
} from './group.ts'
import { LayoutControl } from './LayoutControls.tsx'
import { inspectorModel, type InspectorModel, type SidesKey } from './model.ts'
import { RowActions } from './RowActions.tsx'
import {
  actionToken,
  mixedLabel,
  sharedAction,
  sharedControl,
  sharedSections,
  sharedSides,
  sharedText,
  unevenSides,
  type SharedRow,
  type SharedSection,
} from './shared.ts'
import { TokenControl } from './TokenControl.tsx'
import { useGroupStyles, useStyleChanges, useTextChanges } from './use-styles.ts'
import { ValueRow } from './ValueRow.tsx'
import { MixedValue } from './ValueSummary.tsx'

// The Design tab of more than one selected element, also of more than one
// screen (a click with Shift adds an element to the selection). It shows the
// rows that each element has (`sharedSections`): a row with one value shows
// it, a row whose values differ says "Mixed". When each element has a text
// that can change, the Content section has one field for the text of all. A
// change of a row (a token of its select, a layout value, "Link", "Use
// nearest") or of the text makes one edit for each place in the code
// (`groupChanges`), each with the `before` of its own element and the width
// of its own frame, in one step of the history (`applyAll`): one undo takes
// the change back from all. The elements keep their own edits in the Changes
// list and in the request file, one target for each, as if the user had
// changed them one by one.
//
// A group over the limit (`overLimit`) shows its header and a message,
// and its styles are not read.

// Makes the edits of the group from a builder (`apply` of `useGroup`).
type Apply = Group['apply']

type Read = { models: InspectorModel[]; error: string | null; uneven: SidesKey[] }

const noModels: Read = { models: [], error: null, uneven: [] }

export function GroupView({ selected }: { selected: readonly Selected[] }) {
  // An open `keep` of one of the screens, an element with no place in the
  // code, or a screen that left the list: the group takes no edit, and the
  // header says why (`blocked`). A group that is not whole at the time of an
  // edit (an element out of a live frame) takes none either (`apply`).
  const { screenIds, blocked, apply } = useGroup(selected, screens)
  const onEdit: Apply | null = blocked === null ? apply : null

  const names = groupNames(selected.map((entry) => entry.name))
  const over = overLimit(selected.length)
  return (
    <>
      <header
        className="flex shrink-0 flex-col gap-2 p-3"
        data-inspector-header=""
        data-group-count={selected.length}
        data-group-screens={screenIds.length}
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="m-0 shrink-0 text-sm font-semibold" data-element-name="">
            {groupTitle(selected.length, screenIds.length)}
          </h2>
          <span className="min-w-0 truncate text-xs text-[color:var(--muted-foreground)]" title={names} data-element-type="">
            {names}
          </span>
        </div>
        {!over && (
          <p className="m-0 text-xs text-[color:var(--muted-foreground)]">
            A change goes to each of them. Click with Shift adds an element or takes it out.
          </p>
        )}
        {blocked !== null && (
          <p className="m-0 text-xs text-[color:var(--attention)]" data-edit-blocked="">
            {blocked}
          </p>
        )}
        {over && (
          <p className="m-0 text-xs text-[color:var(--muted-foreground)]" data-group-over-limit="">
            {overLimitText(selected.length)}
          </p>
        )}
      </header>
      {/* A different group starts again: its rows are not split. */}
      {!over && <GroupStyles key={selected.map(selectionKey).join(' ')} selected={selected} onEdit={onEdit} />}
    </>
  )
}

// The shared rows of the group. It is mounted only for a group within the
// limit, thus a larger group reads no styles and watches no node.
function GroupStyles({ selected, onEdit }: { selected: readonly Selected[]; onEdit: Apply | null }) {
  const nodes = useMemo(() => selected.map((entry) => entry.node), [selected])
  const changes = useStyleChanges(nodes)
  const tokenFile = useTokenFile()
  // The rows of four sides that the user split; the rows whose form differs
  // between the elements are split too (`unevenSides`).
  const [split, setSplit] = useState<ReadonlySet<SidesKey>>(() => new Set())
  const toggleSplit = (key: SidesKey) =>
    setSplit((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  // The styles of each element, read in slices (`useGroupStyles`), and the
  // model of each with the tokens of its own frame. No models until the
  // first reading of these elements ended.
  const styles = useGroupStyles(nodes, changes, tokenFile.tokens)
  const read = useMemo((): Read => {
    if (styles === null) return noModels
    if (styles.error !== null) return { ...noModels, error: styles.error }
    const modelsWith = (keys: ReadonlySet<SidesKey>) =>
      styles.entries.map((entry) => inspectorModel(entry.styles, entry.tokens, keys))
    const models = modelsWith(split)
    const uneven = unevenSides(models)
    return { models: uneven.length > 0 ? modelsWith(new Set([...split, ...uneven])) : models, error: null, uneven }
  }, [styles, split])
  const sections = useMemo(() => sharedSections(read.models), [read])

  // The text of each element: the texts of the copies of its place, read in
  // one walk of each document (`locReader`), again after a change of the own
  // text of an element (the preview of a text edit). The section is there
  // when each element has a text that can change (`sharedText`).
  const textChanges = useTextChanges(nodes)
  const texts = useMemo(() => {
    void textChanges
    const byLoc = locReader()
    return selected.map((entry) =>
      (byLoc(entry.node.ownerDocument).get(entry.loc) ?? []).map((node) => ownTextNode(node)?.nodeValue ?? null),
    )
  }, [selected, textChanges])
  const text = onEdit ? sharedText(texts) : null
  const content = onEdit && text && (
    <ContentSection
      text={text.text ?? ''}
      placeholder={text.text === null ? mixedLabel : undefined}
      onText={(next) => onEdit(textBuild(texts.map((copies) => copies[0] ?? null), next))}
    />
  )

  return (
    <>
      {read.error !== null && (
        <div className="shrink-0 px-3 pb-2" data-styles-error="">
          <Alert variant="destructive">
            <AlertTitle>The styles cannot be read</AlertTitle>
            <AlertDescription>{read.error}</AlertDescription>
          </Alert>
        </div>
      )}
      {read.models.length > 0 && library?.level === 'connected' && (
        <p className="m-0 shrink-0 px-3 pb-2 text-xs text-[color:var(--muted-foreground)]" data-no-tokens-note="">
          The tokens are not set up: the values have no token controls yet.
        </p>
      )}
      {read.models.length > 0 && sections.length === 0 && !content && (
        <p className="m-0 shrink-0 px-3 pb-2 text-xs text-[color:var(--muted-foreground)]" data-no-shared="">
          The elements share no value.
        </p>
      )}
      {(sections.length > 0 || content) && (
        <PanelContentSurface scrollFadeMode="overflow" data-inspector-sections="">
          {content}
          {sections.map((section) => (
            <PanelSection key={section.title} title={section.title} spacing="technical" data-section={section.title}>
              <div className="flex flex-col gap-1">
                {section.rows.map((shared) =>
                  section.title === 'Layout' ? (
                    <LayoutRow key={shared.row.label} shared={shared} section={section} onEdit={onEdit} />
                  ) : (
                    <TokenRow
                      key={shared.row.label}
                      shared={shared}
                      onEdit={onEdit}
                      // A row that is split because the elements differ
                      // cannot be joined.
                      onSplit={shared.row.sides && !read.uneven.includes(shared.row.sides.key) ? toggleSplit : null}
                    />
                  ),
                )}
              </div>
            </PanelSection>
          ))}
        </PanelContentSurface>
      )}
    </>
  )
}

type TokenRowProps = { shared: SharedRow; onEdit: Apply | null; onSplit: ((key: SidesKey) => void) | null }

// A row of a section but Layout: the select of the tokens when each element
// has it, else the value (or "Mixed") as a text.
function TokenRow({ shared, onEdit, onSplit }: TokenRowProps) {
  const { row, mixed } = shared
  const action = onEdit ? sharedAction(shared) : null
  const token = action ? actionToken(row) : null
  const control = sharedControl(shared)
  const sidesKind = onEdit && onSplit ? sharedSides(shared) : null
  const sides = row.sides
  const value =
    onEdit && control ? (
      <TokenControl
        row={row}
        mixed={mixed}
        onPick={(pick) => onEdit(pickBuild(shared, pick))}
      />
    ) : mixed ? (
      <MixedValue />
    ) : undefined
  return (
    <ValueRow
      row={row}
      value={value}
      actions={
        (action && token) || sidesKind ? (
          <RowActions
            action={action}
            token={token}
            sidesKind={sidesKind}
            onAction={() => onEdit?.(actionBuild(shared))}
            onSplit={() => sides && onSplit?.(sides.key)}
          />
        ) : undefined
      }
    />
  )
}

type LayoutRowProps = { shared: SharedRow; section: SharedSection; onEdit: Apply | null }

// A row of the Layout section: the segmented control of the keywords, with no
// pressed item for a mixed row. The icons of the alignment follow the
// direction of the first element.
function LayoutRow({ shared, section, onEdit }: LayoutRowProps) {
  const { row, mixed } = shared
  const property = row.properties[0]
  if (!onEdit || property === undefined || !isLayoutProperty(property)) {
    return <ValueRow row={row} value={mixed ? <MixedValue /> : undefined} />
  }
  const valueOf = (name: string) => section.rows.find((entry) => entry.row.properties[0] === name)?.row.value ?? ''
  return (
    <ValueRow
      row={row}
      value={mixed ? <MixedValue /> : undefined}
      control={
        <LayoutControl
          property={property}
          value={mixed ? '' : row.value}
          label={row.label}
          axes={{ grid: valueOf('display').includes('grid'), direction: valueOf('flex-direction') }}
          onPick={(value) => onEdit(layoutBuild(shared, property, value))}
        />
      }
    />
  )
}
