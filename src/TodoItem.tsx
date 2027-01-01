import { Bell, CalendarDays, Check, Flag, Repeat2, Target } from 'lucide-react'
import { completeTodo } from './actions'
import { put, useTable } from './db'
import { go } from './hooks'
import { dayDiff, dueLabel, remindLabel, ymd } from './logic'
import type { Todo } from './types'
import { useUI } from './ui'

const repeatName = { none: '', daily: '每天', weekly: '每週', monthly: '每月' }

export function TodoItem({ todo: t, now }: { todo: Todo; now: Date }) {
  const { toast } = useUI()
  const goal = useTable('goals').find((g) => g.id === t.goal_id)
  const today = ymd(now)
  const late = !t.done_at && t.due_on !== null && dayDiff(t.due_on, today) > 0
  const toggle = () => {
    if (t.done_at) return void put('todos', { id: t.id, done_at: null })
    const undo = completeTodo(t)
    toast(t.repeat === 'none' ? `完成「${t.title}」` : `完成「${t.title}」，已排好下一次`, { action: { label: '復原', run: undo } })
  }
  return (
    <li className={t.done_at ? 'todo done' : 'todo'}>
      <button className="tick" role="checkbox" aria-checked={!!t.done_at} aria-label={`完成 ${t.title}`} onClick={toggle}>
        <span>
          <Check size={14} strokeWidth={3} />
        </span>
      </button>
      <button className="todo-body" onClick={() => go(`todos/${encodeURIComponent(t.id)}`)}>
        <span className="todo-title">{t.title}</span>
        {!t.done_at && (t.due_on || t.remind_at || t.priority > 0 || goal || t.repeat !== 'none') && (
          <span className="meta">
            {t.priority > 0 && (
              <span className={`p${t.priority}`}>
                <Flag size={13} /> {['', '低', '中', '高'][t.priority]}
              </span>
            )}
            {t.due_on && (
              <span className={late ? 'late' : t.due_on === today ? 'now' : ''}>
                <CalendarDays size={13} /> {dueLabel(t.due_on, today)}
              </span>
            )}
            {t.remind_at && (
              <span>
                <Bell size={13} /> {remindLabel(t.remind_at, now)}
              </span>
            )}
            {t.repeat !== 'none' && (
              <span>
                <Repeat2 size={13} /> {repeatName[t.repeat]}
              </span>
            )}
            {goal && (
              <span className="clip">
                <Target size={13} /> {goal.title}
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  )
}
