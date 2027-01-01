import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dueLabel, goalProgress, monthSummary, nextOccurrence, shiftMonth, toCsv, yearElapsed } from '../src/logic.ts'
import type { Goal, GoalLog, Todo, Txn } from '../src/types.ts'

const base = { id: 'x', created_at: '', updated_at: 0, deleted: false }
const goal = (g: Partial<Goal>): Goal => ({ ...base, id: 'g', year: 2027, title: '', kind: 'once', target: null, unit: null, note: null, position: 0, done_at: null, ...g })
const log = (l: Partial<GoalLog>): GoalLog => ({ ...base, goal_id: 'g', on_date: '2027-01-01', made: null, attempts: null, note: null, ...l })
const todo = (t: Partial<Todo>): Todo => ({ ...base, title: '', note: null, priority: 0, due_on: null, remind_at: null, repeat: 'none', repeat_day: null, goal_id: 'g', done_at: null, ...t })

test('每月 31 號的待辦遇到小月不會越跑越前面', () => {
  const feb = nextOccurrence(todo({ due_on: '2027-01-31', repeat: 'monthly' }), new Date(2027, 0, 31, 12))!
  assert.equal(feb.due_on, '2027-02-28')
  const mar = nextOccurrence(todo({ ...feb, repeat: 'monthly' }), new Date(2027, 1, 28, 12))!
  assert.equal(mar.due_on, '2027-03-31')
})

test('逾期很久才完成，下一次排在今天之後，提醒保持原本的時刻', () => {
  const remind = new Date(2026, 11, 31, 20, 30).toISOString() // 截止日前一天晚上
  const n = nextOccurrence(todo({ due_on: '2027-01-01', remind_at: remind, repeat: 'weekly' }), new Date(2027, 0, 20))!
  assert.equal(n.due_on, '2027-01-22')
  assert.equal(new Date(n.remind_at!).getTime(), new Date(2027, 0, 21, 20, 30).getTime())
})

test('只有提醒時間的每天待辦，不會多出截止日', () => {
  const n = nextOccurrence(todo({ remind_at: new Date(2027, 0, 1, 9).toISOString(), repeat: 'daily' }), new Date(2027, 0, 1, 10))!
  assert.equal(n.due_on, null)
  assert.equal(new Date(n.remind_at!).getTime(), new Date(2027, 0, 2, 9).getTime())
})

test('目標進度', () => {
  assert.equal(goalProgress(goal({ kind: 'monthly' }), [log({ on_date: '2027-01-03' }), log({ on_date: '2027-01-20' }), log({ on_date: '2026-12-01' })], []).label, '1 / 12 個月')
  assert.equal(goalProgress(goal({ kind: 'count', target: 3, unit: '首' }), [log({}), log({}), log({})], []).done, true)
  const shots = goalProgress(goal({ kind: 'rate', target: 50 }), [log({ made: 4, attempts: 10 }), log({ made: 3, attempts: 20, on_date: '2026-01-01' })], [])
  assert.equal(shots.label, '近 5 次 23%')
  assert.equal(shots.done, false)
  const steps = goalProgress(goal({ kind: 'steps' }), [], [todo({ done_at: 'x' }), todo({ done_at: 'x' })])
  assert.deepEqual([steps.label, steps.done], ['2 / 2 步', false])
})

test('日期與年度', () => {
  assert.equal(dueLabel('2026-12-31', '2027-01-01'), '昨天')
  assert.equal(dueLabel('2026-12-29', '2027-01-01'), '12/29，過期 3 天')
  assert.equal(dueLabel('2028-01-05', '2027-01-01'), '2028/1/5')
  assert.equal(shiftMonth('2027-01', -1), '2026-12')
  assert.equal(yearElapsed(2027, new Date(2026, 5, 1)), 0)
  assert.equal(yearElapsed(2027, new Date(2028, 5, 1)), 1)
})

test('記帳加總與匯出', () => {
  const t = (x: Partial<Txn>): Txn => ({ ...base, kind: 'expense', amount: 100, category: '飲食', method: null, note: null, on_date: '2027-01-02', ...x })
  const s = monthSummary([t({}), t({ category: '交通', amount: 300 }), t({ kind: 'income', amount: 1000 }), t({ on_date: '2026-12-31' })], '2027-01')
  assert.deepEqual([s.expense, s.income, s.categories[0]], [400, 1000, ['交通', 300]])
  const csv = toCsv([t({ note: '=1+1, "x"' })])
  assert.ok(csv.startsWith('\uFEFF'))
  assert.ok(csv.includes(`"'=1+1, ""x"""`))
})
