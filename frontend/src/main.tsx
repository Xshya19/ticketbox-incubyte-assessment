import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Load every weight the CSS actually uses (400/500/600/700 Inter,
// 600/700/800 Archivo). Bare package imports only ship 400, which made the
// browser synthesize faux-bold for all headings and semibold text.
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/archivo/600.css'
import '@fontsource/archivo/700.css'
import '@fontsource/archivo/800.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
