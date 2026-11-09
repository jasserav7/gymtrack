import { describe, expect, it } from 'vitest'
import { progressRatio, remaining, scaleMacros, sumMacros } from './meals'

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
