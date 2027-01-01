import { useEffect, useRef, useState, type FormEvent } from 'react'
import { exportAll, importAll, list, put, useTable } from '../db'
import { useInstall } from '../hooks'
import { toCsv, ymd } from '../logic'
import { disablePush, enablePush, isStandalone, pushState, testPush, type PushState } from '../push'
import { signOut, supabase, sync, unsynced, useSync } from '../sync'
import { useUI } from '../ui'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export function Settings() {
  return (
    <>
      <h1>設定</h1>
      <div className="settings">
        <Account />
        <Push />
        <Install />
        <BudgetForm />
        <Backup />
      </div>
    </>
  )
}

function Account() {
  const s = useSync()
  const { toast, confirm } = useUI()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  if (!supabase)
    return (
      <section>
        <h2>同步</h2>
        <p>資料目前只存在這台裝置。接上雲端資料庫後，手機和電腦會自動同步。</p>
      </section>
    )
  if (s.session)
    return (
      <section>
        <h2>同步</h2>
        <p>已登入 {s.session.user.email}</p>
        <p className={s.error ? 'bad' : 'muted'}>
          {s.error ?? (s.syncing ? '同步中' : s.lastAt ? `上次同步 ${new Date(s.lastAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}` : '尚未同步')}
        </p>
        <div className="row">
          <button className="ghost" disabled={s.syncing} onClick={() => void sync()}>
            立即同步
          </button>
          <button
            className="ghost"
            onClick={async () => {
              await sync()
              const n = unsynced()
              const body = n
                ? `有 ${n} 筆修改還沒上傳，登出後會遺失。建議先連上網路同步。`
                : '這台裝置上的資料會清除，雲端的資料會保留，重新登入就會回來。'
              if (!(await confirm('登出這台裝置？', body, '登出'))) return
              await disablePush().catch(() => {})
              await signOut()
            }}
          >
            登出
          </button>
        </div>
      </section>
    )
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase!.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) toast(/invalid/i.test(error.message) ? '信箱或密碼不正確' : `登入失敗：${error.message}`, { bad: true })
    else toast('已登入，開始同步')
  }
  return (
    <section>
      <h2>登入後同步</h2>
      <p className="muted">手機和電腦登入同一個帳號，資料就會一樣。</p>
      <form onSubmit={submit}>
        <label>
          信箱
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          密碼
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button disabled={busy}>{busy ? '登入中' : '登入'}</button>
      </form>
    </section>
  )
}

function Push() {
  const { session } = useSync()
  const { toast } = useUI()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void pushState().then(setState)
  }, [])
  const run = async (job: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await job()
      toast(ok)
    } catch (e) {
      toast((e as Error).message, { bad: true })
    }
    setState(await pushState())
    setBusy(false)
  }
  return (
    <section>
      <h2>提醒通知</h2>
      {!session && <p>登入後才能在關掉 App 時收到提醒。現在只有開著 App 時會提醒。</p>}
      {session && state === 'ios-install' && <p>iPhone 要先加到主畫面，再從主畫面打開，才能開啟通知。</p>}
      {session && state === 'unsupported' && <p>這個瀏覽器不支援通知，請改用 Chrome、Edge 或 Safari。</p>}
      {session && state === 'denied' && <p>通知被封鎖了。請到瀏覽器或手機的設定，允許 KID 工具傳送通知。</p>}
      {session && state === 'off' && (
        <>
          <p>開啟後，就算沒打開 App，時間到也會跳通知。每台裝置要各開一次。</p>
          <button disabled={busy} onClick={() => void run(enablePush, '這台裝置會收到提醒')}>
            開啟通知
          </button>
        </>
      )}
      {session && state === 'on' && (
        <>
          <p>這台裝置會收到提醒。</p>
          <div className="row">
            <button
              className="ghost"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!(await testPush())) throw new Error('沒有送出任何通知，請關閉通知後再開啟一次')
                }, '已送出測試通知')
              }
            >
              傳送測試通知
            </button>
            <button className="ghost" disabled={busy} onClick={() => void run(disablePush, '這台裝置不再收到提醒')}>
              關閉通知
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Install() {
  const install = useInstall()
  if (isStandalone()) return null
  return (
    <section>
      <h2>安裝到手機和電腦</h2>
      {install ? (
        <button onClick={install}>安裝 KID 工具</button>
      ) : (
        <ul className="plain">
          <li>電腦：用 Chrome 或 Edge 打開，按網址列右邊的安裝圖示。</li>
          <li>Android：用 Chrome 打開，從選單選「加到主畫面」。</li>
          <li>iPhone：用 Safari 打開，按「分享」，選「加入主畫面」。</li>
        </ul>
      )}
    </section>
  )
}

function BudgetForm() {
  const pref = useTable('prefs')[0]
  const { toast } = useUI()
  const [value, setValue] = useState(String(pref?.budget ?? ''))
  return (
    <section>
      <h2>每月預算</h2>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault()
          void put('prefs', { id: 'main', budget: value ? Number(value) : null })
          toast(value ? '已儲存預算' : '已取消預算')
        }}
      >
        <input aria-label="每月預算" type="number" inputMode="numeric" min="1" step="1" placeholder="不設定" value={value} onChange={(e) => setValue(e.target.value)} />
        <button>儲存</button>
      </form>
    </section>
  )
}

function Backup() {
  const { toast } = useUI()
  const file = useRef<HTMLInputElement>(null)
  const today = ymd(new Date())
  return (
    <section>
      <h2>備份</h2>
      <div className="row">
        <button className="ghost" onClick={() => download(`KID工具備份-${today}.json`, exportAll(), 'application/json')}>
          下載備份
        </button>
        <button className="ghost" onClick={() => file.current!.click()}>
          匯入備份
        </button>
        <button className="ghost" onClick={() => download(`KID記帳-${today}.csv`, toCsv(list('txns')), 'text/csv')}>
          匯出記帳（Excel）
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            toast(`已匯入 ${await importAll(await f.text())} 筆資料`)
          } catch (err) {
            toast(err instanceof SyntaxError ? '這個檔案打不開，請選 KID 工具的備份檔' : (err as Error).message, { bad: true })
          }
        }}
      />
    </section>
  )
}
