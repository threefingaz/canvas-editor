import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Prototype } from 'canvas-editor/runtime'
import { LibraryProvider } from './library/provider.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LibraryProvider>
      <Prototype />
    </LibraryProvider>
  </StrictMode>,
)
