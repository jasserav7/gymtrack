import { useEffect } from 'react'

interface WakeLockSentinelLike {
  release: () => Promise<void>
}

/** Mantiene la pantalla encendida mientras `active` (si el navegador soporta Wake Lock). */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinelLike | null = null
    let cancelled = false

    const request = async () => {
      try {
        const s = await (
          navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }
        ).wakeLock.request('screen')
        if (cancelled) void s.release()
        else sentinel = s
      } catch {
        /* denegado o no disponible: no pasa nada */
      }
    }

    // El navegador libera el bloqueo al ocultar la pestaña: se vuelve a pedir al regresar.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request()
    }

    void request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release()
    }
  }, [active])
}
