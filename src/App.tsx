import { useEffect, useRef, useState } from 'react'
import { CalendarCheck, CloudOff, ListTodo, Settings as Cog, Target, Wallet } from 'lucide-react'
import { useTable } from './db'
import { go, useNow, useRoute } from './hooks'
import { isRinging } from './logic'
import { GoalDetail, GoalForm, Goals } from './pages/Goals'
import { Ledger, TxnSheet } from './pages/Ledger'
import { Settings } from './pages/Settings'
import { Today } from './pages/Today'
import { Todos } from './pages/Todos'
import { pushState } from './push'
import { useSync } from './sync'
import { TodoSheet } from './TodoSheet'
import { useUI } from './ui'

const nav = [
  { path: '', label: '今天', Icon: CalendarCheck },
  { path: 'todos', label: '待辦', Icon: ListTodo },
  { path: 'goals', label: '目標', Icon: Target },
  { path: 'ledger', label: '記帳', Icon: Wallet },
  { path: 'settings', label: '設定', Icon: Cog },
]

export default function App() {
  const [page, id] = useRoute()
  const now = useNow()
  const { error } = useSync()
  const todo = useTable('todos').find((t) => t.id === id)
  const goals = useTable('goals')
  const txn = useTable('txns').find((t) => t.id === id)
  useRingWhileOpen(now)
  // 編輯視窗疊在原本的頁面上，關掉就回到那一頁
  const path = [page, id].filter(Boolean).join('/')
  const isSheet = Boolean(id) && (page === 'todos' || page === 'ledger' || id === 'new')
  const [base, setBase] = useState(isSheet ? page : path)
  if (!isSheet && base !== path) setBase(path)
  const close = () => go(base)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [base])

  const [shown, shownId] = base.split('/')
  const shownGoal = goals.find((g) => g.id === shownId)
  const current = nav.some((n) => n.path === shown) ? shown : ''

  return (
    <div className="shell">
      <nav aria-label="主選單">
        <span className="brand">KID 工具</span>
        {nav.map(({ path, label, Icon }) => (
          <a key={path} href={`#/${path}`} aria-current={current === path ? 'page' : undefined}>
            <Icon size={20} />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <main>
        {error && (
          <a className="offline" href="#/settings">
            <CloudOff size={16} /> {error}
          </a>
        )}
        {current === '' && <Today now={now} />}
        {current === 'todos' && <Todos now={now} />}
        {current === 'goals' && (shownGoal ? <GoalDetail key={shownGoal.id} goal={shownGoal} now={now} /> : <Goals now={now} />)}
        {current === 'ledger' && <Ledger now={now} />}
        {current === 'settings' && <Settings />}
      </main>
      {page === 'goals' && id === 'new' && <GoalForm onClose={close} />}
      {page === 'todos' && id && (todo || id === 'new') && <TodoSheet key={id} todo={todo} onClose={close} />}
      {page === 'ledger' && id && (txn || id === 'new') && <TxnSheet key={id} txn={txn} onClose={close} />}
    </div>
  )
}

/** App 開著時自己跳提醒；這台裝置已開推播的話，由推播負責，避免響兩次 */
function useRingWhileOpen(now: Date) {
  const todos = useTable('todos')
  const { toast } = useUI()
  const [openedAt] = useState(() => Date.now())
  const since = useRef(openedAt)
  useEffect(() => {
    const due = todos.filter((t) => isRinging(t, now.getTime()) && new Date(t.remind_at!).getTime() > since.current)
    if (!due.length) return
    since.current = now.getTime()
    for (const t of due) toast(`時間到了：${t.title}`, { action: { label: '查看', run: () => go(`todos/${encodeURIComponent(t.id)}`) } })
    void pushState().then(async (s) => {
      if (s === 'on' || !('Notification' in window) || Notification.permission !== 'granted') return
      const reg = await navigator.serviceWorker?.getRegistration()
      for (const t of due) void reg?.showNotification(t.title, { body: t.note ?? '', icon: './icons/icon-192.png', tag: t.id, data: { id: t.id } })
    })
  }, [todos, now, toast])
}
