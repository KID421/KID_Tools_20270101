// 資料先存在裝置的 IndexedDB，離線也能用；sync.ts 再和 Supabase 同步
import { useSyncExternalStore } from 'react'
import { clear, createStore, entries, setMany } from 'idb-keyval'
import { tableNames, type Base, type TableName, type Tables } from './types'

type Local<T> = T & { dirty?: boolean }
type Rows = { [K in TableName]: Map<string, Local<Tables[K]>> }

const store = createStore('kid-tools', 'rows')
const rows: Rows = { goals: new Map(), goal_logs: new Map(), todos: new Map(), txns: new Map(), prefs: new Map() }
const views = {} as { [K in TableName]: Tables[K][] }
const listeners = new Set<() => void>()
const changeListeners = new Set<() => void>()
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kid-tools')

function refresh(t: TableName) {
  ;(views as Record<TableName, Base[]>)[t] = [...rows[t].values()].filter((r) => !r.deleted)
}
function notify(tables: Iterable<TableName>) {
  for (const t of tables) refresh(t)
  listeners.forEach((l) => l())
}
tableNames.forEach(refresh)

type Entry = [TableName, Local<Base>]
function keepInMemory(list: Entry[]) {
  for (const [t, r] of list) (rows[t] as Map<string, Local<Base>>).set(r.id, r)
  notify(new Set(list.map(([t]) => t)))
}

async function save(list: Entry[]) {
  if (!list.length) return
  keepInMemory(list)
  await setMany(list.map(([t, r]) => [`${t}/${r.id}`, r]), store)
  channel?.postMessage(list)
}

export async function openDb() {
  const list: Entry[] = []
  for (const [key, r] of await entries<string, Local<Base>>(store)) list.push([key.split('/')[0] as TableName, r])
  keepInMemory(list.filter(([t]) => tableNames.includes(t)))
  channel?.addEventListener('message', (e: MessageEvent<Entry[] | 'clear'>) => {
    if (e.data === 'clear') location.reload()
    else keepInMemory(e.data)
  })
  // 請瀏覽器不要在空間不足時清掉資料
  void navigator.storage?.persist?.()
}

export function useTable<K extends TableName>(t: K): Tables[K][] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => views[t],
  )
}

export const list = <K extends TableName>(t: K): Tables[K][] => views[t]
export const newId = () => crypto.randomUUID()

/** 新增或修改。回傳的 Promise 完成時，資料已經寫進裝置 */
export function put<K extends TableName>(t: K, row: Omit<Tables[K], keyof Base> & Partial<Base>): Promise<void>
export function put<K extends TableName>(t: K, row: Partial<Tables[K]> & { id: string }): Promise<void>
export async function put(t: TableName, row: Partial<Base>) {
  const id = row.id ?? newId()
  const before = (rows[t] as Map<string, Local<Base>>).get(id)
  const next: Local<Base> = {
    created_at: new Date().toISOString(),
    deleted: false,
    ...before,
    ...row,
    id,
    // 裝置時鐘變慢時也要比上一版新，否則伺服器會當成舊資料丟掉
    updated_at: Math.max(Date.now(), (before?.updated_at ?? 0) + 1),
    dirty: true,
  }
  const done = save([[t, next]])
  changeListeners.forEach((l) => l())
  await done
}

export const remove = (t: TableName, id: string) => put(t, { id, deleted: true })

export const onLocalChange = (l: () => void) => void changeListeners.add(l)

// ---------- 給同步用 ----------
export const dirtyRows = (t: TableName) => ([...rows[t].values()] as Local<Base>[]).filter((r) => r.dirty)
export const dirtyCount = () => tableNames.reduce((n, t) => n + dirtyRows(t).length, 0)

export async function markClean(t: TableName, pushed: Base[]) {
  const map = rows[t] as Map<string, Local<Base>>
  await save(
    pushed.flatMap((p): Entry[] => {
      const now = map.get(p.id)
      // 上傳途中又改過的，留到下一輪
      return now && now.updated_at === p.updated_at ? [[t, { ...now, dirty: false }]] : []
    }),
  )
}

export async function merge(t: TableName, incoming: Base[]) {
  const map = rows[t] as Map<string, Local<Base>>
  await save(
    incoming
      .filter((r) => r.updated_at > (map.get(r.id)?.updated_at ?? 0))
      .map((r): Entry => [t, { ...r, dirty: false }]),
  )
}

export async function wipe() {
  await clear(store)
  tableNames.forEach((t) => rows[t].clear())
  notify(tableNames)
  channel?.postMessage('clear')
}

// ---------- 備份 ----------
export function exportAll() {
  return JSON.stringify({ app: 'kid-tools', version: 1, tables: Object.fromEntries(tableNames.map((t) => [t, views[t]])) }, null, 2)
}

/** 匯入備份：編號相同的會被備份內容取代，其餘保留 */
export async function importAll(text: string) {
  const data = JSON.parse(text) as { app?: string; tables?: Partial<Record<TableName, Partial<Base>[]>> }
  if (data.app !== 'kid-tools' || !data.tables) throw new Error('這不是 KID 工具的備份檔')
  const entriesToSave: Entry[] = []
  for (const t of tableNames) {
    for (const r of data.tables[t] ?? []) {
      if (typeof r.id !== 'string') throw new Error('備份檔的內容不完整')
      const before = (rows[t] as Map<string, Local<Base>>).get(r.id)
      entriesToSave.push([
        t,
        {
          created_at: new Date().toISOString(),
          ...r,
          id: r.id,
          deleted: false,
          updated_at: Math.max(Date.now(), (before?.updated_at ?? 0) + 1),
          dirty: true,
        },
      ])
    }
  }
  await save(entriesToSave)
  changeListeners.forEach((l) => l())
  return entriesToSave.length
}
