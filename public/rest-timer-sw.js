/* Aviso de fin de descanso con la app en segundo plano o la pantalla bloqueada.
 *
 * Este script lo importa el service worker generado (workbox `importScripts`, ver vite.config.ts).
 * La página le manda el momento exacto en que termina el descanso (`endAt`, en ms) y el service worker
 * espera hasta ese momento y muestra una notificación; es el sistema operativo quien la hace sonar y vibrar
 * (`navigator.vibrate` no funciona con la página oculta).
 *
 * Es "lo mejor posible": si Android congela o mata la app por ahorro de batería (frecuente en MIUI/Xiaomi,
 * Samsung…) la notificación puede no llegar. La fuente de verdad del descanso sigue siendo `endAt`.
 */

const REST_TAG = 'rest-timer'
/** Un evento puede mantener vivo al service worker ~5 min como máximo; se deja margen. */
const MAX_HOLD_MS = 4.5 * 60 * 1000

/** Momento en que se espera avisar. null = nada pendiente (cancelado, ya avisado o ajustado). */
let pendingEndAt = null

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || typeof data.type !== 'string') return

  if (data.type === 'rest-timer:cancel') {
    pendingEndAt = null
    return
  }
  if (data.type !== 'rest-timer:schedule') return

  const endAt = Number(data.endAt)
  if (!Number.isFinite(endAt)) return
  pendingEndAt = endAt // el último mensaje gana (−15 s / +15 s lo reprograman)

  const remaining = endAt - Date.now()
  // Si falta demasiado, el navegador no mantendría vivo el service worker: solo avisa la propia página.
  if (remaining > MAX_HOLD_MS) return

  event.waitUntil(
    (async () => {
      await wait(Math.max(0, remaining))
      if (pendingEndAt !== endAt) return // cancelado, ajustado o ya avisado

      // Con la app a la vista no se molesta: la propia página ya suena y vibra.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      // (la notificación de prueba de Ajustes se salta esta comprobación: `force`).
      if (!data.force && windows.some((client) => client.visibilityState === 'visible')) return

      pendingEndAt = null
      try {
        await self.registration.showNotification(data.title || 'Descanso terminado', {
          body: data.body || 'Ya puedes hacer tu siguiente serie.',
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: REST_TAG, // una sola notificación de descanso a la vez; la nueva reemplaza a la anterior
          renotify: false,
          vibrate: [250, 120, 250, 120, 250],
          lang: 'es',
          data: { url: '/entrenamiento/sesion' },
        })
      } catch (error) {
        // Sin permiso de notificaciones (o bloqueadas): no hay nada que hacer; la app sigue sonando al volver.
        // Se avisa a las ventanas abiertas para que la prueba de Ajustes pueda mostrar el motivo.
        const reason = error && error.message ? String(error.message) : 'desconocido'
        const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        for (const client of open) if (client.postMessage) client.postMessage({ type: 'rest-timer:error', reason })
      }
    })(),
  )
})

/* Push del servidor (iPhone): con la app en segundo plano es el único aviso posible. Safari exige mostrar SIEMPRE
 * una notificación por cada push (si no, retira la suscripción), así que con la app a la vista se muestra en
 * silencio y se cierra enseguida: la propia página ya sonó. */
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      pendingEndAt = null // el servidor ya avisó: el aviso local no debe repetirlo
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const visible = windows.some((client) => client.visibilityState === 'visible')
      // Safari no soporta `renotify`: una notificación con la misma etiqueta que otra que sigue en el Centro de
      // notificaciones la REEMPLAZA EN SILENCIO. Por eso se cierran las de descanso anteriores y cada aviso lleva
      // una etiqueta única: así el sistema lo trata como nuevo y suena.
      const closeOld = async () => {
        const shown = await self.registration.getNotifications()
        for (const n of shown) if (n.tag && n.tag.indexOf(REST_TAG) === 0) n.close()
      }
      await closeOld()
      await self.registration.showNotification('Descanso terminado', {
        body: 'Ya puedes hacer tu siguiente serie.',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: REST_TAG + '-' + Date.now(),
        silent: visible,
        vibrate: [250, 120, 250, 120, 250],
        lang: 'es',
        data: { url: '/entrenamiento/sesion' },
      })
      if (visible) {
        await wait(1200)
        await closeOld()
      }
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if ('focus' in client) {
          await client.focus()
          return
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
