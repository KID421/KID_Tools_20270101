import { list, put, remove } from './db'
import { nextOccurrence } from './logic'
import type { Todo } from './types'

/** 完成待辦；重複的會自動排下一次。回傳復原用的函式 */
export function completeTodo(t: Todo) {
  const next = nextOccurrence(t, new Date())
  void put('todos', { id: t.id, done_at: new Date().toISOString() })
  // 編號由原待辦和日期組成，兩台裝置同時按完成也只會排一次
  const nextId = next && `${t.id.split('~')[0]}~${next.key}`
  const exists = nextId && list('todos').some((x) => x.id === nextId)
  if (next && nextId && !exists) {
    void put('todos', {
      id: nextId,
      title: t.title,
      note: t.note,
      priority: t.priority,
      goal_id: t.goal_id,
      repeat: t.repeat,
      repeat_day: next.repeat_day,
      due_on: next.due_on,
      remind_at: next.remind_at,
      done_at: null,
      deleted: false,
    })
  }
  return () => {
    void put('todos', { id: t.id, done_at: null })
    if (nextId && !exists) void remove('todos', nextId)
  }
}

export function snooze(t: Todo, minutes: number) {
  void put('todos', { id: t.id, remind_at: new Date(Date.now() + minutes * 60_000).toISOString() })
}
