import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/* JG82 2026-12-31 classroom only. Never load media on a normal board. */
if (location.pathname === '/' && location.hash.startsWith('#jg82-1231.') &&
    Date.now() >= Date.parse('2026-12-31T00:00:00+08:00') &&
    Date.now() < Date.parse('2026-12-31T15:51:30+08:00')) {
  import('./siteConfig.js').then(({ isJg83 }) => {
    if (!isJg83) import('./jg82Closing2026.js').then(({ prepareClosing }) => prepareClosing())
  }).catch(() => console.warn('教室放映模組暫時無法使用'))
}
