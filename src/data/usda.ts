// Cliente de la búsqueda USDA (la hace nuestro servidor: la clave nunca llega al navegador).
import type { FoodSuggestion } from '../lib/foodSearch'

/** Alimentos genéricos de USDA. Devuelve [] si la búsqueda no está disponible (sin sesión, sin clave o sin conexión). */
export async function searchUsda(query: string, signal?: AbortSignal): Promise<FoodSuggestion[]> {
  const res = await fetch(`/api/foods/usda?q=${encodeURIComponent(query)}`, { signal, credentials: 'same-origin' })
  if (!res.ok) return []
  const body: unknown = await res.json()
  const foods = typeof body === 'object' && body !== null ? (body as { foods?: unknown }).foods : undefined
  if (!Array.isArray(foods)) return []
  return foods.flatMap((f): FoodSuggestion[] => {
    const x = f as { id?: unknown; name?: unknown; per100?: FoodSuggestion['per100'] }
    return typeof x.id === 'string' && typeof x.name === 'string' && x.per100
      ? [{ id: x.id, name: x.name, source: 'usda', per100: x.per100 }]
      : []
  })
}
