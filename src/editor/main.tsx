import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './editor.css'
import App from './App.tsx'

// The entry of the editor. It never imports a screen or the library: the
// screens are shown in iframes of the app, which run on the React of the app.

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
