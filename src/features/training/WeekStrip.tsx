import { AnimatedNumber } from '../../components/AnimatedNumber'
import { formatInt } from '../../lib/format'
import type { WeekSummary } from '../../lib/week'

/** «Esta semana»: sesiones y volumen, y una fila L-D con los días entrenados. */
export function WeekStrip({ week }: { week: WeekSummary }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-zinc-400">
        <span className="display-num text-5xl leading-none text-zinc-50">
          <AnimatedNumber value={week.sessions} />
        </span>
        <span className="text-xl">{week.sessions === 1 ? 'sesión' : 'sesiones'}</span>
        <span aria-hidden="true">·</span>
        <span className="display-num text-5xl leading-none text-zinc-50">
          <AnimatedNumber value={Math.round(week.volumeKg)} format={formatInt} />
        </span>
        <span className="text-xl">kg</span>
      </p>
      <ul className="mt-5 grid grid-cols-7 gap-1.5" aria-label="Días de la semana">
        {week.days.map((d) => (
          <li key={d.key} className="flex flex-col items-center gap-2">
            <span className={`text-sm ${d.isToday ? 'font-bold text-zinc-50' : 'text-zinc-400'}`}>{d.label}</span>
            <span
              className={`flex aspect-square w-full max-w-11 items-center justify-center rounded-full transition-colors duration-300 ${
                d.trained ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800'
              } ${d.isToday ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-zinc-900' : ''}`}
              role="img"
              aria-label={`${d.label}${d.isToday ? ' (hoy)' : ''}: ${d.trained ? 'entrenaste' : 'sin entrenar'}`}
            >
              {d.trained && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
