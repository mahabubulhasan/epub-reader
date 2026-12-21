import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('The application root is missing.')
createRoot(root).render(<StrictMode><App /></StrictMode>)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const serviceWorkerUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, window.location.href)
    navigator.serviceWorker.register(serviceWorkerUrl, { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch((failure) => {
        console.warn('Could not register or update the EPUB Reader service worker.', failure)
      })
  })
}
