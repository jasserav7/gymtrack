import { describe, expect, it } from 'vitest'
import {
  GOAL_MODES,
  GOAL_RANGE,
  goalPatch,
  legacyGoal,
  resolveGoal,
  signedDelta,
  weeklyChangeKg,
  DEFAULT_FACTORS,
  DEFAULT_WEEK_MAP,
  bmr,
  dayTypeForDate,
  localDateKey,
  macrosForAllDays,
  macrosForDay,
  needsConfirmation,
  resolveFormula,
  roundToStep,
  validateProfile,
  type NutritionProfile,
} from './nutrition'

const base: NutritionProfile = {
  weightKg: 70,
  heightCm: 175,
  age: 25,
  sex: 'male',
  proteinPerKg: 1.8,
  fatPerKg: 1.0,
  deficit: 150,
  factors: DEFAULT_FACTORS,
}

describe('caso de referencia (70 kg, 175 cm, 25 a, hombre)', () => {
  it('BMR ≈ 1673.75', () => {
    expect(bmr(base)).toBeCloseTo(1673.75, 5)
  })

  it('día de entreno ≈ 2445 kcal, 126 P, 70 G, 328 C', () => {
    const m = macrosForDay(base, 'entreno')
    expect(Math.abs(m.kcal - 2445)).toBeLessThanOrEqual(10)
    expect(m.proteinG).toBe(126)
    expect(m.fatG).toBe(70)
    expect(Math.abs(m.carbsG - 328)).toBeLessThanOrEqual(3)
  })

  it('descanso activo ≈ 2290 y descanso ≈ 2025', () => {
    expect(Math.abs(macrosForDay(base, 'descanso_activo').kcal - 2290)).toBeLessThanOrEqual(10)
    expect(Math.abs(macrosForDay(base, 'descanso').kcal - 2025)).toBeLessThanOrEqual(10)
  })

  it('proteína y grasa son iguales todos los días; solo cambian los carbos', () => {
    const all = macrosForAllDays(base)
    expect(all.entreno.proteinG).toBe(all.descanso.proteinG)
    expect(all.entreno.fatG).toBe(all.descanso.fatG)
    expect(all.entreno.carbsG).toBeGreaterThan(all.descanso_activo.carbsG)
    expect(all.descanso_activo.carbsG).toBeGreaterThan(all.descanso.carbsG)
  })

  it('las kcal objetivo son múltiplos de 5', () => {
    for (const m of Object.values(macrosForAllDays(base))) expect(m.kcal % 5).toBe(0)
  })
})

describe('otros casos', () => {
  it('otro peso: 75 kg, 180 cm, 30 a, hombre, prot 1.7', () => {
    const p: NutritionProfile = { ...base, weightKg: 75, heightCm: 180, age: 30, proteinPerKg: 1.7 }
    // BMR = 750 + 1125 - 150 + 5 = 1730; entreno = 2681.5 - 150 = 2531.5 -> 2530
    expect(bmr(p)).toBe(1730)
    const m = macrosForDay(p, 'entreno')
    expect(m.kcal).toBe(2530)
    expect(m.proteinG).toBe(128) // 127.5
    expect(m.fatG).toBe(75)
    expect(m.carbsG).toBe(Math.round((2530 - 127.5 * 4 - 75 * 9) / 4))
  })

  it('mujer: 60 kg, 165 cm, 25 a', () => {
    const p: NutritionProfile = {
      ...base,
      weightKg: 60,
      heightCm: 165,
      age: 25,
      sex: 'female',
      proteinPerKg: 1.7,
    }
    // BMR = 600 + 1031.25 - 125 - 161 = 1345.25
    expect(bmr(p)).toBeCloseTo(1345.25, 5)
    const m = macrosForDay(p, 'entreno')
    // 1345.25 * 1.55 = 2085.14 - 150 = 1935.14 -> 1935
    expect(m.kcal).toBe(1935)
    expect(m.proteinG).toBe(102)
    expect(m.fatG).toBe(60)
    expect(m.carbsG).toBe(Math.round((1935 - 102 * 4 - 60 * 9) / 4))
  })

  it('sexo "otro" usa la fórmula elegida y exige elegirla', () => {
    const p: NutritionProfile = { ...base, sex: 'other' }
    expect(resolveFormula(p)).toBeNull()
    expect(() => bmr(p)).toThrow()
    expect(validateProfile(p).some((w) => w.code === 'formula_required')).toBe(true)
    expect(bmr({ ...p, formulaForOther: 'female' })).toBeCloseTo(bmr(base) - 166, 5)
  })

  it('cambiar el peso o el slider de proteína recalcula las metas', () => {
    const a = macrosForDay(base, 'entreno')
    const heavier = macrosForDay({ ...base, weightKg: 65 }, 'entreno')
    const moreProtein = macrosForDay({ ...base, proteinPerKg: 2.2 }, 'entreno')
    expect(heavier.kcal).toBeGreaterThan(a.kcal)
    expect(moreProtein.proteinG).toBeGreaterThan(a.proteinG)
    expect(moreProtein.carbsG).toBeLessThan(a.carbsG)
  })

  it('la grasa no baja del piso de 0.8 g/kg', () => {
    expect(macrosForDay({ ...base, fatPerKg: 0.5 }, 'entreno').fatG).toBe(Math.round(0.8 * 70))
  })

  it('el déficit se limita al rango 0-500', () => {
    expect(macrosForDay({ ...base, deficit: 900 }, 'entreno').kcal).toBe(
      roundToStep(1673.75 * 1.55 - 500),
    )
    expect(macrosForDay({ ...base, deficit: -50 }, 'entreno').kcal).toBe(roundToStep(1673.75 * 1.55))
  })
})

describe('validaciones', () => {
  it('el perfil de referencia no pide confirmación', () => {
    expect(needsConfirmation(validateProfile(base))).toBe(false)
  })

  it('carbos < 50 g o kcal < BMR exigen confirmación', () => {
    const w = validateProfile({ ...base, proteinPerKg: 2.4, fatPerKg: 1.6, deficit: 500 })
    expect(w.some((x) => x.code === 'carbs_low')).toBe(true)
    expect(needsConfirmation(w)).toBe(true)
    const w2 = validateProfile({
      ...base,
      deficit: 500,
      factors: { ...DEFAULT_FACTORS, descanso: 1.0 },
    })
    expect(w2.some((x) => x.code === 'kcal_below_bmr')).toBe(true)
    expect(needsConfirmation(w2)).toBe(true)
  })

  it('edad < 18 muestra aviso sin bloquear', () => {
    const w = validateProfile({ ...base, age: 16 })
    expect(w.find((x) => x.code === 'minor')?.requiresConfirmation).toBe(false)
  })

  it('proteína fuera de 1.6-1.8 es solo informativa', () => {
    const w = validateProfile({ ...base, proteinPerKg: 1.4 })
    expect(w.find((x) => x.code === 'protein_out_of_recommended')?.requiresConfirmation).toBe(false)
  })
})

describe('mapa semanal', () => {
  it('lunes-domingo → tipo de día por defecto', () => {
    // 2026-11-09 es lunes
    const types = Array.from({ length: 7 }, (_, i) =>
      dayTypeForDate(new Date(2026, 10, 9 + i), DEFAULT_WEEK_MAP),
    )
    expect(types).toEqual([
      'entreno',
      'entreno',
      'descanso_activo',
      'entreno',
      'entreno',
      'descanso',
      'descanso',
    ])
  })

  it('el override de un día puntual manda', () => {
    expect(dayTypeForDate(new Date(2026, 10, 9), DEFAULT_WEEK_MAP, 'descanso')).toBe('descanso')
  })

  it('localDateKey usa la fecha local', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('Días con pasos (Entreno + cardio y Descanso activo)', () => {
  it('con 10 000 pasos: descanso activo ≈ 2290 y entreno + cardio = entreno + las mismas kcal de pasos', () => {
    const all = macrosForAllDays({ ...base, stepsGoal: 10000 })
    expect(Math.abs(all.descanso_activo.kcal - 2290)).toBeLessThanOrEqual(10)
    expect(all.entreno_cardio.kcal - all.entreno.kcal).toBeCloseTo(all.descanso_activo.kcal - all.descanso.kcal, -1)
    expect(all.entreno_cardio.proteinG).toBe(all.entreno.proteinG)
  })

  it('más pasos = más kcal en ambos días; los demás días no cambian', () => {
    const few = macrosForAllDays({ ...base, stepsGoal: 1000 })
    const many = macrosForAllDays({ ...base, stepsGoal: 40000 })
    expect(many.entreno_cardio.kcal).toBeGreaterThan(few.entreno_cardio.kcal + 500)
    expect(many.descanso_activo.kcal).toBeGreaterThan(few.descanso_activo.kcal + 500)
    expect(many.entreno.kcal).toBe(few.entreno.kcal)
    expect(many.descanso.kcal).toBe(few.descanso.kcal)
  })

  it('ajustes antiguos sin ese factor usan el valor por defecto', () => {
    const { entreno_cardio: _omit, ...old } = DEFAULT_FACTORS
    void _omit
    expect(macrosForDay({ ...base, factors: old as typeof DEFAULT_FACTORS }, 'entreno_cardio').kcal).toBe(
      macrosForDay(base, 'entreno_cardio').kcal,
    )
  })
})

describe('objetivo: déficit, recomposición, mantenimiento y superávit', () => {
  const maint = Math.round(1673.75 * 1.55) // entreno
  const kcal = (p: object) => macrosForDay({ ...base, ...p }, 'entreno').kcal

  it('cada modo suma o resta su cantidad al mantenimiento', () => {
    expect(Math.abs(kcal({ goal: 'deficit', goalKcal: 400 }) - (maint - 400))).toBeLessThanOrEqual(5)
    expect(Math.abs(kcal({ goal: 'recomp', goalKcal: 150 }) - (maint - 150))).toBeLessThanOrEqual(5)
    expect(Math.abs(kcal({ goal: 'surplus', goalKcal: 300 }) - (maint + 300))).toBeLessThanOrEqual(5)
    expect(Math.abs(kcal({ goal: 'maintain', goalKcal: 0 }) - maint)).toBeLessThanOrEqual(5)
  })

  it('mantenimiento ignora cualquier cantidad (no hay déficit ni superávit)', () => {
    expect(kcal({ goal: 'maintain', goalKcal: 400 })).toBe(kcal({ goal: 'maintain', goalKcal: 0 }))
  })

  it('al subir la cantidad del superávit suben las kcal y los carbos; la proteína y la grasa no cambian', () => {
    const a = macrosForDay({ ...base, goal: 'surplus', goalKcal: 100 }, 'entreno')
    const b = macrosForDay({ ...base, goal: 'surplus', goalKcal: 500 }, 'entreno')
    expect(b.kcal - a.kcal).toBe(400)
    expect(b.carbsG).toBeGreaterThan(a.carbsG)
    expect(b.proteinG).toBe(a.proteinG)
    expect(b.fatG).toBe(a.fatG)
  })

  it('al subir el déficit bajan las kcal; la cantidad se limita al rango del modo', () => {
    expect(kcal({ goal: 'deficit', goalKcal: 500 })).toBeLessThan(kcal({ goal: 'deficit', goalKcal: 100 }))
    expect(kcal({ goal: 'recomp', goalKcal: 999 })).toBe(kcal({ goal: 'recomp', goalKcal: GOAL_RANGE.recomp.max })) // tope 250
    expect(kcal({ goal: 'surplus', goalKcal: -50 })).toBe(kcal({ goal: 'maintain' }))
    expect(kcal({ goal: 'surplus', goalKcal: Number.NaN })).toBe(kcal({ goal: 'surplus', goalKcal: GOAL_RANGE.surplus.def }))
  })

  it('el orden de las kcal es déficit < recomposición < mantenimiento < superávit con los valores por defecto', () => {
    const v = GOAL_MODES.map((goal) => kcal({ goal, goalKcal: GOAL_RANGE[goal].def }))
    expect(v).toEqual([...v].sort((x, y) => x - y))
  })

  it('datos antiguos (solo «deficit») se interpretan igual que antes', () => {
    expect(legacyGoal(0)).toBe('maintain')
    expect(legacyGoal(150)).toBe('recomp')
    expect(legacyGoal(200)).toBe('recomp')
    expect(legacyGoal(300)).toBe('deficit')
    expect(resolveGoal({ deficit: 150 })).toEqual({ goal: 'recomp', amount: 150, delta: -150 })
    expect(kcal({ deficit: 150 })).toBe(kcal({ goal: 'recomp', goalKcal: 150, deficit: 150 }))
  })

  it('goalPatch limita la cantidad y mantiene sincronizado el campo heredado', () => {
    expect(goalPatch('deficit', 300)).toEqual({ goal: 'deficit', goalKcal: 300, deficit: 300 })
    expect(goalPatch('surplus', 250)).toEqual({ goal: 'surplus', goalKcal: 250, deficit: 0 })
    expect(goalPatch('maintain', 300)).toEqual({ goal: 'maintain', goalKcal: 0, deficit: 0 })
    expect(goalPatch('recomp', 900).goalKcal).toBe(250)
  })

  it('cambio de peso semanal orientativo', () => {
    expect(signedDelta('deficit', 300)).toBe(-300)
    expect(signedDelta('surplus', 300)).toBe(300)
    expect(weeklyChangeKg(-300)).toBeCloseTo(-0.27, 2)
    expect(weeklyChangeKg(250)).toBeCloseTo(0.23, 2)
    expect(weeklyChangeKg(0)).toBe(0)
  })

  it('el superávit no dispara la advertencia de kcal por debajo del BMR', () => {
    const w = validateProfile({ ...base, goal: 'surplus', goalKcal: 300 })
    expect(w.some((x) => x.code === 'kcal_below_bmr')).toBe(false)
  })
})
