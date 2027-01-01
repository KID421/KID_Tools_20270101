// KID 工具的推播後端。部署時要關掉 Verify JWT，因為排程是用 x-cron-secret 驗證
import { createClient } from 'npm:@supabase/supabase-js@2'
import { newVapid, send, type Sub, type Vapid } from './webpush.ts'

const url = Deno.env.get('SUPABASE_URL')!
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

interface Config {
  cron_secret: string
  site: string | null
  vapid_public: string | null
  vapid_private: JsonWebKey | null
}

async function config(): Promise<Config> {
  const { data, error } = await admin.from('kid_push_config').select('*').eq('id', 1).single()
  if (error) throw error
  return data as Config
}

/** 第一次使用時建立推播金鑰；同時有兩台裝置要求時，只留先寫入的那一組 */
async function ready(site: string | null): Promise<Config> {
  const c = await config()
  if (!c.vapid_public) {
    const v = await newVapid()
    const { error } = await admin
      .from('kid_push_config')
      .update({ vapid_public: v.publicKey, vapid_private: v.privateJwk })
      .eq('id', 1)
      .is('vapid_public', null)
    if (error) throw error
  }
  const { error } = await admin
    .from('kid_push_config')
    .update({ function_url: `${url}/functions/v1/kid-remind`, ...(site?.startsWith('https://') ? { site } : {}) })
    .eq('id', 1)
  if (error) throw error
  return config()
}

async function sendTo(userId: string, payload: unknown, c: Config) {
  if (!c.vapid_public || !c.vapid_private) return 0
  const vapid: Vapid = { publicKey: c.vapid_public, privateJwk: c.vapid_private }
  const { data } = await admin.from('kid_push_subs').select('endpoint, p256dh, auth').eq('user_id', userId)
  let ok = 0
  for (const sub of (data ?? []) as Sub[]) {
    try {
      const go = () => send(sub, payload, vapid, c.site ?? 'https://github.com')
      let status = await go()
      if (status === 429 || status >= 500) status = await go()
      if (status === 404 || status === 410) {
        await admin.from('kid_push_subs').delete().eq('user_id', userId).eq('endpoint', sub.endpoint)
      } else if (status < 300) ok++
      else console.error('push failed', status)
    } catch (e) {
      console.error('push failed', e)
    }
  }
  return ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action } = await req.json().catch(() => ({ action: '' }))

    if (action === 'run') {
      const c = await config()
      if (req.headers.get('x-cron-secret') !== c.cron_secret) return reply({ error: 'unauthorized' }, 401)
      const { data, error } = await admin.rpc('kid_claim_due_reminders')
      if (error) throw error
      let sent = 0
      for (const r of data as { user_id: string; todo_id: string; title: string; note: string | null }[]) {
        sent += await sendTo(r.user_id, { title: r.title, body: (r.note ?? '').slice(0, 200), id: r.todo_id }, c)
      }
      return reply({ sent })
    }

    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
    const { data: auth } = await admin.auth.getUser(token)
    if (!auth.user) return reply({ error: 'unauthorized' }, 401)
    if (action === 'key') return reply({ key: (await ready(req.headers.get('origin'))).vapid_public })
    if (action === 'test') {
      const sent = await sendTo(auth.user.id, { title: '推播測試成功', body: '之後的提醒會像這樣跳出來。' }, await config())
      return reply({ sent })
    }
    return reply({ error: 'unknown action' }, 400)
  } catch (e) {
    console.error(e)
    return reply({ error: 'server error' }, 500)
  }
})
