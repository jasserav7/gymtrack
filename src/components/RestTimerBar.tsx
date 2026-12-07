import { useEffect, useRef } from 'react'
import { repos, useRestTimer } from '../hooks/data'
import { useNow } from '../hooks/useNow'
import { isSoundStyle } from '../lib/sounds'
import { playBeep, vibrate } from '../platform/audio'
import { cancelRestPush, scheduleRestPush } from '../platform/push'
import { cancelRestNotification, scheduleRestNotification, showRestNotification } from '../platform/notify'
import { adjustTimer, formatClock, isFinished, remainingFraction, remainingSec } from '../lib/timer'

/** Aviso al terminar. Si ya pasó hace mucho (app en segundo plano/bloqueada), no suena a destiempo. */
const LATE_NOTIFY_LIMIT_MS = 5000

/** `navHidden`: en la pantalla de sesión (móvil) se oculta la navegación inferior y la barra queda pegada al fondo. */
export function RestTimerBar({ navHidden = false }: { navHidden?: boolean }) {
  const timer = useRestTimer()
  const now = useNow(timer ? 250 : null)
  const firedFor = useRef<number | null>(null)
  const endAt = timer?.endAt

  useEffect(() => {
    if (endAt === undefined || firedFor.current === endAt) return
    const fire = async () => {
      firedFor.current = endAt
      const settings = await repos.settings.get()
      if (settings?.timerSound ?? true) playBeep(isSoundStyle(settings?.timerSoundStyle) ? settings.timerSoundStyle : undefined)
      if (settings?.timerVibration ?? true) vibrate()
      // Con la app oculta o el teléfono bloqueado, vibrar desde la página no funciona: lo hace la notificación del sistema.
      if (document.visibilityState === 'hidden' && (settings?.timerNotification ?? true)) {
        await showRestNotification()
        void cancelRestNotification() // ya se avisó: el service worker no debe repetirlo
      }
      // Con la app a la vista ya sonó aquí: el push del servidor sobra.
      if (document.visibilityState === 'visible') void cancelRestPush()
    }
    const delay = endAt - Date.now()
    if (delay < -LATE_NOTIFY_LIMIT_MS) {
      firedFor.current = endAt
      return
    }
    const id = setTimeout(() => void fire(), Math.max(0, delay))
    return () => clearTimeout(id)
  }, [endAt])

  // Respaldo en el service worker: si la página se congela en segundo plano, él espera hasta `endAt` y avisa.
  // Cada cambio de `endAt` (empezar, ±15 s) reprograma; sin descanso (saltar, terminar) se cancela.
  useEffect(() => {
    if (endAt === undefined) {
      void cancelRestNotification()
      void cancelRestPush()
      return
    }
    void repos.settings.get().then((settings) => {
      if (settings?.timerNotification ?? true) {
        void scheduleRestNotification(endAt)
        void scheduleRestPush(endAt) // iPhone: el servidor avisa con la app en segundo plano
      }
    })
  }, [endAt])

  if (!timer) return null

  const finished = isFinished(timer.endAt, now)
  const secs = remainingSec(timer.endAt, now)
  const fraction = remainingFraction(timer, now)
  const save = (state: typeof timer) => repos.restTimer.set(state)

  return (
    <div
      data-section="train"
      className={`vt-timer timer-in fixed inset-x-3 z-20 overflow-hidden rounded-3xl border border-zinc-700/70 bg-zinc-900/95 shadow-2xl backdrop-blur md:left-[calc(14rem+0.75rem)] ${finished ? 'timer-done' : ''} ${
        navHidden ? 'bottom-[calc(0.75rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-3'
      }`}
      role="timer"
      aria-label="Descanso"
    >
      {/* Línea de progreso arriba, como en Hevy */}
      <div className="h-1 bg-zinc-800" aria-hidden="true">
        <div className="h-full bg-emerald-400" style={{ width: `${fraction * 100}%`, transition: 'width 300ms linear' }} />
      </div>
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        {finished ? (
          <>
            <div className="display-label flex-1 text-center !text-2xl text-emerald-400">¡Listo!</div>
            <button type="button" className="btn btn-primary min-h-12 px-6 text-base" onClick={() => void repos.restTimer.clear()}>
              Cerrar
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn min-h-12 px-4 text-base"
              aria-label="Restar 15 segundos"
              onClick={() => void save({ ...timer, ...adjustTimer(timer, -15, Date.now()) })}
            >
              −15
            </button>
            <div className="display-num flex-1 text-center text-4xl tabular-nums" aria-live="off">
              {formatClock(secs)}
            </div>
            <button
              type="button"
              className="btn min-h-12 px-4 text-base"
              aria-label="Sumar 15 segundos"
              onClick={() => void save({ ...timer, ...adjustTimer(timer, 15, Date.now()) })}
            >
              +15
            </button>
            <button type="button" className="btn btn-primary min-h-12 px-5 text-base" onClick={() => void repos.restTimer.clear()}>
              Saltar
            </button>
          </>
        )}
      </div>
      {finished && (
        <span className="sr-only" role="status">
          Descanso terminado
        </span>
      )}
    </div>
  )
}
