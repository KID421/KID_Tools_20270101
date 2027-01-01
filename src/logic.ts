import type { Goal, GoalLog, Repeat, Todo, Txn } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** 本地時區的 YYYY-MM-DD */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function parseYmd(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** 給 <input type="datetime-local"> 用的本地時間 */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function dayDiff(from: string, to: string) {
  return Math.round((parseYmd(to).getTime() - parseYmd(from).getTime()) / 86400000)
}

export function dueLabel(due: string, today: string) {
  const n = dayDiff(today, due)
  if (n === 0) return '今天'
  if (n === 1) return '明天'
  if (n === -1) return '昨天'
  const [y, m, d] = due.split('-').map(Number)
  const date = `${m}/${d}`
  if (n < 0) return `${date}，過期 ${-n} 天`
  return y === Number(today.slice(0, 4)) ? date : `${y}/${date}`
}

export function remindLabel(iso: string, now: Date) {
  const d = new Date(iso)
  return `${dueLabel(ymd(d), ymd(now)).split('，')[0]} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function step(d: Date, repeat: Repeat, day: number) {
  const x = new Date(d)
  if (repeat === 'daily') x.setDate(x.getDate() + 1)
  if (repeat === 'weekly') x.setDate(x.getDate() + 7)
  if (repeat === 'monthly') {
    x.setDate(1)
    x.setMonth(x.getMonth() + 1)
    const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()
    x.setDate(Math.min(day, last))
  }
  return x
}

/** 完成一項重複的待辦後，下一次的截止日與提醒時間。逾期很久才完成時，直接跳到今天以後 */
export function nextOccurrence(t: Pick<Todo, 'due_on' | 'remind_at' | 'repeat' | 'repeat_day'>, now: Date) {
  if (t.repeat === 'none') return null
  const today = ymd(now)
  const remind = t.remind_at ? new Date(t.remind_at) : null
  const base = t.due_on ?? (remind ? ymd(remind) : today)
  const day = t.repeat_day ?? parseYmd(base).getDate()
  let next = parseYmd(base)
  do next = step(next, t.repeat, day)
  while (ymd(next) <= today)
  const due = ymd(next)
  let remind_at: string | null = null
  if (remind) {
    // 提醒和截止日保持原本相差的天數與時刻
    const r = parseYmd(due)
    r.setDate(r.getDate() + dayDiff(base, ymd(remind)))
    r.setHours(remind.getHours(), remind.getMinutes(), 0, 0)
    remind_at = r.toISOString()
  }
  return { due_on: t.due_on ? due : null, remind_at, repeat_day: day, key: due }
}

/** 截止日近的在前，沒有截止日的在後；同一天比優先度 */
export function byUrgency(a: Todo, b: Todo) {
  const x = a.due_on ?? (a.remind_at ? ymd(new Date(a.remind_at)) : '9999')
  const y = b.due_on ?? (b.remind_at ? ymd(new Date(b.remind_at)) : '9999')
  return x.localeCompare(y) || b.priority - a.priority || a.created_at.localeCompare(b.created_at)
}

/** 今天該看的：截止日到了，或提醒日到了 */
export function isForToday(t: Todo, now: Date) {
  if (t.done_at) return false
  const today = ymd(now)
  return Boolean((t.due_on && t.due_on <= today) || (t.remind_at && ymd(new Date(t.remind_at)) <= today))
}

export const isRinging = (t: Todo, now: number) =>
  !t.done_at && t.remind_at !== null && new Date(t.remind_at).getTime() <= now

// ---------- 年度目標 ----------
export interface Progress {
  /** 0 到 1 */
  value: number
  label: string
  done: boolean
}

export function goalProgress(g: Goal, logs: GoalLog[], todos: Todo[]): Progress {
  const mine = logs.filter((l) => l.goal_id === g.id)
  const finish = (value: number, label: string): Progress => {
    const done = g.done_at !== null || value >= 1
    return { value: done ? 1 : Math.max(0, value), label, done }
  }
  if (g.kind === 'once') return finish(0, g.done_at ? '完成了' : '還沒做')
  if (g.kind === 'steps') {
    const steps = todos.filter((t) => t.goal_id === g.id)
    const n = steps.filter((t) => t.done_at).length
    // 步驟做完不代表目標達成（之後可能再加步驟），要自己按完成
    if (!steps.length) return { value: g.done_at ? 1 : 0, label: g.done_at ? '完成了' : '還沒拆步驟', done: !!g.done_at }
    return { value: g.done_at ? 1 : n / steps.length, label: `${n} / ${steps.length} 步`, done: !!g.done_at }
  }
  if (g.kind === 'monthly') {
    const months = new Set(mine.filter((l) => l.on_date.startsWith(`${g.year}-`)).map((l) => l.on_date.slice(0, 7)))
    return finish(months.size / 12, `${months.size} / 12 個月`)
  }
  if (g.kind === 'count') {
    const target = g.target || 1
    return finish(mine.length / target, `${mine.length} / ${target} ${g.unit ?? '次'}`)
  }
  const rate = recentRate(mine)
  if (rate === null) return finish(0, `目標 ${g.target ?? 50}%`)
  return finish(rate / (g.target || 50), `近 5 次 ${Math.round(rate)}%`)
}

/** 最近 5 次紀錄合計的命中率（百分比） */
export function recentRate(logs: GoalLog[]) {
  const last = [...logs]
    .sort((a, b) => b.on_date.localeCompare(a.on_date) || b.created_at.localeCompare(a.created_at))
    .slice(0, 5)
  const tries = last.reduce((n, l) => n + (l.attempts ?? 0), 0)
  return tries ? (last.reduce((n, l) => n + (l.made ?? 0), 0) / tries) * 100 : null
}

/** 今年過了多少，0 到 1 */
export function yearElapsed(year: number, now: Date) {
  const a = new Date(year, 0, 1).getTime()
  const b = new Date(year + 1, 0, 1).getTime()
  return Math.min(1, Math.max(0, (now.getTime() - a) / (b - a)))
}

// ---------- 記帳 ----------
export const twd = (n: number) => `$${Math.round(n).toLocaleString('zh-TW')}`

export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split('-').map(Number)
  return ymd(new Date(y, m - 1 + n, 1)).slice(0, 7)
}

export function monthSummary(txns: Txn[], month: string) {
  const rows = txns.filter((t) => t.on_date.startsWith(month))
  const sum = (kind: Txn['kind']) => rows.filter((t) => t.kind === kind).reduce((n, t) => n + t.amount, 0)
  const cats = new Map<string, number>()
  for (const t of rows) if (t.kind === 'expense') cats.set(t.category, (cats.get(t.category) ?? 0) + t.amount)
  return {
    rows,
    expense: sum('expense'),
    income: sum('income'),
    categories: [...cats].sort((a, b) => b[1] - a[1]),
  }
}

export function toCsv(txns: Txn[]) {
  // 開頭是 = + - @ 的文字，Excel 會當成公式執行
  const cell = (v: string | number | null) => {
    const s = String(v ?? '')
    return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
  }
  const rows = [...txns]
    .sort((a, b) => a.on_date.localeCompare(b.on_date))
    .map((t) => [t.on_date, t.kind === 'income' ? '收入' : '支出', t.category, t.amount, t.method, t.note].map(cell).join(','))
  return `\uFEFF${['日期,類型,類別,金額,付款方式,備註', ...rows].join('\r\n')}`
}
