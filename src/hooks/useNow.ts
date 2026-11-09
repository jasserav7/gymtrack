import { useEffect, useState } from 'react'

/**
 * Reloj para repintar. El valor mostrado se calcula siempre a partir de timestamps
 * (`endAt`, `startedAt`), así que si el intervalo se pausa en segundo plano no se pierde precisión:
 * al volver a la pestaña se recalcula de inmediato (`visibilitychange`).
 * `null` = sin intervalo.
 */
export function useNow(intervalMs: number | null): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (intervalMs === null) return
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [intervalMs])

  return now
}
