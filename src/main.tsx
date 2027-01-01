import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import { openDb } from './db'
import { startSync } from './sync'
import { UIProvider } from './ui'

const root = createRoot(document.getElementById('root')!)
openDb()
  .then(() => {
    startSync()
    root.render(
      <StrictMode>
        <UIProvider>
          <App />
        </UIProvider>
      </StrictMode>,
    )
  })
  .catch((e: Error) =>
    root.render(
      <p className="fatal">
        打不開這台裝置上的資料：{e.message}。無痕視窗可能不允許儲存資料，請改用一般視窗再開一次。
      </p>,
    ),
  )

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js')
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ hash?: string }>) => {
    if (e.data.hash) location.hash = e.data.hash
  })
}
