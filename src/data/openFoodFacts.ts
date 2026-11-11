// Cliente mínimo de Open Food Facts (productos envasados). Necesita conexión.
// Límite de la API: ~10 búsquedas/minuto, por eso solo se consulta cuando el usuario lo pide.

import type { FoodSuggestion } from '../lib/foodSearch'

const ENDPOINT = 'https://world.openfoodfacts.org/cgi/search.pl'
const FIELDS = 'code,product_name,product_name_es,brands,nutriments,serving_quantity,serving_size'
const TIMEOUT_MS = 10_000

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number.parseFloat(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}
const round1 = (n: number) => Math.round(n * 10) / 10

/** Convierte un producto de la API en sugerencia; null si no tiene datos nutricionales útiles. */
export function parseOffProduct(p: unknown): FoodSuggestion | null {
  if (!isObj(p) || !isObj(p.nutriments)) return null
  const n = p.nutriments
  const name = [p.product_name_es, p.product_name].find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim()
  if (!name) return null

  // kcal: directo, o desde kJ si falta.
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== null ? num(n['energy_100g'])! / 4.184 : null)
  const protein = num(n['proteins_100g'])
  const carbs = num(n['carbohydrates_100g'])
  const fat = num(n['fat_100g'])
  if (kcal === null || protein === null || carbs === null || fat === null) return null
  // Descarta datos imposibles (errores de carga de la comunidad).
  if (kcal < 0 || kcal > 900 || [protein, carbs, fat].some((x) => x < 0 || x > 100)) return null

  const brand = typeof p.brands === 'string' ? p.brands.split(',')[0]?.trim() || undefined : undefined
  const grams = num(p.serving_quantity)
  return {
    id: `off-${typeof p.code === 'string' ? p.code : `${name}|${brand ?? ''}`.toLowerCase()}`,
    name,
    brand,
    source: 'off',
    per100: { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat) },
    portion:
      grams !== null && grams > 0
        ? { grams, label: typeof p.serving_size === 'string' && p.serving_size.trim() ? p.serving_size.trim() : `${grams} g` }
        : undefined,
  }
}

/** Convierte la respuesta de la búsqueda en sugerencias, descartando productos sin datos útiles ni repetidos. */
export function parseOffProducts(json: unknown): FoodSuggestion[] {
  if (!isObj(json) || !Array.isArray(json.products)) return []
  const seen = new Set<string>()
  const out: FoodSuggestion[] = []
  for (const p of json.products) {
    const s = parseOffProduct(p)
    if (!s) continue
    const key = `${s.name.toLowerCase()}|${(s.brand ?? '').toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
  }
  return out
}

/** Busca productos por texto. Lanza si no hay conexión o la API falla. */
export async function searchOpenFoodFacts(query: string, signal?: AbortSignal): Promise<FoodSuggestion[]> {
  const url = new URL(ENDPOINT)
  url.search = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '20',
    lc: 'es',
    fields: FIELDS,
  }).toString()

  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  const onAbort = () => timeout.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(url, { signal: timeout.signal })
    if (!res.ok) throw new Error(`Open Food Facts respondió ${res.status}`)
    return parseOffProducts(await res.json())
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export type BarcodeResult = { status: 'found'; food: FoodSuggestion } | { status: 'no-data'; name?: string } | { status: 'not-found' }

/** Busca un producto por su código de barras. Lanza si no hay conexión o la API falla. */
export async function lookupBarcode(code: string, signal?: AbortSignal): Promise<BarcodeResult> {
  const url = new URL(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`)
  url.searchParams.set('fields', FIELDS)
  url.searchParams.set('lc', 'es')
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  const onAbort = () => timeout.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(url, { signal: timeout.signal })
    if (res.status === 404) return { status: 'not-found' }
    if (!res.ok) throw new Error(`Open Food Facts respondió ${res.status}`)
    const json: unknown = await res.json()
    if (!isObj(json) || json.status !== 1 || !isObj(json.product)) return { status: 'not-found' }
    const food = parseOffProduct(json.product)
    if (food) return { status: 'found', food }
    const p = json.product
    const name = [p.product_name_es, p.product_name].find((x): x is string => typeof x === 'string' && x.trim() !== '')
    return { status: 'no-data', name: name?.trim() }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
