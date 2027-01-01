import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { newId, put, remove, useTable } from '../db'
import { go } from '../hooks'
import { byUrgency, goalProgress, recentRate, ymd } from '../logic'
import { Race } from '../Race'
import { TodoItem } from '../TodoItem'
import { TodoSheet } from '../TodoSheet'
import type { Goal, GoalKind } from '../types'
import { Choices, Sheet, useUI } from '../ui'

const kinds: { value: GoalKind; label: string; hint: string }[] = [
  { value: 'steps', label: '拆成步驟', hint: '用待辦當步驟，完成越多進度越高。' },
  { value: 'once', label: '做一次', hint: '做到就完成。' },
  { value: 'count', label: '累積次數', hint: '例如練 3 首曲子，每完成一個記一筆。' },
  { value: 'monthly', label: '每個月', hint: '12 個月，每個月至少記一筆。' },
  { value: 'rate', label: '命中率', hint: '記錄投進和出手，看最近 5 次的命中率。' },
]

export function Goals({ now }: { now: Date }) {
  const goals = useTable('goals')
  const thisYear = now.getFullYear()
  const [year, setYear] = useState(thisYear)
  const years = [...new Set([thisYear, ...goals.map((g) => g.year)])].sort((a, b) => a - b)
  const mine = goals.filter((g) => g.year === year).sort((a, b) => a.position - b.position)
  return (
    <>
      <div className="page-head">
        <h1>{year} 年度計畫</h1>
        <button onClick={() => go('goals/new')}>
          <Plus size={18} /> 新增目標
        </button>
      </div>
      {years.length > 1 && (
        <Choices label="年份" value={year} onChange={setYear} options={years.map((y) => ({ value: y, label: String(y) }))} />
      )}
      {mine.length ? (
        <section>
          <Race goals={mine} year={year} now={now} />
          <p className="muted small">直線是今天在一年中的位置。點目標可以記錄進度。</p>
        </section>
      ) : (
        <p className="empty">
          還沒有目標。按「新增目標」，或到<a href="#/settings">設定</a>匯入備份檔。
        </p>
      )}
    </>
  )
}

export function GoalForm({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const goals = useTable('goals')
  const { toast } = useUI()
  const [title, setTitle] = useState(goal?.title ?? '')
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? 'steps')
  const [target, setTarget] = useState(String(goal?.target ?? ''))
  const [unit, setUnit] = useState(goal?.unit ?? '')
  const [year, setYear] = useState(String(goal?.year ?? new Date().getFullYear()))
  const [note, setNote] = useState(goal?.note ?? '')
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const id = goal?.id ?? newId()
    void put('goals', {
      id,
      title: title.trim(),
      kind,
      target: kind === 'count' || kind === 'rate' ? Number(target) : null,
      unit: kind === 'count' ? unit.trim() || null : null,
      year: Number(year),
      note: note.trim() || null,
      position: goal?.position ?? Math.max(0, ...goals.map((g) => g.position)) + 1,
      done_at: goal?.done_at ?? null,
    })
    toast(goal ? '已儲存' : '已新增目標')
    onClose()
  }
  return (
    <Sheet title={goal ? '編輯目標' : '新增目標'} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          目標
          <input autoFocus required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="field">
          <span>怎麼算進度</span>
          <Choices label="怎麼算進度" value={kind} onChange={setKind} options={kinds} />
          <p className="muted small">{kinds.find((k) => k.value === kind)!.hint}</p>
        </div>
        {kind === 'count' && (
          <div className="two">
            <label>
              目標數量
              <input type="number" inputMode="numeric" min="1" step="1" required value={target} onChange={(e) => setTarget(e.target.value)} />
            </label>
            <label>
              單位
              <input placeholder="次、首、本" maxLength={10} value={unit} onChange={(e) => setUnit(e.target.value)} />
            </label>
          </div>
        )}
        {kind === 'rate' && (
          <label>
            目標命中率（%）
            <input type="number" inputMode="numeric" min="1" max="100" required value={target} onChange={(e) => setTarget(e.target.value)} />
          </label>
        )}
        <label>
          年份
          <input type="number" inputMode="numeric" min="2000" max="2100" required value={year} onChange={(e) => setYear(e.target.value)} />
        </label>
        <label>
          備註
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="actions">
          <button type="submit">{goal ? '儲存' : '新增'}</button>
        </div>
      </form>
    </Sheet>
  )
}

export function GoalDetail({ goal: g, now }: { goal: Goal; now: Date }) {
  const { confirm } = useUI()
  const allLogs = useTable('goal_logs')
  const todos = useTable('todos')
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const logs = allLogs
    .filter((l) => l.goal_id === g.id)
    .sort((a, b) => b.on_date.localeCompare(a.on_date) || b.created_at.localeCompare(a.created_at))
  const steps = todos.filter((t) => t.goal_id === g.id).sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || byUrgency(a, b))
  const p = goalProgress(g, allLogs, todos)
  const logged = g.kind === 'count' || g.kind === 'monthly' || g.kind === 'rate'

  return (
    <>
      <a className="back" href="#/goals">
        回年度計畫
      </a>
      <div className="page-head">
        <h1>{g.title}</h1>
        <div className="row">
          <button className="ghost" onClick={() => setEditing(true)}>
            編輯
          </button>
          <button className={g.done_at ? 'ghost' : ''} onClick={() => void put('goals', { id: g.id, done_at: g.done_at ? null : new Date().toISOString() })}>
            {g.done_at ? '改回未達成' : '標記達成'}
          </button>
        </div>
      </div>
      {g.note && <p className="note">{g.note}</p>}
      <div className={p.done ? 'goal-bar done' : 'goal-bar'}>
        <span className="track">
          <i style={{ width: `${p.value * 100}%` }} />
        </span>
        <strong>{p.label}</strong>
      </div>

      {g.kind === 'monthly' && <Months goal={g} months={new Set(logs.map((l) => l.on_date.slice(0, 7)))} />}
      {logged && <LogForm goal={g} now={now} />}
      {logged && logs.length > 0 && (
        <section>
          <h2>紀錄</h2>
          <ul className="logs">
            {logs.map((l) => (
              <li key={l.id}>
                <span className="num">{l.on_date.slice(5).replace('-', '/')}</span>
                <span className="grow">
                  {g.kind === 'rate' && (
                    <b className="num">
                      {l.made} / {l.attempts}（{Math.round(recentRate([l]) ?? 0)}%）
                    </b>
                  )}{' '}
                  {l.note}
                </span>
                <button
                  className="icon"
                  aria-label={`刪除 ${l.on_date} 的紀錄`}
                  onClick={async () => {
                    if (await confirm('刪除這筆紀錄？', `${l.on_date} 的紀錄會從所有裝置移除。`, '刪除')) void remove('goal_logs', l.id)
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="head">
          <h2>{g.kind === 'steps' ? '步驟' : '相關待辦'}</h2>
          <button className="text" onClick={() => setAdding(true)}>
            新增{g.kind === 'steps' ? '步驟' : '待辦'}
          </button>
        </div>
        {steps.length ? (
          <ul className="todos">
            {steps.map((t) => (
              <TodoItem key={t.id} todo={t} now={now} />
            ))}
          </ul>
        ) : (
          <p className="empty">{g.kind === 'steps' ? '先想好第一步，加進來就會開始算進度。' : '這個目標還沒有待辦。'}</p>
        )}
      </section>

      <button
        className="ghost bad"
        onClick={async () => {
          if (!(await confirm('刪除這個目標？', `「${g.title}」和它的進度紀錄會移除，相關待辦會保留。`, '刪除'))) return
          logs.forEach((l) => void remove('goal_logs', l.id))
          steps.forEach((t) => void put('todos', { id: t.id, goal_id: null }))
          void remove('goals', g.id)
          go('goals')
        }}
      >
        刪除目標
      </button>
      {editing && <GoalForm goal={g} onClose={() => setEditing(false)} />}
      {adding && <TodoSheet goalId={g.id} onClose={() => setAdding(false)} />}
    </>
  )
}

function Months({ goal, months }: { goal: Goal; months: Set<string> }) {
  return (
    <ol className="months" aria-label="每個月的完成狀況">
      {Array.from({ length: 12 }, (_, i) => {
        const on = months.has(`${goal.year}-${String(i + 1).padStart(2, '0')}`)
        return (
          <li key={i} className={on ? 'on' : ''} aria-label={`${i + 1} 月${on ? '已完成' : '還沒記錄'}`}>
            {i + 1}
          </li>
        )
      })}
    </ol>
  )
}

function LogForm({ goal, now }: { goal: Goal; now: Date }) {
  const { toast } = useUI()
  const [date, setDate] = useState(ymd(now))
  const [made, setMade] = useState('')
  const [tries, setTries] = useState('')
  const [note, setNote] = useState('')
  const rate = goal.kind === 'rate'
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (rate && Number(made) > Number(tries)) return toast('投進不能比出手多', { bad: true })
    void put('goal_logs', {
      id: newId(),
      goal_id: goal.id,
      on_date: date,
      made: rate ? Number(made) : null,
      attempts: rate ? Number(tries) : null,
      note: note.trim() || null,
    })
    setMade('')
    setTries('')
    setNote('')
    toast('已記錄')
  }
  return (
    <form className="log-form" onSubmit={save}>
      <label>
        日期
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {rate && (
        <>
          <label>
            投進
            <input type="number" inputMode="numeric" min="0" step="1" required value={made} onChange={(e) => setMade(e.target.value)} />
          </label>
          <label>
            出手
            <input type="number" inputMode="numeric" min="1" step="1" required value={tries} onChange={(e) => setTries(e.target.value)} />
          </label>
        </>
      )}
      <label className="grow">
        {rate ? '備註' : '內容'}
        <input
          required={!rate}
          maxLength={200}
          placeholder={rate ? '場地、手感' : goal.kind === 'monthly' ? '例如書名' : '例如曲名'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <button>記錄</button>
    </form>
  )
}
