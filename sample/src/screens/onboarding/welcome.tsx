import {
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material'

export const meta = { title: 'Welcome', width: 1440 }

const features = ['Real components', 'Design tokens', 'Code first']

// The sample screen for the inspector. It has one value of each state:
// - a theme value in `sx`: linked to a token (the padding of the card);
// - a fixed value that is equal to a token: `'16px'` (the gap of the chips);
// - a fixed value that is equal to no token: `'13px'` (the padding above the note;
//   not a margin, because the rule of `Stack spacing` sets the top margin of
//   each child after the first and wins over `sx`);
// - a plain `div` that is not from the library (the footer).
// The main button links to the next screen of the flow, `onboarding/workspace`.
export default function Welcome() {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar>
          <Typography variant="h6" component="span" sx={{ flexGrow: 1 }}>
            Northwind
          </Typography>
          <Button color="inherit">Sign in</Button>
        </Toolbar>
      </AppBar>

      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={6}
        sx={{ px: { xs: 2, md: 8 }, py: 8, alignItems: { md: 'center' } }}
      >
        <Stack spacing={3} sx={{ flex: 1 }}>
          <Typography variant="h2" component="h1">
            Plan your team's week in one place
          </Typography>
          <Typography variant="body1" color="textSecondary">
            Share tasks, see who is free, and keep each project on time. Start with a free workspace for up to ten
            people.
          </Typography>
          <Stack direction="row" sx={{ gap: '16px', flexWrap: 'wrap' }}>
            {features.map((feature) => (
              <Chip key={feature} label={feature} color="primary" variant="outlined" />
            ))}
          </Stack>
        </Stack>

        <Card sx={{ flex: 1, maxWidth: 480, borderRadius: 1, boxShadow: 3 }}>
          <CardContent sx={{ p: 4 }}>
            <Stack spacing={2}>
              <Typography variant="h5" component="h2">
                Create your workspace
              </Typography>
              <TextField label="Work email" type="email" fullWidth />
              <TextField label="Team name" fullWidth />
              <Button variant="contained" size="large" sx={{ bgcolor: 'primary.main' }} href="#/onboarding/workspace">
                Get started
              </Button>
              <Typography variant="caption" color="textSecondary" sx={{ paddingTop: '13px' }}>
                No card needed. Cancel at any time.
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      </Stack>

      <div className="footer" style={{ padding: '24px 64px', color: '#667085', fontSize: 14 }}>
        © Northwind
      </div>
    </Box>
  )
}
