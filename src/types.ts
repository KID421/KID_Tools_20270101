export interface Base {
  id: string
  created_at: string
  /** 最後修改時間（毫秒） */
  updated_at: number
  deleted: boolean
}

export type GoalKind = 'once' | 'steps' | 'count' | 'monthly' | 'rate'
export interface Goal extends Base {
  year: number
  title: string
  kind: GoalKind
  /** count：要幾個；rate：要達到的百分比 */
  target: number | null
  unit: string | null
  note: string | null
  position: number
  done_at: string | null
}

export interface GoalLog extends Base {
  goal_id: string
  on_date: string
  made: number | null
  attempts: number | null
  note: string | null
}

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly'
export interface Todo extends Base {
  title: string
  note: string | null
  priority: number
  due_on: string | null
  remind_at: string | null
  repeat: Repeat
  /** 每月重複時原本是幾號，遇到小月才不會越跑越前面 */
  repeat_day: number | null
  goal_id: string | null
  done_at: string | null
}

export interface Txn extends Base {
  kind: 'expense' | 'income'
  amount: number
  category: string
  method: string | null
  note: string | null
  on_date: string
}

export interface Pref extends Base {
  budget: number | null
}

export interface Tables {
  goals: Goal
  goal_logs: GoalLog
  todos: Todo
  txns: Txn
  prefs: Pref
}
export type TableName = keyof Tables
export const tableNames: TableName[] = ['goals', 'goal_logs', 'todos', 'txns', 'prefs']
