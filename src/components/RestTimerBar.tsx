import { useEffect, useRef } from 'react'
import { repos, useRestTimer } from '../hooks/data'
import { useNow } from '../hooks/useNow'
import { playBeep, vibrate } from '../platform/audio'
import { adjustTimer, formatClock, isFinished, remainingFraction, remainingSec } from '../lib/timer'

/** Aviso al terminar. Si ya pasó hace mucho (app en segundo plano/bloqueada), no suena a destiempo. */
const LATE_NOTIFY_LIMIT_MS = 5000

export function RestTimerBar() {
  const timer = useRestTimer()
  const now = useNow(timer ? 250 : null)
  const firedFor = useRef<number | null>(null)
  const endAt = timer?.endAt

  useEffect(() => {
    if (endAt === undefined || firedFor.current === endAt) return
    const fire = async () => {
      firedFor.current = endAt
      const settings = await repos.settings.get()
      if (settings?.timerSound ?? true) playBeep()
      if (settings?.timerVibration ?? true) vibrate()
    }
    const delay = endAt - Date.now()
    if (delay < -LATE_NOTIFY_LIMIT_MS) {
      firedFor.current = endAt
      return
    }
    const id = setTimeout(() => void fire(), Math.max(0, delay))
    return () => clearTimeout(id)
  }, [endAt])

  if (!timer) return null

  const finished = isFinished(timer.endAt, now)
  const secs = remainingSec(timer.endAt, now)
  const fraction = remainingFraction(timer, now)
  const save = (state: typeof timer) => repos.restTimer.set(state)

  return (
    <div
      className="fixed inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-zinc-700 bg-zinc-900 p-3 shadow-xl md:bottom-4 md:left-60 md:right-4 md:mx-auto md:max-w-md"
      role="timer"
      aria-label="Descanso"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-zinc-400">{finished ? 'Descanso' : 'Descansando'}</div>
          <div
            className={`text-3xl font-bold tabular-nums ${finished ? 'text-emerald-400' : ''}`}
            aria-live="off"
          >
            {finished ? '¡Listo!' : formatClock(secs)}
          </div>
        </div>
        {finished ? (
          <button type="button" className="btn btn-primary" onClick={() => void repos.restTimer.clear()}>
            Cerrar
          </button>
        ) : (
          <div className="flex gap-1">
            <button
              type="button"
              className="btn px-3"
              aria-label="Restar 15 segundos"
              onClick={() => void save({ ...timer, ...adjustTimer(timer, -15, Date.now()) })}
            >
              −15
            </button>
            <button
              type="button"
              className="btn px-3"
              aria-label="Sumar 15 segundos"
              onClick={() => void save({ ...timer, ...adjustTimer(timer, 15, Date.now()) })}
            >
              +15
            </button>
            <button type="button" className="btn px-3" onClick={() => void repos.restTimer.clear()}>
              Saltar
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${fraction * 100}%` }} />
      </div>
      {finished && <span className="sr-only" role="status">Descanso terminado</span>}
    </div>
  )
}
