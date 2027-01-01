import { supabase } from './sync'

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export async function pushState(): Promise<PushState> {
  // iPhone 要先加到主畫面才有推播
  if (isIOS() && !isStandalone()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off'
}

async function call(action: string) {
  const { data, error } = await supabase!.functions.invoke('kid-remind', { body: { action } })
  if (error) throw new Error('連不到推播後端，請確認 kid-remind 函式已經部署')
  return data as { key?: string; sent?: number }
}

function bytes(key: string) {
  const bin = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export async function enablePush() {
  // 要在按下按鈕後馬上詢問，先等網路的話 Safari 會擋掉
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('沒有允許通知，請到瀏覽器或系統設定開啟')
  const { key } = await call('key')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key!) })
  const { endpoint, keys } = sub.toJSON()
  const { error } = await supabase!
    .from('kid_push_subs')
    .upsert({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth }, { onConflict: 'user_id,endpoint' })
  if (error) {
    await sub.unsubscribe()
    throw new Error(`無法登記這台裝置：${error.message}`)
  }
}

export async function disablePush() {
  const reg = await navigator.serviceWorker?.getRegistration()
  const sub = await reg?.pushManager?.getSubscription()
  if (!sub) return
  await supabase?.from('kid_push_subs').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function testPush() {
  return (await call('test')).sent ?? 0
}
