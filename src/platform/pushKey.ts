// Clave PÚBLICA VAPID del servidor (identifica a GymTrack ante Apple/Google al enviar notificaciones push).
// No es un secreto. La privada (`VAPID_PRIVATE_KEY`) solo vive en las variables de entorno de Vercel.
export const VAPID_X = 'N753wMV4CHydsYjqoTTKfr2XSTETcoEEoKagpVZ7kQA'
export const VAPID_Y = 'YABtlJ1fP7POA26VGtzngN9R3EvHcGR_jZmeoekyKOE'

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** Punto público sin comprimir (0x04 ‖ X ‖ Y, 65 bytes): lo que espera `pushManager.subscribe` como `applicationServerKey`. */
export function vapidPublicKeyBytes(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(65)
  out[0] = 4
  out.set(fromBase64Url(VAPID_X), 1)
  out.set(fromBase64Url(VAPID_Y), 33)
  return out
}

export function vapidPublicKey(): string {
  return btoa(String.fromCharCode(...vapidPublicKeyBytes()))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
