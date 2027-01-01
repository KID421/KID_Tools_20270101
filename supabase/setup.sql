-- KID 工具：資料庫設定
-- 在 Supabase 專案的 SQL Editor 整份貼上執行。重複執行不會弄壞資料。
-- 所有名稱都以 kid_ 開頭，可以和其他工具共用一個專案。

-- ---------- 資料表 ----------
-- 每張表共用的欄位：
--   updated_at  裝置上最後修改的時間（毫秒），兩台裝置改到同一筆時，較新的算數
--   server_at   伺服器收到的時間，其他裝置用它判斷有哪些新資料要下載
--   deleted     刪除只做記號，其他裝置才知道要跟著刪
create table if not exists public.kid_goals (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  year int not null,
  title text not null,
  kind text not null check (kind in ('once', 'steps', 'count', 'monthly', 'rate')),
  target numeric,
  unit text,
  note text,
  position double precision not null default 0,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.kid_goal_logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  goal_id text not null,
  on_date date not null,
  made int,
  attempts int,
  note text,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.kid_todos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  title text not null,
  note text,
  priority int not null default 0,
  due_on date,
  remind_at timestamptz,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  repeat_day int,
  goal_id text,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.kid_txns (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('expense', 'income')),
  amount numeric not null check (amount > 0),
  category text not null,
  method text,
  note text,
  on_date date not null,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.kid_prefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  budget numeric,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

-- 較舊的修改不能蓋掉較新的
create or replace function public.kid_keep_newest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;

-- ---------- 權限：只有登入的本人看得到自己的資料 ----------
do $$
declare t text;
begin
  foreach t in array array['kid_goals', 'kid_goal_logs', 'kid_todos', 'kid_txns', 'kid_prefs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop trigger if exists keep_newest on public.%I', t);
    execute format('create trigger keep_newest before insert or update on public.%I for each row execute function public.kid_keep_newest()', t);
    execute format('create index if not exists %I on public.%I (user_id, server_at)', t || '_sync', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- 推播提醒 ----------
create table if not exists public.kid_push_subs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
alter table public.kid_push_subs enable row level security;
drop policy if exists own_rows on public.kid_push_subs;
create policy own_rows on public.kid_push_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.kid_push_subs from anon;
grant select, insert, update, delete on public.kid_push_subs to authenticated;
grant select, delete on public.kid_push_subs to service_role;

-- 已經送出的提醒，同一個時間只送一次
create table if not exists public.kid_sent_reminders (
  user_id uuid not null references auth.users (id) on delete cascade,
  todo_id text not null,
  remind_at timestamptz not null,
  primary key (user_id, todo_id, remind_at)
);
alter table public.kid_sent_reminders enable row level security;
revoke all on public.kid_sent_reminders from anon, authenticated;

-- 推播金鑰與內部設定，只有後端讀得到
create table if not exists public.kid_push_config (
  id int primary key default 1 check (id = 1),
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  function_url text,
  site text,
  vapid_public text,
  vapid_private jsonb
);
alter table public.kid_push_config enable row level security;
revoke all on public.kid_push_config from anon, authenticated;
grant select, update on public.kid_push_config to service_role;
insert into public.kid_push_config (id) values (1) on conflict do nothing;

create or replace function public.kid_has_due_reminders() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.kid_todos t
    where t.remind_at <= now() and t.remind_at > now() - interval '1 day'
      and t.done_at is null and not t.deleted
      and not exists (
        select 1 from public.kid_sent_reminders s
        where s.user_id = t.user_id and s.todo_id = t.id and s.remind_at = t.remind_at)
  )
$$;

-- 取出該送的提醒，並同時記下已送出
create or replace function public.kid_claim_due_reminders()
returns table (user_id uuid, todo_id text, title text, note text)
language sql security definer set search_path = '' as $$
  with claimed as (
    insert into public.kid_sent_reminders (user_id, todo_id, remind_at)
    select t.user_id, t.id, t.remind_at from public.kid_todos t
    where t.remind_at <= now() and t.remind_at > now() - interval '1 day'
      and t.done_at is null and not t.deleted
    on conflict do nothing
    returning kid_sent_reminders.user_id, kid_sent_reminders.todo_id
  )
  select t.user_id, t.id, t.title, t.note
  from claimed c join public.kid_todos t on t.user_id = c.user_id and t.id = c.todo_id
$$;
revoke all on function public.kid_has_due_reminders() from public, anon, authenticated;
revoke all on function public.kid_claim_due_reminders() from public, anon, authenticated;
grant execute on function public.kid_claim_due_reminders() to service_role;
