// Búsqueda de alimentos genéricos en USDA FoodData Central (dominio público). La clave vive solo en el servidor.
import { getDb } from './db.ts'
import { fail, json } from './http.ts'
import { refundSlot, takeSlot, takeSlots } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken } from './sessions.ts'

const ENDPOINT = 'https://api.nal.usda.gov/fdc/v1/foods/search'
const MAX_PER_MINUTE = 30
/** La clave es compartida: un tope global evita que una sola cuenta agote la cuota de todos. */
const MAX_GLOBAL_PER_MINUTE = 120
// La cuota de la clave es por hora (unas 1000): se cuentan solo las consultas que llegan a USDA (las de caché no).
const MAX_CALLS_PER_USER_PER_HOUR = 100
const MAX_GLOBAL_PER_HOUR = 800
/** Una búsqueda repetida se sirve de caché durante un día: no gasta cuota ni llama a USDA. */
const CACHE_TTL_SECONDS = 24 * 60 * 60

export interface UsdaFood {
  id: string
  name: string
  per100: { kcal: number; protein: number; carbs: number; fat: number }
}

/** Palabras comunes en español → inglés (USDA solo tiene nombres en inglés). Lo no listado se busca tal cual. */
const ES_EN: Record<string, string> = {
  pollo: 'chicken', pechuga: 'breast', muslo: 'thigh', res: 'beef', carne: 'meat', cerdo: 'pork', pavo: 'turkey', cordero: 'lamb',
  pescado: 'fish', atun: 'tuna', salmon: 'salmon', camaron: 'shrimp', camarones: 'shrimp', huevo: 'egg', huevos: 'egg',
  leche: 'milk', queso: 'cheese', yogur: 'yogurt', yogurt: 'yogurt', mantequilla: 'butter', crema: 'cream',
  arroz: 'rice', avena: 'oats', pan: 'bread', pasta: 'pasta', papa: 'potato', papas: 'potato', camote: 'sweet potato',
  frijol: 'beans', frijoles: 'beans', lenteja: 'lentils', lentejas: 'lentils', garbanzo: 'chickpeas', garbanzos: 'chickpeas',
  manzana: 'apple', platano: 'banana', banano: 'banana', naranja: 'orange', fresa: 'strawberry', uva: 'grape', piña: 'pineapple',
  aguacate: 'avocado', tomate: 'tomato', cebolla: 'onion', zanahoria: 'carrot', brocoli: 'broccoli', espinaca: 'spinach',
  lechuga: 'lettuce', almendra: 'almonds', almendras: 'almonds', nuez: 'walnuts', nueces: 'walnuts', mani: 'peanuts', cacahuate: 'peanuts',
  aceite: 'oil', oliva: 'olive', azucar: 'sugar', miel: 'honey', cocido: 'cooked', cruda: 'raw', crudo: 'raw', asado: 'roasted', frito: 'fried',
  suero: 'whey', soya: 'soy', soja: 'soy', tofu: 'tofu', chocolate: 'chocolate', cafe: 'coffee', jamon: 'ham', tocino: 'bacon',
}

const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Traduce lo que se pueda de la búsqueda; el resto de palabras pasa igual (nombres propios, términos ya en inglés). */
export function toEnglishQuery(query: string): string {
  return query
    .trim()
    .split(/\s+/)
    .map((w) => ES_EN[strip(w)] ?? w)
    .join(' ')
}

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null
const round1 = (n: number) => Math.round(n * 10) / 10

/** Convierte la respuesta de USDA en alimentos por 100 g; descarta los que no traen los cuatro valores. */
export function parseUsda(jsonBody: unknown): UsdaFood[] {
  if (!isObj(jsonBody) || !Array.isArray(jsonBody.foods)) return []
  const out: UsdaFood[] = []
  for (const f of jsonBody.foods) {
    if (!isObj(f) || typeof f.description !== 'string' || !Array.isArray(f.foodNutrients)) continue
    const byNumber = new Map<string, number>()
    for (const n of f.foodNutrients) {
      if (!isObj(n) || typeof n.value !== 'number') continue
      const num = String(n.nutrientNumber ?? '')
      if (num && !byNumber.has(num)) byNumber.set(num, n.value)
    }
    // 208 = energía (kcal); Foundation a veces solo trae la energía Atwater (957 / 958).
    const kcal = byNumber.get('208') ?? byNumber.get('957') ?? byNumber.get('958')
    const protein = byNumber.get('203')
    const fat = byNumber.get('204')
    const carbs = byNumber.get('205')
    if (kcal === undefined || protein === undefined || fat === undefined || carbs === undefined) continue
    if (kcal < 0 || kcal > 900 || [protein, carbs, fat].some((x) => x < 0 || x > 100)) continue
    out.push({
      id: `usda-${String(f.fdcId ?? f.description)}`,
      name: f.description,
      per100: { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat) },
    })
  }
  return out
}

/** GET /api/foods/usda?q=… — exige sesión y limita las consultas por usuario. */
export async function handleUsdaSearch(request: Request): Promise<Response> {
  const key = process.env.USDA_API_KEY
  if (!key) return fail(503, 'La búsqueda USDA no está configurada.')

  const db = getDb()
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')
  // La cuota de USDA es compartida: solo la usan cuentas con el correo confirmado.
  if (!user.emailVerified) return fail(403, 'Confirma tu correo para buscar en USDA.')

  const q = new URL(request.url).searchParams.get('q')?.trim() ?? ''
  if (q.length < 2 || q.length > 80) return fail(400, 'Escribe entre 2 y 80 caracteres.')

  if (!(await takeSlot(db, `usda:${user.id}`, MAX_PER_MINUTE, 60))) return fail(429, 'Demasiadas búsquedas. Espera un momento.')

  const query = toEnglishQuery(q).toLowerCase()
  const cached = await db.query<{ foods: UsdaFood[] }>(
    `SELECT foods FROM usda_cache WHERE query = $1 AND fetched_at > now() - ($2 || ' seconds')::interval`,
    [query, String(CACHE_TTL_SECONDS)],
  )
  if (cached[0]) return json({ foods: cached[0].foods })

  const userHour = `usda:hour:${user.id}`
  if (!(await takeSlot(db, userHour, MAX_CALLS_PER_USER_PER_HOUR, 3600))) {
    return fail(429, 'Hiciste muchas búsquedas nuevas en USDA. Inténtalo más tarde.')
  }
  const global = [
    { bucket: 'usda:global:minute', max: MAX_GLOBAL_PER_MINUTE, windowSeconds: 60 },
    { bucket: 'usda:global:hour', max: MAX_GLOBAL_PER_HOUR, windowSeconds: 3600 },
  ]
  if (!(await takeSlots(db, global))) {
    await refundSlot(db, userHour)
    return fail(429, 'Demasiadas búsquedas en general. Espera un momento.')
  }

  const url = new URL(ENDPOINT)
  url.search = new URLSearchParams({
    query,
    dataType: 'Foundation,SR Legacy',
    pageSize: '15',
    api_key: key,
  }).toString()

  try {
    // `redirect: 'error'`: la clave viaja en la URL y no debe seguir a otro host.
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' })
    if (!res.ok) {
      await refundSlot(db, 'usda:global:minute')
      return fail(502, 'USDA no respondió. Inténtalo de nuevo.')
    }
    const foods = parseUsda(await res.json())
    await db.query(
      `INSERT INTO usda_cache (query, foods, fetched_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (query) DO UPDATE SET foods = EXCLUDED.foods, fetched_at = now()`,
      [query, JSON.stringify(foods)],
    )
    await db.query(`DELETE FROM usda_cache WHERE fetched_at < now() - interval '2 days'`)
    return json({ foods })
  } catch {
    await refundSlot(db, 'usda:global:minute')
    return fail(502, 'USDA no respondió. Inténtalo de nuevo.')
  }
}
