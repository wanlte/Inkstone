import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initUiPrefs, watchSystemTheme } from './stores/uiStore'
import './styles/app.css'

initUiPrefs()
watchSystemTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
