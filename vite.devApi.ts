// Sirve las funciones de /api con `npm run dev` (en Vercel las ejecuta la plataforma). Solo para desarrollo local.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

async function toRequest(req: IncomingMessage, url: URL): Promise<Request> {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) for (const v of value) headers.append(key, v)
    else if (value !== undefined) headers.set(key, value)
  }
  const method = req.method ?? 'GET'
  let body: Buffer | undefined
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    body = Buffer.concat(chunks)
  }
  return new Request(url, { method, headers, body: body ? new Uint8Array(body) : undefined })
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  for (const [key, value] of response.headers) if (key !== 'set-cookie') res.setHeader(key, value)
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  res.end(Buffer.from(await response.arrayBuffer()))
}

export function devApi(): Plugin {
  return {
    name: 'gymtrack-dev-api',
    apply: 'serve',
    configureServer(server) {
      // Vitest levanta un servidor de Vite: las pruebas no deben ver las claves reales de .env.local.
      if (process.env.VITEST) return
      // Las variables de .env.local (DATABASE_URL) quedan disponibles para las funciones.
      const env = loadEnv('development', process.cwd(), '')
      for (const [key, value] of Object.entries(env)) process.env[key] ??= value

      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
        const route = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '')
        if (!/^[\w-]+(\/[\w-]+)*$/.test(route)) return next()
        try {
          // Una ruta puede ser un archivo propio (/api/sync) o un archivo dinámico (/api/auth/[action].ts).
          const dynamic = route.replace(/[^/]+$/, '[action]')
          const mod = (await server.ssrLoadModule(`/api/${route}.ts`).catch(() => server.ssrLoadModule(`/api/${dynamic}.ts`))) as Record<string, unknown>
          const method = (req.method ?? 'GET').toUpperCase()
          const handler = METHODS.has(method) ? mod[method] : undefined
          if (typeof handler !== 'function') {
            res.statusCode = 405
            return res.end()
          }
          await send(res, await (handler as (r: Request) => Promise<Response>)(await toRequest(req, url)))
        } catch (error) {
          if (error instanceof Error && /Failed to load url|Cannot find module/.test(error.message)) return next()
          console.error('[api]', error)
          res.statusCode = 500
          res.end('Error en la API de desarrollo')
        }
      })
    },
  }
}
