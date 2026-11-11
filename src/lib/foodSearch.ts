import { GENERIC_FOODS, type GenericFood } from '../data/genericFoods'
import type { MacroValues } from './meals'

/** Resultado de búsqueda de alimentos (de la base local o de Open Food Facts). Valores por 100 g. */
export interface FoodSuggestion {
  id: string
  name: string
  brand?: string
  source: 'generic' | 'off' | 'usda'
  per100: MacroValues
  portion?: { grams: number; label: string }
}

/** Minúsculas, sin tildes ni signos: "Plátano" → "platano". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Quita la "s" final para que "huevos" encuentre "huevo". */
function stem(word: string): string {
  return word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word
}

const words = (s: string) => normalize(s).split(' ').filter(Boolean).map(stem)

export function toSuggestion(f: GenericFood): FoodSuggestion {
  return {
    id: f.id,
    name: f.name,
    source: 'generic',
    per100: { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat },
    portion: f.portionG && f.portionLabel ? { grams: f.portionG, label: f.portionLabel } : undefined,
  }
}

/**
 * Busca en la base local sin conexión. Todas las palabras de la búsqueda deben empezar alguna palabra
 * del nombre o de los alias. Ordena por coincidencia con el nombre, luego por orden de la lista (los más comunes primero).
 */
export function searchGeneric(query: string, limit = 8, foods: readonly GenericFood[] = GENERIC_FOODS): FoodSuggestion[] {
  const q = words(query)
  if (q.length === 0) return []
  const scored: Array<{ f: GenericFood; score: number; index: number }> = []
  foods.forEach((f, index) => {
    const nameWords = words(f.name)
    const aliasWords = f.aliases ? words(f.aliases) : []
    const all = [...nameWords, ...aliasWords]
    if (!q.every((t) => all.some((w) => w.startsWith(t)))) return
    let score = 0
    const inName = q.filter((t) => nameWords.some((w) => w.startsWith(t))).length
    score += inName * 2
    if (nameWords[0]?.startsWith(q[0]!)) score += 3 // "arroz" → "Arroz blanco…" antes que "Tortilla de arroz"
    score -= nameWords.length * 0.1 // nombres más cortos y simples primero
    scored.push({ f, score, index })
  })
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((s) => toSuggestion(s.f))
}
