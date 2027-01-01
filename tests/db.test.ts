import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const setup = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8')

async function as<T>(role: string, uid: string, run: () => Promise<T>) {
  await db.exec(`set role ${role}; select set_config('request.uid', '${uid}', false)`)
  try {
    return await run()
  } finally {
    await db.exec('reset role')
  }
}

before(async () => {
  // 模擬 Supabase 內建的角色與登入資料，包含它預設給新資料表的權限
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
    insert into auth.users values ('${A}'), ('${B}');
  `)
  await db.exec(setup)
  await db.exec(setup) // 重複執行也不能出錯
})

test('只看得到自己的資料，也不能寫到別人名下', async () => {
  await as('authenticated', A, () => db.query(`insert into kid_txns (id, kind, amount, category, on_date, updated_at) values ('t1', 'expense', 100, '飲食', '2027-01-01', 1)`))
  assert.equal((await as('authenticated', B, () => db.query('select * from kid_txns'))).rows.length, 0)
  assert.equal((await as('authenticated', A, () => db.query('select * from kid_txns'))).rows.length, 1)
  await assert.rejects(
    as('authenticated', B, () => db.query(`insert into kid_todos (user_id, id, title, updated_at) values ('${A}', 'x', 'x', 1)`)),
    /row-level security/,
  )
})

test('沒登入的人和一般帳號碰不到資料與推播金鑰', async () => {
  for (const t of ['kid_goals', 'kid_goal_logs', 'kid_todos', 'kid_txns', 'kid_prefs', 'kid_push_subs', 'kid_sent_reminders', 'kid_push_config']) {
    await assert.rejects(as('anon', '', () => db.query(`select * from ${t}`)), /permission denied/, t)
  }
  for (const q of ['select * from kid_push_config', 'select * from kid_sent_reminders', 'select * from kid_claim_due_reminders()', 'select kid_has_due_reminders()']) {
    await assert.rejects(as('authenticated', A, () => db.query(q)), /permission denied/, q)
  }
})

test('較舊的修改不會蓋掉較新的', async () => {
  const up = (title: string, at: number) =>
    as('authenticated', A, () =>
      db.query(`insert into kid_todos (id, title, updated_at) values ('k', $1, $2) on conflict (user_id, id) do update set title = excluded.title, updated_at = excluded.updated_at`, [title, at]),
    )
  await up('新', 20)
  await up('舊', 10)
  assert.deepEqual((await db.query(`select title from kid_todos where id = 'k'`)).rows, [{ title: '新' }])
})

test('到時間的提醒只送一次，改時間後會再送', async () => {
  const claim = () => as('service_role', '', async () => (await db.query<{ todo_id: string }>('select todo_id from kid_claim_due_reminders()')).rows.map((r) => r.todo_id))
  await db.exec(`insert into kid_todos (user_id, id, title, remind_at, done_at, deleted, updated_at) values
    ('${A}', 'due', 'a', now() - interval '1 minute', null, false, 1),
    ('${A}', 'later', 'b', now() + interval '1 hour', null, false, 1),
    ('${A}', 'done', 'c', now() - interval '1 minute', now(), false, 1),
    ('${A}', 'gone', 'd', now() - interval '1 minute', null, true, 1),
    ('${A}', 'old', 'e', now() - interval '3 days', null, false, 1)`)
  const due = async () => (await db.query<{ d: boolean }>('select kid_has_due_reminders() d')).rows[0].d
  assert.equal(await due(), true)
  assert.deepEqual(await claim(), ['due'])
  assert.equal(await due(), false)
  assert.deepEqual(await claim(), [])
  await db.exec(`update kid_todos set remind_at = now() - interval '5 seconds', updated_at = 2 where id = 'due'`)
  assert.deepEqual(await claim(), ['due'])
})
