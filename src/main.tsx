import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@primer/react-brand/esm'
import './index.css'
import App from './App.tsx'
import { installStaleBuildRecovery } from './app/staleBuild.ts'

installStaleBuildRecovery()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider colorMode="dark" className="wrapped-theme">
      <App />
    </ThemeProvider>
  </StrictMode>,
)
