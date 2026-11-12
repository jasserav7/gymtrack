export type EmailLink = { kind: 'reset' | 'verify'; token: string }

let cached: EmailLink | null | undefined

/** Detecta si la dirección actual es un enlace de correo (/restablecer o /verificar) y quita el token de la barra de direcciones. */
export function readEmailLink(): EmailLink | null {
  // Se lee una sola vez (React puede llamar al inicializador dos veces en desarrollo y el token ya no estaría en la dirección).
  if (cached !== undefined) return cached
  const kind = location.pathname === '/restablecer' ? 'reset' : location.pathname === '/verificar' ? 'verify' : null
  if (!kind) return (cached = null)
  const token = new URLSearchParams(location.search).get('token') ?? ''
  // El token no debe quedarse en el historial ni viajar en el Referer: se quita en cuanto se lee.
  history.replaceState(null, '', location.pathname)
  return (cached = { kind, token })
}
