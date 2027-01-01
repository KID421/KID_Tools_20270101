import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface Toast {
  id: number
  text: string
  bad?: boolean
  action?: { label: string; run: () => void }
}
interface UI {
  toast: (text: string, opts?: { bad?: boolean; action?: Toast['action'] }) => void
  confirm: (title: string, body: string, ok: string) => Promise<boolean>
}
const UIContext = createContext<UI | null>(null)
// eslint-disable-next-line react/only-export-components
export const useUI = () => useContext(UIContext)!

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [ask, setAsk] = useState<{ title: string; body: string; ok: string; resolve: (v: boolean) => void } | null>(null)
  const next = useRef(1)
  const drop = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))

  const toast = useCallback<UI['toast']>((text, opts) => {
    const id = next.current++
    setToasts((t) => [...t.slice(-2), { id, text, ...opts }])
    setTimeout(() => drop(id), opts?.action || opts?.bad ? 6500 : 3000)
  }, [])
  const confirm = useCallback<UI['confirm']>(
    (title, body, ok) => new Promise((resolve) => setAsk({ title, body, ok, resolve })),
    [],
  )
  const answer = (v: boolean) => {
    ask?.resolve(v)
    setAsk(null)
  }

  return (
    <UIContext value={{ toast, confirm }}>
      {children}
      {ask && (
        <Sheet title={ask.title} onClose={() => answer(false)} small>
          <p className="muted">{ask.body}</p>
          <div className="actions">
            <button className="ghost" onClick={() => answer(false)}>
              取消
            </button>
            <button className="danger" autoFocus onClick={() => answer(true)}>
              {ask.ok}
            </button>
          </div>
        </Sheet>
      )}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}>
            <span>{t.text}</span>
            {t.action && (
              <button
                className="text"
                onClick={() => {
                  t.action!.run()
                  drop(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </UIContext>
  )
}

/** 手機從底部滑出，電腦置中的視窗 */
export function Sheet({
  title,
  onClose,
  children,
  small,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  small?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={small ? 'sheet small' : 'sheet'}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-in">
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="關閉" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Choices<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? 'chip on' : 'chip'}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
