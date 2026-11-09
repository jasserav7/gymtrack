// Notificaciones del temporizador de descanso (Android/PC). Hablan con `public/rest-timer-sw.js`.

export type NotifyStatus = 'unsupported' | NotificationPermission

/** Contenido de la notificación de fin de descanso (compartido por la página y el service worker). */
export const REST_NOTIFICATION = {
  title: 'Descanso terminado',
  body: 'Ya puedes hacer tu siguiente serie.',
  tag: 'rest-timer',
  vibrate: [250, 120, 250, 120, 250],
  url: '/entrenamiento/sesion',
} as const

export function notifyStatus(): NotifyStatus {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported'
  return Notification.permission
}

/** Pide permiso. Debe llamarse desde un gesto del usuario (un toque), si no el navegador lo ignora. */
export async function requestNotifyPermission(): Promise<NotifyStatus> {
  if (notifyStatus() === 'unsupported') return 'unsupported'
  try {
    await Notification.requestPermission()
  } catch {
    /* el usuario cerró el aviso */
  }
  return notifyStatus()
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined
  return navigator.serviceWorker.getRegistration()
}

/** Pide al service worker que avise cuando llegue `endAt` (si la app no está a la vista). No hace nada sin permiso. */
export async function scheduleRestNotification(endAt: number): Promise<void> {
  if (notifyStatus() !== 'granted') return
  const worker = (await registration())?.active
  worker?.postMessage({ type: 'rest-timer:schedule', endAt, title: REST_NOTIFICATION.title, body: REST_NOTIFICATION.body })
}

export async function cancelRestNotification(): Promise<void> {
  const worker = (await registration())?.active
  worker?.postMessage({ type: 'rest-timer:cancel' })
}

/** Muestra la notificación ahora (la usa la página cuando el descanso termina y está oculta). */
export async function showRestNotification(): Promise<void> {
  if (notifyStatus() !== 'granted') return
  const reg = await registration()
  if (!reg) return
  await reg.showNotification(REST_NOTIFICATION.title, {
    body: REST_NOTIFICATION.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: REST_NOTIFICATION.tag,
    vibrate: [...REST_NOTIFICATION.vibrate],
    lang: 'es',
    data: { url: REST_NOTIFICATION.url },
  } as NotificationOptions)
}

/**
 * Prueba desde Ajustes: el service worker muestra una notificación dentro de `delayMs`, aunque la app esté a la vista,
 * para que el usuario bloquee la pantalla y compruebe sonido, vibración y llegada. Devuelve el motivo si falla.
 */
export async function scheduleTestNotification(delayMs = 8000): Promise<{ ok: true } | { ok: false; reason: string }> {
  const status = notifyStatus()
  if (status === 'unsupported') return { ok: false, reason: 'Este navegador no admite notificaciones.' }
  if (status !== 'granted') return { ok: false, reason: 'Primero permite las notificaciones.' }
  const worker = (await registration())?.active
  if (!worker) return { ok: false, reason: 'El servicio de segundo plano aún no está activo. Recarga la app e inténtalo otra vez.' }
  worker.postMessage({
    type: 'rest-timer:schedule',
    endAt: Date.now() + delayMs,
    force: true,
    title: 'Notificación de prueba',
    body: 'Si ves esto, los avisos de descanso funcionan.',
  })
  return { ok: true }
}

/** Escucha un error de notificación enviado por el service worker (una sola vez). Devuelve la función para dejar de escuchar. */
export function onNotificationError(listener: (reason: string) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => {}
  const handler = (event: MessageEvent) => {
    if (event.data?.type === 'rest-timer:error') listener(String(event.data.reason))
  }
  navigator.serviceWorker.addEventListener('message', handler)
  return () => navigator.serviceWorker.removeEventListener('message', handler)
}
