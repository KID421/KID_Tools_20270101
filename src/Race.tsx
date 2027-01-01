import { Check } from 'lucide-react'
import { useTable } from './db'
import { go } from './hooks'
import { goalProgress, yearElapsed } from './logic'
import type { Goal } from './types'

/** 所有目標共用一條年度時間軸：長條是進度，直線是今天 */
export function Race({ goals, year, now }: { goals: Goal[]; year: number; now: Date }) {
  const logs = useTable('goal_logs')
  const todos = useTable('todos')
  const elapsed = yearElapsed(year, now)
  const month = now.getFullYear() === year ? now.getMonth() : -1
  return (
    <div className="race" style={{ ['--today' as string]: elapsed }}>
      <div className="race-axis" aria-hidden="true">
        <span />
        <div>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={i === month ? 'on' : ''}>
              {i + 1}
            </span>
          ))}
        </div>
        <span />
      </div>
      <ul>
        {goals.map((g) => {
          const p = goalProgress(g, logs, todos)
          const paced = (g.kind === 'monthly' || g.kind === 'count') && !p.done
          const gap = p.value - elapsed
          return (
            <li key={g.id}>
              <button className={p.done ? 'lane done' : 'lane'} onClick={() => go(`goals/${g.id}`)}>
                <span className="lane-title">{g.title}</span>
                <span
                  className="track"
                  role="progressbar"
                  aria-label={`${g.title} 的進度`}
                  aria-valuenow={Math.round(p.value * 100)}
                >
                  <i style={{ width: `${p.value * 100}%` }} />
                </span>
                <span className="lane-label">
                  {p.done && <Check size={14} strokeWidth={3} />}
                  {p.label}
                  {paced && gap < -1 / 12 && <em>落後</em>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
