-- KID 工具：每分鐘檢查一次提醒。先執行 setup.sql，再執行這一份。
-- 沒有到期的提醒時不會呼叫後端，不會消耗免費額度。
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.schedule('kid-tools-remind', '* * * * *', $$
  select net.http_post(
    url := c.function_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', c.cron_secret),
    body := '{"action":"run"}'::jsonb
  )
  from public.kid_push_config c
  where c.id = 1 and c.function_url is not null and public.kid_has_due_reminders()
$$);
