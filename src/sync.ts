import { useSyncExternalStore } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { dirtyCount, dirtyRows, markClean, merge, onLocalChange, wipe } from './db'
import { tableNames, type Base } from './types'

export const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null

interface SyncState {
  ready: boolean
  session: Session | null
  syncing: boolean
  lastAt: number | null
  error: string | null
}
let state: SyncState = { ready: !supabase, session: null, syncing: false, lastAt: null, error: null }
const listeners = new Set<() => void>()
function set(change: Partial<SyncState>) {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}
export const useSync = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => state,
  )

const CURSOR = 'kid-tools-cursor'
const PAGE = 500
// 往回多抓一點，避免漏掉同一瞬間還沒寫完的資料；重複的會被 merge 略過
const OVERLAP = 10_000

async function push() {
  for (const t of tableNames) {
    const all = dirtyRows(t)
    for (let i = 0; i < all.length; i += PAGE) {
      const batch = all.slice(i, i + PAGE)
      const clean = batch.map((r) => {
        const copy: Record<string, unknown> = { ...r }
        delete copy.dirty
        return copy
      })
      const { error } = await supabase!.from(`kid_${t}`).upsert(clean, { onConflict: 'user_id,id', defaultToNull: false })
      if (error) throw error
      await markClean(t, batch)
    }
  }
}

async function pull() {
  const cursors: Record<string, string> = JSON.parse(localStorage.getItem(CURSOR) ?? '{}')
  for (const t of tableNames) {
    const since = new Date(cursors[t] ? Date.parse(cursors[t]) - OVERLAP : 0).toISOString()
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase!
        .from(`kid_${t}`)
        .select('*')
        .gt('server_at', since)
        .order('server_at')
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) throw error
      const rows = data as (Base & { server_at?: string; user_id?: string })[]
      const last = rows.at(-1)?.server_at
      await merge(
        t,
        rows.map((r) => {
          const copy = { ...r }
          delete copy.server_at
          delete copy.user_id
          return copy
        }),
      )
      if (last) cursors[t] = last
      if (rows.length < PAGE) break
    }
    localStorage.setItem(CURSOR, JSON.stringify(cursors))
  }
}

let running: Promise<void> | null = null
let again = false
export function sync(): Promise<void> {
  if (!supabase || !state.session) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  set({ syncing: true })
  running = (async () => {
    try {
      do {
        again = false
        await push()
        await pull()
      } while (again)
      set({ lastAt: Date.now(), error: null })
    } catch (e) {
      const offline = !navigator.onLine || /fetch|network/i.test((e as Error).message)
      set({ error: offline ? '目前離線，連上網路後會自動同步' : `同步失敗：${(e as Error).message}` })
    } finally {
      running = null
      set({ syncing: false })
    }
  })()
  return running
}

export function startSync() {
  if (!supabase) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), 600)
  }
  supabase.auth.onAuthStateChange((_event, session) => {
    const isNew = session?.user.id !== state.session?.user.id
    set({ session, ready: true })
    if (session && isNew) {
      // 不能在這個回呼裡直接呼叫 Supabase，會互相等待
      soon()
      const ch = supabase!.channel('kid-changes')
      for (const table of tableNames) ch.on('postgres_changes', { event: '*', schema: 'public', table: `kid_${table}` }, soon)
      ch.subscribe()
    }
    if (!session) void supabase!.removeAllChannels()
  })
  onLocalChange(soon)
  window.addEventListener('online', soon)
  document.addEventListener('visibilitychange', () => !document.hidden && soon())
  setInterval(() => !document.hidden && void sync(), 60_000)
}

export async function signOut() {
  await supabase?.auth.signOut({ scope: 'local' })
  localStorage.removeItem(CURSOR)
  await wipe()
}
export const unsynced = dirtyCount
