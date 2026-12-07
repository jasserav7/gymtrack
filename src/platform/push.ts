// Aviso de fin de descanso por notificación push (solo iPhone/iPad). Ver `server/push.ts`.
// Con la app en segundo plano iOS congela la página y el service worker no puede esperar: el servidor envía el push.
import { isIOSDevice } from '../lib/platform'
import { vapidPublicKeyBytes } from './pushKey'

/** Igual que `PUSH_MAX_WAIT_MS` del servidor: más allá solo avisa la propia app. */
const MAX_WAIT_MS = 280_000
const PENDING_KEY = 'gymtrack:push-pending'

function onIOS(): boolean {
  return typeof navigator !== 'undefined' && isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
}

async function subscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null
  if (Notification.permission !== 'granted') return null
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return null
  return (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidPublicKeyBytes() }))
}

async function post(body: Record<string, unknown>): Promise<boolean> {
  const res = await fetch('/api/push/schedule', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return res.ok
}

function setPending(value: boolean): void {
  try {
    if (value) localStorage.setItem(PENDING_KEY, '1')
    else localStorage.removeItem(PENDING_KEY)
  } catch {
    /* sin almacenamiento */
  }
}

/** Pide al servidor un push para cuando termine el descanso (`endAt`, ms). No hace nada fuera de iOS o sin permiso. */
export async function scheduleRestPush(endAt: number): Promise<void> {
  if (!onIOS() || endAt - Date.now() > MAX_WAIT_MS) return
  try {
    const sub = await subscription()
    if (!sub) return
    if (await post({ endpoint: sub.endpoint, endAt })) setPending(true)
  } catch {
    /* sin red o sin soporte: el aviso queda solo para cuando la app esté abierta */
  }
}

/** Cancela el push pendiente (saltar, terminar el entrenamiento, o la propia app ya avisó). */
export async function cancelRestPush(): Promise<void> {
  if (!onIOS()) return
  try {
    if (localStorage.getItem(PENDING_KEY) !== '1') return
    if (await post({ cancel: true })) setPending(false)
  } catch {
    /* ignorar */
  }
}
