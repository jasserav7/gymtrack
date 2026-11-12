import { describe, expect, it } from 'vitest'
import type { MealEntry } from '../data/types'
import { copyEntries, progressRatio, remaining, scaleMacros, sumMacros } from './meals'

describe('meals', () => {
  it('sumMacros suma y redondea', () => {
    expect(
      sumMacros([
        { kcal: 100.4, protein: 10.04, carbs: 5, fat: 1 },
        { kcal: 200, protein: 20.04, carbs: 0.25, fat: 2 },
      ]),
    ).toEqual({ kcal: 300, protein: 30.1, carbs: 5.3, fat: 3 })
    expect(sumMacros([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
  })

  it('scaleMacros reescala proporcionalmente', () => {
    const base = { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }
    expect(scaleMacros(base, 100, 200)).toEqual({ kcal: 260, protein: 5.4, carbs: 56, fat: 0.6 })
    expect(scaleMacros(base, 100, 50).kcal).toBe(65)
    expect(scaleMacros(base, 0, 50)).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
  })

  it('remaining es negativo si te pasas', () => {
    const r = remaining(
      { kcal: 2445, protein: 126, carbs: 328, fat: 70 },
      { kcal: 2545, protein: 119, carbs: 338, fat: 70 },
    )
    expect(r).toEqual({ kcal: -100, protein: 7, carbs: -10, fat: 0 })
  })

  it('progressRatio tiene tope 0..1 y tolera meta 0', () => {
    expect(progressRatio(50, 100)).toBe(0.5)
    expect(progressRatio(150, 100)).toBe(1)
    expect(progressRatio(10, 0)).toBe(0)
  })
})

describe('copyEntries', () => {
  const entry = (id: string, category: MealEntry['category'], createdAt: number): MealEntry => ({
    id, date: '2026-11-10', category, foodId: 'f1', name: `Comida ${id}`, amount: 150, unit: 'g', kcal: 200, protein: 20, carbs: 10, fat: 5, createdAt,
  })

  it('copia al día destino con ids nuevos, misma categoría y valores, y conserva el orden', () => {
    let n = 0
    const out = copyEntries([entry('b', 'cena', 20), entry('a', 'desayuno', 10)], '2026-11-11', 1000, () => `nuevo-${++n}`)
    expect(out.map((e) => e.name)).toEqual(['Comida a', 'Comida b'])
    expect(out.map((e) => e.id)).toEqual(['nuevo-1', 'nuevo-2'])
    expect(out.every((e) => e.date === '2026-11-11')).toBe(true)
    expect(out.map((e) => e.category)).toEqual(['desayuno', 'cena'])
    expect(out[0]).toMatchObject({ amount: 150, unit: 'g', kcal: 200, protein: 20, carbs: 10, fat: 5, foodId: 'f1' })
    expect(out[0]!.createdAt).toBeLessThan(out[1]!.createdAt)
  })

  it('no modifica las entradas originales y tolera una lista vacía', () => {
    const original = [entry('a', 'snacks', 5)]
    copyEntries(original, '2026-11-11', 1, () => 'x')
    expect(original[0]).toMatchObject({ id: 'a', date: '2026-11-10' })
    expect(copyEntries([], '2026-11-11', 1, () => 'x')).toEqual([])
  })
})
