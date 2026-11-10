import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

/** Cada cuánto se pregunta al servidor si hay una versión nueva mientras la app sigue abierta. */
const CHECK_EVERY_MS = 30 * 60 * 1000

/**
 * Aviso de «versión nueva disponible». El service worker nuevo se instala en segundo plano y queda en espera;
 * `update()` lo activa y recarga la página. Así la app no se cambia sola a mitad de un entrenamiento.
 * En desarrollo no hay service worker y no pasa nada.
 */
export function useAppUpdate(): { available: boolean; update: () => void; dismiss: () => void } {
  const [available, setAvailable] = useState(false)
  const updater = useRef<((reload?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    let timer: number | undefined
    let registration: ServiceWorkerRegistration | undefined
    const check = () => {
      if (navigator.onLine) void registration?.update().catch(() => undefined)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    updater.current = registerSW({
      onNeedRefresh: () => setAvailable(true),
      onRegisteredSW: (_url, reg) => {
        registration = reg
        timer = window.setInterval(check, CHECK_EVERY_MS)
      },
    })
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return {
    available,
    update: () => void updater.current?.(true),
    dismiss: () => setAvailable(false),
  }
}
