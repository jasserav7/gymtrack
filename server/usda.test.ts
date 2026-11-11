import { describe, expect, it } from 'vitest'
import { parseUsda, toEnglishQuery } from './usda.ts'

const nut = (nutrientNumber: string, value: number) => ({ nutrientNumber, value })

describe('USDA', () => {
  it('traduce las palabras conocidas y deja el resto', () => {
    expect(toEnglishQuery('pechuga de pollo cocido')).toBe('breast de chicken cooked')
    expect(toEnglishQuery('  Salmón ')).toBe('salmon')
    expect(toEnglishQuery('whey protein')).toBe('whey protein')
  })

  it('convierte alimentos con los cuatro valores y descarta los incompletos o imposibles', () => {
    const foods = parseUsda({
      foods: [
        { fdcId: 1, description: 'Chicken, breast, cooked', foodNutrients: [nut('208', 165.4), nut('203', 31), nut('204', 3.6), nut('205', 0)] },
        { fdcId: 2, description: 'Sin grasa', foodNutrients: [nut('208', 100), nut('203', 10), nut('205', 5)] },
        { fdcId: 3, description: 'Dato imposible', foodNutrients: [nut('208', 5000), nut('203', 10), nut('204', 1), nut('205', 5)] },
        { fdcId: 4, description: 'Energía Atwater', foodNutrients: [nut('957', 120), nut('203', 2), nut('204', 1), nut('205', 25)] },
      ],
    })
    expect(foods.map((f) => f.id)).toEqual(['usda-1', 'usda-4'])
    expect(foods[0]!.per100).toEqual({ kcal: 165, protein: 31, carbs: 0, fat: 3.6 })
    expect(foods[1]!.per100.kcal).toBe(120)
  })

  it('una respuesta rara no rompe nada', () => {
    expect(parseUsda(null)).toEqual([])
    expect(parseUsda({ foods: 'x' })).toEqual([])
  })
})
