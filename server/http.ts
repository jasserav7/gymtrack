// Utilidades HTTP comunes (Request/Response estándar).

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const

export function json(data: unknown, status = 200, cookies: string[] = [], extra: Record<string, string> = {}): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...extra })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(JSON.stringify(data), { status, headers })
}

export function noContent(cookies: string[] = []): Response {
  const headers = new Headers(SECURITY_HEADERS)
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 204, headers })
}

export const fail = (status: number, error: string, extra: Record<string, string> = {}) => json({ error }, status, [], extra)

/**
 * Defensa contra CSRF además de SameSite=Lax: una petición que cambia datos solo se acepta si viene de este mismo sitio.
 * Los navegadores siempre mandan Origin / Sec-Fetch-Site en peticiones de otro sitio.
 */
export function crossSite(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      return new URL(origin).host !== new URL(request.url).host
    } catch {
      return true
    }
  }
  return request.headers.get('sec-fetch-site') === 'cross-site'
}

const MAX_BODY_BYTES = 4096

/**
 * Lee un JSON (por defecto de hasta 4 KB); null si el tipo, el tamaño o el formato no son válidos.
 * El límite se mide en bytes UTF-8 reales: un texto con caracteres multibyte (acentos, emojis) ocupa más bytes
 * que caracteres, así que `String.length` no basta para acotar el cuerpo.
 */
export async function readJson(request: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null
  const buffer = await request.arrayBuffer()
  if (buffer.byteLength > maxBytes) return null
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return null
  }
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Envuelve un endpoint: un error inesperado se registra en el servidor y el cliente recibe un mensaje genérico (sin detalles internos). */
export function safe(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await handler(request)
    } catch (error) {
      console.error('Error en la API:', error)
      return fail(500, 'Algo salió mal. Inténtalo de nuevo en un momento.')
    }
  }
}

/** IP del cliente. En Vercel `x-forwarded-for` lo fija la plataforma. */
export function clientIp(request: Request): string {
  return request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'desconocida'
}
