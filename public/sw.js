// 讓 KID 工具可以安裝、離線打開，並接收推播提醒
// 建置時會把 BUILD 和 FILES 換成這一版的內容（見 vite.config.ts）
const BUILD = 'dev'
const FILES = []
const CACHE = `kid-tools-${BUILD}`

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // 同一個網域可能還有其他網站（GitHub Pages），只清自己的
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kid-tools-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => caches.match('./', { cacheName: CACHE })))
    return
  }
  event.respondWith(caches.match(req, { cacheName: CACHE }).then((hit) => hit || fetch(req)))
})

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'KID 工具', {
      body: data.body || '',
      icon: './icons/icon-192.png',
      tag: data.id || 'kid-tools',
      data: { id: data.id || '' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const id = event.notification.data && event.notification.data.id
  const hash = id ? `#/todos/${encodeURIComponent(id)}` : '#/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (all) => {
      const open = all.find((c) => c.url.startsWith(self.registration.scope))
      if (!open) return self.clients.openWindow(`./${hash}`)
      open.postMessage({ hash })
      return open.focus()
    }),
  )
})
