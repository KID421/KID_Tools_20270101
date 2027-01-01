import { useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { newId, put, remove, useTable } from '../db'
import { go } from '../hooks'
import { dueLabel, monthSummary, shiftMonth, twd, ymd } from '../logic'
import type { Txn } from '../types'
import { Choices, Sheet, useUI } from '../ui'
import { Budget } from './Today'

const expenseCats = ['飲食', '交通', '購物', '娛樂', '居家', '學習', '醫療', '遊戲開發', '其他']
const incomeCats = ['薪水', '教學', '接案', '獎金', '其他']
const methods = ['現金', '信用卡', '電子支付', '轉帳']

export function Ledger({ now }: { now: Date }) {
  const txns = useTable('txns')
  const budget = useTable('prefs')[0]?.budget ?? null
  const today = ymd(now)
  const [month, setMonth] = useState(today.slice(0, 7))
  const s = monthSummary(txns, month)
  const [y, m] = month.split('-').map(Number)
  const rows = [...s.rows].sort((a, b) => b.on_date.localeCompare(a.on_date) || b.created_at.localeCompare(a.created_at))
  const days = [...new Set(rows.map((t) => t.on_date))]
  const trend = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((k) => ({ key: k, sum: monthSummary(txns, k).expense }))
  const top = Math.max(...trend.map((t) => t.sum), 1)

  return (
    <>
      <div className="page-head">
        <h1>記帳</h1>
        <button onClick={() => go('ledger/new')}>
          <Plus size={18} /> 記一筆
        </button>
      </div>
      <div className="month-nav">
        <button className="icon" aria-label="上個月" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={20} />
        </button>
        <strong>
          {y} 年 {m} 月
        </strong>
        <button className="icon" aria-label="下個月" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={20} />
        </button>
        {month !== today.slice(0, 7) && (
          <button className="text" onClick={() => setMonth(today.slice(0, 7))}>
            回到本月
          </button>
        )}
      </div>

      <section className="sums">
        <div>
          <span>支出</span>
          <strong>{twd(s.expense)}</strong>
        </div>
        <div>
          <span>收入</span>
          <strong>{twd(s.income)}</strong>
        </div>
        <div>
          <span>結餘</span>
          <strong className={s.income < s.expense ? 'neg' : ''}>
            {s.income < s.expense ? '-' : ''}
            {twd(Math.abs(s.income - s.expense))}
          </strong>
        </div>
      </section>
      {budget !== null && budget > 0 && <Budget spent={s.expense} budget={budget} />}

      {(s.expense > 0 || trend.some((t) => t.sum > 0)) && (
        <div className="split even">
          <section>
            <h2>花在哪裡</h2>
            {s.categories.length === 0 && <p className="empty">這個月還沒有支出。</p>}
            <ul className="cats">
              {s.categories.map(([name, sum]) => (
                <li key={name}>
                  <span>{name}</span>
                  <span className="track">
                    <i style={{ width: `${(sum / s.categories[0][1]) * 100}%` }} />
                  </span>
                  <span className="num">{twd(sum)}</span>
                  <span className="num muted">{Math.round((sum / s.expense) * 100)}%</span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>近 6 個月支出</h2>
            <ul className="trend">
              {trend.map((t) => (
                <li key={t.key}>
                  <button
                    className={t.key === month ? 'month on' : 'month'}
                    aria-label={`${Number(t.key.slice(5))} 月支出 ${twd(t.sum)}`}
                    onClick={() => setMonth(t.key)}
                  >
                    <span className="bar-value num">{t.sum > 0 ? twd(t.sum) : ''}</span>
                    <i style={{ height: `${(t.sum / top) * 100}px` }} />
                    <span>{Number(t.key.slice(5))} 月</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <section>
        <h2>明細</h2>
        {rows.length === 0 && <p className="empty">這個月還沒有紀錄。花了錢就按「記一筆」。</p>}
        {days.map((d) => (
          <div key={d} className="day">
            <h3>{dueLabel(d, today).split('，')[0]}</h3>
            <ul>
              {rows
                .filter((t) => t.on_date === d)
                .map((t) => (
                  <li key={t.id}>
                    <button className="entry" onClick={() => go(`ledger/${t.id}`)}>
                      <span className="cat">{t.category}</span>
                      <span className="grow muted clip">{[t.note, t.method].filter(Boolean).join('、')}</span>
                      <span className={t.kind === 'income' ? 'num pos' : 'num'}>
                        {t.kind === 'income' ? '+' : ''}
                        {twd(t.amount)}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  )
}

export function TxnSheet({ txn, onClose }: { txn?: Txn; onClose: () => void }) {
  const { toast, confirm } = useUI()
  const [kind, setKind] = useState<Txn['kind']>(txn?.kind ?? 'expense')
  const [amount, setAmount] = useState(txn ? String(txn.amount) : '')
  const [category, setCategory] = useState(txn?.category ?? '飲食')
  const [method, setMethod] = useState(txn?.method ?? '')
  const [note, setNote] = useState(txn?.note ?? '')
  const [date, setDate] = useState(txn?.on_date ?? ymd(new Date()))
  const cats = kind === 'expense' ? expenseCats : incomeCats
  const options = cats.includes(category) ? cats : [category, ...cats]

  const save = (e: FormEvent) => {
    e.preventDefault()
    void put('txns', {
      id: txn?.id ?? newId(),
      kind,
      amount: Number(amount),
      category,
      method: method || null,
      note: note.trim() || null,
      on_date: date,
    })
    toast(txn ? '已儲存' : `已記錄${kind === 'expense' ? '支出' : '收入'} ${twd(Number(amount))}`)
    onClose()
  }
  return (
    <Sheet title={txn ? '編輯這筆帳' : '記一筆'} onClose={onClose}>
      <form onSubmit={save}>
        <Choices
          label="類型"
          value={kind}
          onChange={(k) => {
            setKind(k)
            setCategory((k === 'expense' ? expenseCats : incomeCats)[0])
          }}
          options={[
            { value: 'expense', label: '支出' },
            { value: 'income', label: '收入' },
          ]}
        />
        <label className="amount">
          金額
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="999999999"
            step="1"
            required
            autoFocus={!txn}
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <div className="field">
          <span>類別</span>
          <Choices label="類別" value={category} onChange={setCategory} options={options.map((c) => ({ value: c, label: c }))} />
        </div>
        <div className="field">
          <span>付款方式</span>
          <Choices
            label="付款方式"
            value={method}
            onChange={(v) => setMethod(v === method ? '' : v)}
            options={methods.map((c) => ({ value: c, label: c }))}
          />
        </div>
        <div className="two">
          <label>
            日期
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            備註
            <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <div className="actions">
          {txn && (
            <button
              type="button"
              className="ghost bad"
              onClick={async () => {
                if (!(await confirm('刪除這筆帳？', `${txn.category} ${twd(txn.amount)} 會從所有裝置移除。`, '刪除'))) return
                void remove('txns', txn.id)
                onClose()
              }}
            >
              刪除
            </button>
          )}
          <button type="submit">{txn ? '儲存' : '記錄'}</button>
        </div>
      </form>
    </Sheet>
  )
}
