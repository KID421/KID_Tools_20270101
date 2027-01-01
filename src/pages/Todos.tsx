import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTable } from '../db'
import { go } from '../hooks'
import { byUrgency, dayDiff, ymd } from '../logic'
import { TodoItem } from '../TodoItem'
import type { Todo } from '../types'

export function Todos({ now }: { now: Date }) {
  const todos = useTable('todos')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(20)
  const today = ymd(now)
  const match = todos.filter((t) => `${t.title} ${t.note ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  const open = match.filter((t) => !t.done_at).sort(byUrgency)
  const done = match.filter((t) => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!))

  const when = (t: Todo) => t.due_on ?? (t.remind_at ? ymd(new Date(t.remind_at)) : null)
  const groups: [string, Todo[]][] = [
    ['過期', open.filter((t) => when(t) !== null && when(t)! < today)],
    ['今天', open.filter((t) => when(t) === today)],
    ['接下來 7 天', open.filter((t) => when(t) !== null && when(t)! > today && dayDiff(today, when(t)!) <= 7)],
    ['之後', open.filter((t) => when(t) !== null && dayDiff(today, when(t)!) > 7)],
    ['沒有日期', open.filter((t) => when(t) === null)],
  ]

  return (
    <>
      <div className="page-head">
        <h1>待辦</h1>
        <button onClick={() => go('todos/new')}>
          <Plus size={18} /> 新增待辦
        </button>
      </div>
      <input type="search" aria-label="搜尋待辦" placeholder="搜尋待辦" value={q} onChange={(e) => setQ(e.target.value)} />
      {open.length === 0 && <p className="empty">{q ? '沒有符合的待辦。' : '都做完了。想到新的事就按「新增待辦」。'}</p>}
      {groups.map(
        ([name, items]) =>
          items.length > 0 && (
            <section key={name}>
              <h2>
                {name} <span className="count">{items.length}</span>
              </h2>
              <ul className="todos">
                {items.map((t) => (
                  <TodoItem key={t.id} todo={t} now={now} />
                ))}
              </ul>
            </section>
          ),
      )}
      {done.length > 0 && (
        <details>
          <summary>
            已完成 <span className="count">{done.length}</span>
          </summary>
          <ul className="todos">
            {done.slice(0, shown).map((t) => (
              <TodoItem key={t.id} todo={t} now={now} />
            ))}
          </ul>
          {done.length > shown && (
            <button className="ghost" onClick={() => setShown(shown + 50)}>
              顯示更多
            </button>
          )}
        </details>
      )}
    </>
  )
}
