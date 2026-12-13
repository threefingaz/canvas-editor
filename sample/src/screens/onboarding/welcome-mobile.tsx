import { AppBar, Box, Button, Card, CardContent, Chip, Stack, TextField, Toolbar, Typography } from '@mui/material'

export const meta = { title: 'Welcome, mobile', width: 390 }

const features = ['Real components', 'Design tokens', 'Code first']

export default function WelcomeMobile() {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar>
          <Typography variant="h6" component="span" sx={{ flexGrow: 1 }}>
            Northwind
          </Typography>
          <Button color="inherit" size="small">
            Sign in
          </Button>
        </Toolbar>
      </AppBar>

      <Stack spacing={4} sx={{ px: 2, py: 4 }}>
        <Stack spacing={2}>
          <Typography variant="h4" component="h1">
            Plan your team's week in one place
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Share tasks, see who is free, and keep each project on time.
          </Typography>
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
            {features.map((feature) => (
              <Chip key={feature} label={feature} color="primary" variant="outlined" size="small" />
            ))}
          </Stack>
        </Stack>

        <Card sx={{ borderRadius: 1, boxShadow: 2 }}>
          <CardContent sx={{ p: 3 }}>
            <Stack spacing={2}>
              <Typography variant="h6" component="h2">
                Create your workspace
              </Typography>
              <TextField label="Work email" type="email" size="small" fullWidth />
              <TextField label="Team name" size="small" fullWidth />
              <Button variant="contained" fullWidth>
                Get started
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    </Box>
  )
}
