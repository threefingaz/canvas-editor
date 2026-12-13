import { AppBar, Box, Button, Container, Stack, TextField, Toolbar, Typography } from '@mui/material'
import { useControl } from 'canvas-editor/runtime'

export const meta = { title: 'Workspace', width: 1440 }

// The step after "Get started" on the welcome screen: the workspace of the
// team is made, and the person invites the team. The main button of
// `welcome.tsx` links here. The two buttons have no drawn target, thus no link.
//
// `invites`: the field before the person writes into it, and after "Send the
// invites" when one address of the list has no "@". The input stays in the
// field for a fix of one character, and no invite went out yet: the person
// sends them all after the fix.
export default function Workspace() {
  const invites = useControl('invites', ['empty', 'wrong email'])
  const wrong = invites === 'wrong email'
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar>
          <Typography variant="h6" component="span" sx={{ flexGrow: 1 }}>
            Northwind
          </Typography>
          <Typography variant="body2" component="span">
            dana.okafor@lumen-studio.com
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Stack spacing={4}>
          <Stack spacing={2}>
            <Typography variant="h3" component="h1">
              The workspace of Lumen Studio is ready
            </Typography>
            <Typography variant="body1" color="textSecondary">
              The free workspace has room for ten people, and you are the first. Invite the people who plan the week
              with you.
            </Typography>
          </Stack>

          <Stack spacing={2}>
            <TextField
              label="Emails of the people to invite"
              // A new field for each value: the sample text is its first one.
              key={invites}
              defaultValue={wrong ? 'sam.reyes@lumen-studio.com\npriya.lumen-studio.com\nleo.marsh@lumen-studio.com' : ''}
              error={wrong}
              helperText={
                wrong
                  ? 'priya.lumen-studio.com has no @. Correct it, and send the invites again: none went out yet.'
                  : 'Each person gets an email with a link to the workspace of Lumen Studio.'
              }
              multiline
              minRows={3}
              fullWidth
            />
            <Stack direction="row" spacing={2}>
              <Button variant="contained">
                Send the invites
              </Button>
              <Button variant="text">
                Open the workspace
              </Button>
            </Stack>
          </Stack>
        </Stack>
      </Container>
    </Box>
  )
}
