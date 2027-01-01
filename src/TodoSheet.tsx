import { useState, type FormEvent } from 'react'
import { newId, put, remove, useTable } from './db'
import { parseYmd, toLocalInput, ymd } from './logic'
import type { Repeat, Todo } from './types'
import { Choices, Sheet, useUI } from './ui'

const at = (d: Date, days: number, h: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + days)
  x.setHours(h, 0, 0, 0)
  return x
}

export function TodoSheet({ todo, goalId, onClose }: { todo?: Todo; goalId?: string; onClose: () => void }) {
  const { toast, confirm } = useUI()
  const goals = useTable('goals')
  const [title, setTitle] = useState(todo?.title ?? '')
  const [note, setNote] = useState(todo?.note ?? '')
  const [priority, setPriority] = useState(todo?.priority ?? 0)
  const [due, setDue] = useState(todo?.due_on ?? '')
  const [remind, setRemind] = useState(toLocalInput(todo?.remind_at ?? null))
  const [repeat, setRepeat] = useState<Repeat>(todo?.repeat ?? 'none')
  const [goal, setGoal] = useState(todo?.goal_id ?? goalId ?? '')

  const now = new Date()
  const quick = [
    { label: '1 小時後', date: new Date(now.getTime() + 3600_000) },
    { label: '今晚 8 點', date: at(now, 0, 20) },
    { label: '明早 9 點', date: at(now, 1, 9) },
    ...(due ? [{ label: '截止日早上 9 點', date: at(parseYmd(due), 0, 9) }] : []),
  ].filter((q) => q.date > now)

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const remind_at = remind ? new Date(remind).toISOString() : null
    // 沒有日期就無法算下一次，重複的待辦預設從今天開始
    const due_on = due || (repeat !== 'none' && !remind ? ymd(now) : null)
    const sameDate = due_on === (todo?.due_on ?? null) && remind === toLocalInput(todo?.remind_at ?? null)
    void put('todos', {
      id: todo?.id ?? newId(),
      title: title.trim(),
      note: note.trim() || null,
      priority,
      due_on,
      remind_at: sameDate ? (todo?.remind_at ?? remind_at) : remind_at,
      repeat,
      repeat_day: sameDate && repeat === todo?.repeat ? todo.repeat_day : null,
      goal_id: goal || null,
      done_at: todo?.done_at ?? null,
    })
    toast(todo ? '已儲存' : '已新增待辦')
    onClose()
  }

  return (
    <Sheet title={todo ? '編輯待辦' : '新增待辦'} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          要做什麼
          <input autoFocus={!todo} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="two">
          <label>
            截止日
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label>
            提醒時間
            <input type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} />
          </label>
        </div>
        <div className="choices">
          {quick.map((q) => (
            <button type="button" className="chip" key={q.label} onClick={() => setRemind(toLocalInput(q.date.toISOString()))}>
              {q.label}
            </button>
          ))}
          {remind && (
            <button type="button" className="chip" onClick={() => setRemind('')}>
              不提醒
            </button>
          )}
        </div>
        <div className="field">
          <span>重複</span>
          <Choices
            label="重複"
            value={repeat}
            onChange={setRepeat}
            options={[
              { value: 'none', label: '不重複' },
              { value: 'daily', label: '每天' },
              { value: 'weekly', label: '每週' },
              { value: 'monthly', label: '每月' },
            ]}
          />
        </div>
        <div className="field">
          <span>優先度</span>
          <Choices
            label="優先度"
            value={priority}
            onChange={setPriority}
            options={['無', '低', '中', '高'].map((label, value) => ({ value, label }))}
          />
        </div>
        <label>
          屬於哪個年度目標
          <select value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">不屬於任何目標</option>
            {goals
              .filter((g) => !g.done_at || g.id === goal)
              .sort((a, b) => b.year - a.year || a.position - b.position)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          備註
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="actions">
          {todo && (
            <button
              type="button"
              className="ghost bad"
              onClick={async () => {
                if (!(await confirm('刪除這項待辦？', `「${todo.title}」會從所有裝置移除。`, '刪除'))) return
                void remove('todos', todo.id)
                onClose()
              }}
            >
              刪除
            </button>
          )}
          <button type="submit">{todo ? '儲存' : '新增'}</button>
        </div>
      </form>
    </Sheet>
  )
}
