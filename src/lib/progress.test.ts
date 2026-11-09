import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import {
  applyDeltaToDeficit,
  applyDeltaToGoal,
  classifyForGoal,
  classify,
  evaluateAdjustment,
  fastLossThreshold,
  latestConsecutiveWeeks,
  movingAverage,
  trendKgPerWeek,
  weekStart,
  weeklyAverages,
  weeklyRate,
  type LogPoint,
} from './progress'

// 2026-11-02 es lunes.
const MON = '2026-11-02'

/** Genera pesajes (lun, mié, vie) para varias semanas con el promedio indicado por semana. */
function weighIns(weekAverages: number[], start = MON): LogPoint[] {
  return weekAverages.flatMap((avg, w) =>
    [0, 2, 4].map((d) => ({ date: addDays(start, w * 7 + d), value: avg + (d === 2 ? 0.2 : d === 4 ? -0.2 : 0) })),
  )
}

describe('semanas y promedios', () => {
  it('weekStart devuelve el lunes', () => {
    expect(weekStart('2026-11-02')).toBe('2026-11-02')
    expect(weekStart('2026-11-08')).toBe('2026-11-02') // domingo
    expect(weekStart('2026-11-09')).toBe('2026-11-09')
  })

  it('weeklyAverages agrupa y promedia', () => {
    const w = weeklyAverages([
      { date: '2026-11-02', value: 60 },
      { date: '2026-11-04', value: 61 },
      { date: '2026-11-10', value: 59 },
    ])
    expect(w).toEqual([
      { weekStart: '2026-11-02', avg: 60.5, count: 2 },
      { weekStart: '2026-11-09', avg: 59, count: 1 },
    ])
  })

  it('movingAverage usa ventana de 7 días', () => {
    const m = movingAverage([
      { date: '2026-11-01', value: 60 },
      { date: '2026-11-04', value: 62 },
      { date: '2026-11-09', value: 58 },
    ])
    expect(m[0]!.avg).toBe(60)
    expect(m[1]!.avg).toBe(61) // 60 y 62
    // 11-09: ventana 11-03..11-09 → solo 62 y 58 (el 11-01 queda fuera)
    expect(m[2]!.avg).toBe(60)
  })

  it('latestConsecutiveWeeks exige semanas seguidas con mínimo de pesajes', () => {
    const weeks = weeklyAverages(weighIns([60, 60, 60]))
    expect(latestConsecutiveWeeks(weeks, 3, 2)).toHaveLength(3)
    // hueco: semanas 1, 2 y 4
    const gap = weeklyAverages([...weighIns([60, 60]), ...weighIns([60], addDays(MON, 21))])
    expect(latestConsecutiveWeeks(gap, 3, 2)).toBeNull()
    // semana con 1 solo pesaje no cuenta
    const thin = weeklyAverages([...weighIns([60, 60]), { date: addDays(MON, 14), value: 60 }])
    expect(latestConsecutiveWeeks(thin, 3, 2)).toBeNull()
  })

  it('weeklyRate y trendKgPerWeek', () => {
    expect(weeklyRate(weeklyAverages(weighIns([60, 59.8, 59.6])))).toBe(-0.2)
    expect(trendKgPerWeek(weighIns([60, 59.7]))).toBe(-0.3)
    expect(trendKgPerWeek(weighIns([60]))).toBeNull()
  })
})

describe('reglas de ajuste (classify)', () => {
  it('umbral de bajada rápida: 0.5 kg o 0.5 % del peso, el menor', () => {
    expect(fastLossThreshold(70)).toBeCloseTo(0.296, 3)
    expect(fastLossThreshold(120)).toBe(0.5)
  })

  it('baja más de 0.5 kg/sem → +100 a +150', () => {
    const r = classify(-0.6, 80, -1)
    expect(r.code).toBe('losing_fast')
    expect(r.kcalDelta).toBe(100)
    expect(r.range).toEqual([100, 150])
    expect(classify(-0.9, 80, null).kcalDelta).toBe(150)
  })

  it('baja más del 0.5 % del peso aunque sea < 0.5 kg → +100', () => {
    expect(classify(-0.35, 70, -0.5).code).toBe('losing_fast')
    expect(classify(-0.35, 100, -0.5).code).not.toBe('losing_fast')
  })

  it('sube más de 0.25 kg/sem → −100 a −150', () => {
    const r = classify(0.3, 60, 0.5)
    expect(r.code).toBe('gaining_fast')
    expect(r.kcalDelta).toBe(-100)
    expect(r.range).toEqual([-150, -100])
    expect(classify(0.6, 60, 0.5).kcalDelta).toBe(-150)
  })

  it('peso estable y cintura igual o mayor → −100', () => {
    expect(classify(0.05, 60, 0).kcalDelta).toBe(-100)
    expect(classify(-0.05, 60, 0.8).code).toBe('stalled')
  })

  it('peso estable y cintura baja → mantener; sin cintura → pide registrarla', () => {
    expect(classify(0, 60, -0.5)).toMatchObject({ code: 'hold', kcalDelta: 0 })
    const r = classify(0, 60, null)
    expect(r).toMatchObject({ code: 'hold', kcalDelta: 0 })
    expect(r.message).toMatch(/cintura/i)
  })

  it('baja ~0.1-0.3 kg/sem y cintura baja → mantener', () => {
    const r = classify(-0.2, 70, -1)
    expect(r).toMatchObject({ code: 'hold', kcalDelta: 0 })
    expect(r.title).toMatch(/vas bien/i)
  })

  it('subida leve (0.1-0.25) → mantener y observar', () => {
    expect(classify(0.2, 60, 0)).toMatchObject({ code: 'hold', kcalDelta: 0 })
  })
})

describe('evaluateAdjustment', () => {
  it('sin 3 semanas de datos es insuficiente', () => {
    const e = evaluateAdjustment({ weights: weighIns([60, 60]), waists: [] })
    expect(e.status).toBe('insufficient')
    if (e.status === 'insufficient') expect(e.weeksFound).toBe(2)
  })

  it('3 semanas subiendo 0.3 kg/sem → sugiere −100', () => {
    const e = evaluateAdjustment({ weights: weighIns([60, 60.3, 60.6]), waists: [] })
    expect(e.status).toBe('ready')
    if (e.status === 'ready') {
      expect(e.rateKgPerWeek).toBe(0.3)
      expect(e.rule.code).toBe('gaining_fast')
      expect(e.rule.kcalDelta).toBe(-100)
      expect(e.from).toBe(MON)
      expect(e.to).toBe(addDays(MON, 20))
    }
  })

  it('peso estable + cintura igual → estancado (−100)', () => {
    const waists = [
      { date: MON, value: 72 },
      { date: addDays(MON, 14), value: 72 },
    ]
    const e = evaluateAdjustment({ weights: weighIns([60, 60, 60]), waists })
    expect(e.status === 'ready' && e.rule.code).toBe('stalled')
    expect(e.status === 'ready' && e.waistDeltaCm).toBe(0)
  })

  it('baja 0.2 kg/sem con cintura bajando → mantener', () => {
    const waists = [
      { date: MON, value: 72 },
      { date: addDays(MON, 14), value: 71 },
    ]
    const e = evaluateAdjustment({ weights: weighIns([60, 59.8, 59.6]), waists })
    expect(e.status === 'ready' && e.rule.kcalDelta).toBe(0)
    expect(e.status === 'ready' && e.rule.title).toMatch(/vas bien/i)
  })

  it('usa solo datos posteriores al último ajuste', () => {
    const weights = weighIns([60, 60, 60, 60])
    const since = addDays(MON, 14)
    const e = evaluateAdjustment({ weights, waists: [], since })
    expect(e.status).toBe('insufficient') // desde el ajuste solo hay 2 semanas
    const later = evaluateAdjustment({ weights, waists: [], since: MON })
    expect(later.status).toBe('ready')
  })

  it('toma las 3 semanas MÁS RECIENTES', () => {
    const e = evaluateAdjustment({ weights: weighIns([70, 65, 60, 60, 60]), waists: [] })
    expect(e.status === 'ready' && e.rateKgPerWeek).toBe(0)
  })
})

describe('applyDeltaToDeficit', () => {
  it('comer menos aumenta el déficit; comer más lo reduce', () => {
    expect(applyDeltaToDeficit(150, -100)).toBe(250)
    expect(applyDeltaToDeficit(150, 100)).toBe(50)
  })
  it('respeta los límites 0-500', () => {
    expect(applyDeltaToDeficit(50, 150)).toBe(0)
    expect(applyDeltaToDeficit(450, -150)).toBe(500)
  })
})

describe('reglas según el objetivo', () => {
  it('déficit y recomposición siguen las reglas de siempre', () => {
    expect(classifyForGoal('deficit', -0.6, 80, -1)).toEqual(classify(-0.6, 80, -1))
    expect(classifyForGoal('recomp', 0.05, 60, 0)).toEqual(classify(0.05, 60, 0))
  })

  it('superávit: subir despacio es lo esperado; muy rápido baja kcal; sin subir sube kcal', () => {
    expect(classifyForGoal('surplus', 0.2, 60, null).code).toBe('hold')
    const fast = classifyForGoal('surplus', 0.5, 60, null) // > 0.5 % de 60 kg = 0.3
    expect(fast.code).toBe('surplus_fast')
    expect(fast.kcalDelta).toBe(-100)
    const stalled = classifyForGoal('surplus', 0, 60, null)
    expect(stalled.code).toBe('surplus_stalled')
    expect(stalled.kcalDelta).toBe(100)
    expect(classifyForGoal('surplus', -0.2, 60, null).kcalDelta).toBe(100)
  })

  it('mantenimiento: estable = mantener; si se desvía solo avisa (no hay cantidad que ajustar)', () => {
    expect(classifyForGoal('maintain', 0.1, 60, null).code).toBe('hold')
    expect(classifyForGoal('maintain', -0.1, 60, null).code).toBe('hold')
    const up = classifyForGoal('maintain', 0.4, 60, null)
    expect(up.code).toBe('maintain_gaining')
    expect(up.kcalDelta).toBe(0)
    const down = classifyForGoal('maintain', -0.4, 60, null)
    expect(down.code).toBe('maintain_losing')
    expect(down.kcalDelta).toBe(0)
  })

  it('aplicar un ajuste respeta el sentido y el rango de cada objetivo', () => {
    // Déficit/recomposición: comer más (+) = menos déficit.
    expect(applyDeltaToGoal('deficit', 300, 100)).toBe(200)
    expect(applyDeltaToGoal('deficit', 450, -100)).toBe(500) // tope
    expect(applyDeltaToGoal('recomp', 150, -150)).toBe(250) // tope de recomposición
    expect(applyDeltaToGoal('recomp', 50, 150)).toBe(0)
    // Superávit: comer más (+) = más superávit.
    expect(applyDeltaToGoal('surplus', 250, 100)).toBe(350)
    expect(applyDeltaToGoal('surplus', 50, -100)).toBe(0)
    expect(applyDeltaToGoal('surplus', 450, 150)).toBe(500)
    // Mantenimiento: no hay cantidad.
    expect(applyDeltaToGoal('maintain', 0, 100)).toBe(0)
  })
})
