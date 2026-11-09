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
