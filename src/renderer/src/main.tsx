import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initUiPrefs } from './stores/uiStore'
import './styles/app.css'

initUiPrefs()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
