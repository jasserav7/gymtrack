import { useCallback, useEffect, useState } from 'react'
import { notifyStatus, requestNotifyPermission, type NotifyStatus } from '../platform/notify'

/** Estado del permiso de notificaciones; se actualiza al volver a la app (por si lo cambiaste en los ajustes del sistema). */
export function useNotifyStatus(): { status: NotifyStatus; request: () => Promise<void> } {
  const [status, setStatus] = useState<NotifyStatus>(() => notifyStatus())

  useEffect(() => {
    const refresh = () => setStatus(notifyStatus())
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const request = useCallback(async () => {
    setStatus(await requestNotifyPermission())
  }, [])

  return { status, request }
}
