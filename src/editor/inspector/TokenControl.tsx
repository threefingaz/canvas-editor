import type { Token } from '../../tokens/format.ts'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../ui/components/primitives'
import { currentItem, noneLabel, pickedToken, selectItems, selectLabel, valueSummary, type TokenPick } from './edit.ts'
import { isLengthGroup, type InspectorRow } from './model.ts'
import { Swatch, ValueSummaryView } from './ValueSummary.tsx'

// The control of a style value: a select of the tokens of the group of the
// row, never a free value. The list shows each token by its kind:
// - color: a swatch and the name;
// - text style: the name and its size;
// - spacing, radius, stroke (the width of a border): the name and its value
//   (`8px`), from small to large (`groupTokens`);
// - shadow: the name.
// A spacing, a radius and a shadow have the item "None" first (`selectItems`),
// which takes the value to zero, unless a token of the group has the value
// zero: that token is then first, in its place.
// The select stands in the place of the value (`value` of `ValueRow`). The
// caller renders it only for a row with a control (`controlOf`).
//
// The closed select shows the value of the row as its value line would
// (`ValueSummaryView`: the token, or the raw value with its mark), thus the
// row says the value once. The list marks only the token of a linked value,
// and the zero token or "None" of a zero value (`currentItem`): a pick of the
// token that the value is equal to, or of the nearest token, links the value
// (`pickedToken`). The select stays mounted after a pick (the view of the
// styles reads them again with no new tree), thus it keeps the focus.
export function TokenControl({ row, onPick }: { row: InspectorRow; onPick: (pick: TokenPick) => void }) {
  const items = selectItems(row)
  return (
    <Select
      items={items.map((item) => ({ label: item.token?.name ?? noneLabel, value: item.value }))}
      value={currentItem(row)}
      onValueChange={(value) => {
        const pick = pickedToken(row, value === null ? null : String(value))
        if (pick) onPick(pick)
      }}
    >
      <SelectTrigger
        size="sm"
        placeholderTone="default"
        className="w-full min-w-0 flex-1 justify-between"
        aria-label={selectLabel(row)}
        title={valueSummary(row).title}
        data-token-control={row.group ?? undefined}
      >
        <SelectValue>
          <ValueSummaryView row={row} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map(({ value, token }) =>
            token ? (
              <SelectItem key={value} value={value} title={token.name}>
                <TokenLabel token={token} />
              </SelectItem>
            ) : (
              <SelectItem key={value} value={value} title={`${noneLabel}: no value`} data-none-item="">
                <span className="min-w-0 truncate text-[color:var(--muted-foreground)]">{noneLabel}</span>
              </SelectItem>
            ),
          )}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

function TokenLabel({ token }: { token: Token }) {
  const { value, group } = token
  if (typeof value !== 'string') return <NameAndValue name={token.name} value={`${value.fontSize} / ${value.lineHeight}`} />
  if (isLengthGroup(group)) return <NameAndValue name={token.name} value={value} />
  if (group === 'shadow') return <span className="min-w-0 truncate">{token.name}</span>
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Swatch color={value} size="size-3" />
      <span className="min-w-0 truncate">{token.name}</span>
    </span>
  )
}

// The name of a token, and its value in a muted tone at the end.
function NameAndValue({ name, value }: { name: string; value: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className="min-w-0 truncate">{name}</span>
      <span className="ml-auto shrink-0 text-[10px] text-[color:var(--muted-foreground)]">{value}</span>
    </span>
  )
}
