import { useState, type FormEvent } from 'react'
import { project, screens } from 'virtual:canvas-screens'
import type { ScreenAction } from '../../requests/api.ts'
import { ControlSelect } from '../canvas/ControlSelect.tsx'
import { cleanState, type FrameEntry } from '../canvas/frame-controls.ts'
import { useKnownControls } from '../canvas/frame-stores.ts'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '../ui'
import { Refusals } from './RenameDialog.tsx'
import { pinProblem } from './screen-actions.ts'

// The dialog "Add a frame…" of the menu of a frame: the switchers of the
// controls of the screen and a width make a frame that stays on the canvas (a
// pin, in the `flow.json` of the flow). It starts at the combination and the
// width of the frame of the menu.
type Props = {
  frame: Pick<FrameEntry, 'screenId' | 'title' | 'state' | 'width'>
  run: (action: ScreenAction) => Promise<string[]>
  onClose: () => void
}

export function PinDialog({ frame, run, onClose }: Props) {
  const known = useKnownControls(frame.screenId)
  const controls = known?.controls ?? []
  const [state, setState] = useState(frame.state)
  const [width, setWidth] = useState(String(frame.width))
  const [refusals, setRefusals] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)
  const pin = { state: cleanState(state, known), width: Number(width) }
  const problem = pinProblem(
    screens.find((screen) => screen.id === frame.screenId),
    pin,
    known,
  )
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (problem !== null || busy) return
    setBusy(true)
    const reasons = await run({ action: 'pin', screen: frame.screenId, ...pin })
    setBusy(false)
    if (reasons.length === 0) onClose()
    else setRefusals(reasons)
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent data-screen-dialog="pin">
        <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>Add a frame</DialogTitle>
            <DialogDescription>
              {frame.title} · {frame.screenId}
            </DialogDescription>
          </DialogHeader>
          {controls.length > 0 && (
            <div className="grid gap-2">
              {controls.map((control) => (
                <ControlSelect key={control.name} control={control} state={state} onChange={setState} />
              ))}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="canvas-pin-width">Width</Label>
            <Input
              id="canvas-pin-width"
              inputMode="numeric"
              value={width}
              list="canvas-pin-widths"
              onChange={(event) => setWidth(event.target.value)}
              data-screen-dialog-field=""
            />
            <datalist id="canvas-pin-widths">
              {project.widths.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>
          {/* Always there, with the room of its longest text: the dialog is in
              the middle of the window, thus a new height would move the button
              away from the pointer. */}
          <p className="m-0 min-h-8 text-xs text-[color:var(--muted-foreground)]" role="status" data-screen-dialog-problem="">
            {problem}
          </p>
          {refusals.length > 0 && <Refusals reasons={refusals} />}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={problem !== null || busy} data-screen-dialog-submit="">
              Add the frame
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
