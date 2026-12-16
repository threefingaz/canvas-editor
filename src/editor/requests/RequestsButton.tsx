import { CheckIcon, ClipboardTextIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useCopy } from '../copy.ts'
import { repliedCount } from '../edits/model.ts'
import { useEditScreens } from '../edits/store.ts'
import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from '../ui'
import { appSentence as sentence } from './agent-sentence.ts'
import { copyButtonTexts, copyStatus, copyText } from './copy-texts.ts'

// The button "Copy for the agent": it copies the one sentence that the agent
// needs (`agent-sentence.ts`), which the user pastes into the chat of the
// agent. It is off with no change. Its badge is the count of the open edits
// of all screens.
//
// Next to the count, a second badge in the color of attention counts the
// changes that the agent did not apply (the items with a reply,
// `repliedCount`): such an item has no preview, thus with no badge the
// toolbar looks the same as for a change that is not sent yet.


export function RequestsButton() {
  const screens = useEditScreens()
  const count = Object.values(screens).reduce((sum, list) => sum + list.length, 0)
  const replied = repliedCount(screens)
  const [copy, onCopy] = useCopy(sentence)

  const texts = copyButtonTexts({ changes: count, replied }, copy, sentence)
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={texts.label}
              className="gap-1.5"
              data-requests={count}
              disabled={count === 0}
              onClick={onCopy}
              type="button"
              variant="ghost"
            />
          }
        >
          {copy === 'copied' ? (
            <CheckIcon />
          ) : copy === 'failed' ? (
            <WarningCircleIcon className="text-[color:var(--destructive)]" />
          ) : (
            <ClipboardTextIcon />
          )}
          {copyText(copy)}
          <Badge className="min-w-[18px] px-1.5 tabular-nums" variant={count === 0 ? 'outline' : 'default'} data-requests-count="">
            {count}
          </Badge>
          {replied > 0 && (
            <Badge className="px-1.5 tabular-nums" variant="warning" data-requests-replied={replied}>
              <WarningCircleIcon aria-hidden />
              {replied}
            </Badge>
          )}
        </TooltipTrigger>
        <TooltipContent className="max-w-80" side="top">
          {texts.title}
        </TooltipContent>
      </Tooltip>
      <span className="sr-only" data-copy-agent-status="" role="status">
        {copyStatus(copy, sentence)}
      </span>
    </>
  )
}
