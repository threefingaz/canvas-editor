import react from '@vitejs/plugin-react'
import canvas from 'canvas-editor/vite'
import { defineConfig } from 'vite'

// The sample app of the tool: an ordinary Vite app with a component library.
// The plugin of the tool is the one line `canvas(…)`.
export default defineConfig({
  plugins: [
    canvas({
      library: ['@mui/material'],
      tokens: './src/library/tokens.ts',
      // The keys whose number is a step of a scale of the theme.
      scaleKeys: [
        'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingInline', 'paddingBlock', 'paddingX', 'paddingY',
        'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginInline', 'marginBlock', 'marginX', 'marginY',
        'gap', 'rowGap', 'columnGap',
        'borderRadius',
      ],
      // The build is one HTML file.
      singleFile: true,
    }),
    react(),
  ],
})
