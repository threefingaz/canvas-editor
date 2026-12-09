import { ArrowsInCardinalIcon, ArrowsOutCardinalIcon, LinkSimpleIcon, MagnetIcon } from '@phosphor-icons/react'
import { Button, PanelIconButton } from '../ui'

type RowActionsProps = {
  // The action of the row with no token link (`rowAction`, `sharedAction`),
  // and its token (`actionToken`): the button is there with the two.
  action: 'link' | 'nearest' | null
  token: { name: string } | null
  // The split or the join of a row of four sides (`sidesAction`); null for a
  // row with no such button.
  sidesKind: 'split' | 'join' | null
  onAction: () => void
  onSplit: () => void
}

// The buttons of a row of the Design tab, of one element and of a group:
// "Link" for a value equal to a token, "Use nearest" for a value with a
// nearest token, and the split or the join of four sides.
export function RowActions({ action, token, sidesKind, onAction, onSplit }: RowActionsProps) {
  return (
    <>
      {action && token && (
        <Button
          size="xs"
          variant="ghost"
          title={action === 'link' ? `Link to ${token.name}` : `Use ${token.name}`}
          onClick={onAction}
          data-row-action={action}
        >
          {action === 'link' ? <LinkSimpleIcon data-icon="inline-start" /> : <MagnetIcon data-icon="inline-start" />}
          {action === 'link' ? 'Link' : 'Use nearest'}
        </Button>
      )}
      {sidesKind && (
        <span data-row-action={sidesKind}>
          <PanelIconButton
            label={sidesKind === 'join' ? 'One value for all sides' : 'One value for each side'}
            onClick={onSplit}
          >
            {sidesKind === 'join' ? <ArrowsInCardinalIcon /> : <ArrowsOutCardinalIcon />}
          </PanelIconButton>
        </span>
      )}
    </>
  )
}
