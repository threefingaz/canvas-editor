import type { Control } from '../../runtime/controls.ts'
import { valueOf, type State } from '../../runtime/state.ts'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../ui/components/primitives'

// The switcher of one control of a screen: its name and a select of its values.
// The toolbar has them in the view of one frame, and the dialog of a new
// frame.
type Props = {
  control: Control
  state: State
  onChange: (state: State) => void
}

export function ControlSelect({ control: { name, values }, state, onChange }: Props) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs" data-control={name}>
      <span className="shrink-0 text-[color:var(--muted-foreground)]">{name}</span>
      <Select
        items={values.map((value) => ({ label: value, value }))}
        value={valueOf(state, name, values)}
        onValueChange={(value) => value !== null && onChange({ ...state, [name]: String(value) })}
      >
        <SelectTrigger size="sm" className="max-w-40 min-w-0" aria-label={name} data-control-select={name}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false}>
          <SelectGroup>
            {values.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </span>
  )
}
