import { createTheme, type Shadows } from '@mui/material/styles'

// The theme of the sample screens. It has CSS variables on, thus each value
// is also a variable `--mui-…` in the frame document. One color mode: light.

const systemFont = [
  'system-ui',
  '-apple-system',
  '"Segoe UI"',
  'Roboto',
  '"Helvetica Neue"',
  'Arial',
  'sans-serif',
].join(', ')

// A shadow for each elevation level from 1 to 24: two layers that grow with
// the level. Each level has a different value, thus each level is one token.
function elevation(level: number) {
  const key = `0px ${level}px ${level * 2}px 0px rgba(16, 24, 40, 0.10)`
  const ambient = `0px ${Math.ceil(level / 2)}px ${level}px 0px rgba(16, 24, 40, 0.06)`
  return `${key}, ${ambient}`
}

const shadows = ['none', ...Array.from({ length: 24 }, (_, index) => elevation(index + 1))] as Shadows

export const theme = createTheme({
  cssVariables: true,
  palette: {
    mode: 'light',
    primary: { main: '#1f4fd8', contrastText: '#ffffff' },
    secondary: { main: '#6941c6', contrastText: '#ffffff' },
    success: { main: '#12805c', contrastText: '#ffffff' },
    warning: { main: '#b54708', contrastText: '#ffffff' },
    error: { main: '#c4320a', contrastText: '#ffffff' },
    grey: {
      50: '#f9fafb',
      100: '#f2f4f7',
      200: '#e4e7ec',
      300: '#d0d5dd',
      400: '#98a2b3',
      500: '#667085',
      600: '#475467',
      700: '#344054',
      800: '#1d2939',
      900: '#101828',
    },
    text: { primary: '#101828', secondary: '#475467' },
    divider: '#e4e7ec',
    background: { default: '#f9fafb', paper: '#ffffff' },
  },
  spacing: 8,
  shape: { borderRadius: 8 },
  shadows,
  typography: {
    fontFamily: systemFont,
    h1: { fontSize: '3rem', fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.02em' },
    h2: { fontSize: '2.25rem', fontWeight: 700, lineHeight: 1.25, letterSpacing: '-0.02em' },
    h3: { fontSize: '1.875rem', fontWeight: 600, lineHeight: 1.3, letterSpacing: '-0.01em' },
    h4: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.35, letterSpacing: '0em' },
    h5: { fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.4, letterSpacing: '0em' },
    h6: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.45, letterSpacing: '0em' },
    body1: { fontSize: '1rem', fontWeight: 400, lineHeight: 1.5, letterSpacing: '0em' },
    body2: { fontSize: '0.875rem', fontWeight: 400, lineHeight: 1.45, letterSpacing: '0em' },
    caption: { fontSize: '0.75rem', fontWeight: 400, lineHeight: 1.4, letterSpacing: '0.01em' },
    button: {
      fontSize: '0.875rem',
      fontWeight: 600,
      lineHeight: 1.45,
      letterSpacing: '0em',
      textTransform: 'none',
    },
  },
})
