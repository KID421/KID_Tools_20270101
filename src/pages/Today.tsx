import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { snooze } from '../actions'
import { newId, put, useTable } from '../db'
import { go } from '../hooks'
import { byUrgency, goalProgress, isForToday, isRinging, monthSummary, twd, yearElapsed, ymd } from '../logic'
import { Race } from '../Race'
import { TodoItem } from '../TodoItem'
import type { Todo } from '../types'

const week = ['日', '一', '二', '三', '四', '五', '六']

export function Today({ now }: { now: Date }) {
  const todos = useTable('todos')
  const goals = useTable('goals')
  const logs = useTable('goal_logs')
  const txns = useTable('txns')
  const budget = useTable('prefs')[0]?.budget ?? null
  const [title, setTitle] = useState('')
  const year = now.getFullYear()
  const today = ymd(now)

  const ringing = todos.filter((t) => isRinging(t, now.getTime())).sort(byUrgency)
  const list = todos.filter((t) => isForToday(t, now) && !isRinging(t, now.getTime())).sort(byUrgency)
  const doneToday = todos.filter((t) => t.done_at && ymd(new Date(t.done_at)) === today)
  const mine = goals.filter((g) => g.year === year).sort((a, b) => a.position - b.position)
  const reached = mine.filter((g) => goalProgress(g, logs, todos).done).length
  const month = monthSummary(txns, today.slice(0, 7))
  const spentToday = month.rows.filter((t) => t.on_date === today && t.kind === 'expense').reduce((n, t) => n + t.amount, 0)

  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    void put('todos', {
      id: newId(),
      title: title.trim(),
      note: null,
      priority: 0,
      due_on: today,
      remind_at: null,
      repeat: 'none',
      repeat_day: null,
      goal_id: null,
      done_at: null,
    })
    setTitle('')
  }

  return (
    <>
      <h1>
        {now.getMonth() + 1} 月 {now.getDate()} 日<small>星期{week[now.getDay()]}</small>
      </h1>

      {ringing.length > 0 && (
        <section className="ringing" aria-label="時間到的提醒">
          <h2>時間到了</h2>
          {ringing.map((t) => (
            <Ringing key={t.id} todo={t} now={now} />
          ))}
        </section>
      )}

      <div className="split">
        <section>
          <div className="head">
            <h2>今天要做</h2>
            {doneToday.length > 0 && <span className="muted">已完成 {doneToday.length} 項</span>}
          </div>
          <form className="quick" onSubmit={add}>
            <input aria-label="新增今天的待辦" placeholder="今天還要做什麼？" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="icon solid" aria-label="新增">
              <Plus size={20} />
            </button>
          </form>
          {list.length ? (
            <ul className="todos">
              {list.map((t) => (
                <TodoItem key={t.id} todo={t} now={now} />
              ))}
            </ul>
          ) : (
            <p className="empty">今天沒有到期的事。在上面輸入一件，或到「待辦」安排之後的。</p>
          )}
        </section>

        <section>
          <div className="head">
            <h2>這個月的花費</h2>
            <button className="text" onClick={() => go('ledger/new')}>
              記一筆
            </button>
          </div>
          <a className="money" href="#/ledger">
            <strong>{twd(month.expense)}</strong>
            <span className="muted">今天花了 {twd(spentToday)}</span>
            {budget !== null && budget > 0 && <Budget spent={month.expense} budget={budget} />}
          </a>
        </section>
      </div>

      <section>
        <div className="head">
          <h2>{year} 年度計畫</h2>
          <span className="muted">
            今年過了 {Math.floor(yearElapsed(year, now) * 100)}%，達成 {reached} / {mine.length} 項
          </span>
        </div>
        {mine.length ? (
          <Race goals={mine} year={year} now={now} />
        ) : (
          <p className="empty">
            還沒有今年的目標。<a href="#/goals/new">新增第一個目標</a>，或到<a href="#/settings">設定</a>匯入備份檔。
          </p>
        )}
      </section>
    </>
  )
}

export function Budget({ spent, budget }: { spent: number; budget: number }) {
  const left = budget - spent
  return (
    <span className={left < 0 ? 'budget over' : 'budget'}>
      <span className="track">
        <i style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }} />
      </span>
      <span>{left < 0 ? `超過預算 ${twd(-left)}` : `預算還剩 ${twd(left)}`}</span>
    </span>
  )
}

function Ringing({ todo, now }: { todo: Todo; now: Date }) {
  return (
    <div className="ring">
      <ul className="todos">
        <TodoItem todo={todo} now={now} />
      </ul>
      <div className="choices">
        <button className="chip" onClick={() => snooze(todo, 60)}>
          1 小時後再提醒
        </button>
        <button className="chip" onClick={() => snooze(todo, 24 * 60)}>
          明天再提醒
        </button>
        <button className="chip" onClick={() => void put('todos', { id: todo.id, remind_at: null })}>
          關掉提醒
        </button>
      </div>
    </div>
  )
}
