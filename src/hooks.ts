import { useEffect, useState, useSyncExternalStore } from 'react'

const onHash = (l: () => void) => {
  addEventListener('hashchange', l)
  return () => removeEventListener('hashchange', l)
}
/** #/todos/abc 變成 ['todos', 'abc'] */
export function useRoute() {
  const hash = useSyncExternalStore(onHash, () => location.hash)
  return hash
    .replace(/^#\/?/, '')
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    })
}
export const go = (path: string) => {
  location.hash = `#/${path}`
}

/** 每 15 秒更新一次的現在時間，讓提醒與「今天」跟著走 */
export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const t = setInterval(tick, 15_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

interface InstallEvent extends Event {
  prompt: () => Promise<void>
}
let deferred: InstallEvent | null = null
const installListeners = new Set<() => void>()
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
  installListeners.forEach((l) => l())
})
addEventListener('appinstalled', () => {
  deferred = null
  installListeners.forEach((l) => l())
})
export function useInstall() {
  const ready = useSyncExternalStore(
    (l) => {
      installListeners.add(l)
      return () => void installListeners.delete(l)
    },
    () => deferred,
  )
  return ready ? () => void ready.prompt() : null
}
