import { AnimatedNumber } from '../../components/AnimatedNumber'
import {
  DAY_TYPES,
  DEFAULT_STEPS_GOAL,
  DAY_TYPE_LABELS,
  macrosForAllDays,
  resolveFormula,
  type NutritionProfile,
} from '../../lib/nutrition'

/** Resultado en vivo para los tres tipos de día. */
export function MacroPreview({ profile }: { profile: NutritionProfile }) {
  const stepsGoal = profile.stepsGoal ?? DEFAULT_STEPS_GOAL
  if (resolveFormula(profile) === null) {
    return <p className="text-sm text-zinc-400">Elige la fórmula de BMR para ver tus metas.</p>
  }
  const all = macrosForAllDays(profile)
  return (
    <div>
      <p className="mb-2 text-sm text-zinc-400">
        BMR: <span className="font-semibold text-zinc-100">{all.entreno.bmr} kcal</span>
      </p>
      <div className="space-y-2" aria-live="polite">
        {DAY_TYPES.map((d) => (
          <div key={d} className="rounded-lg bg-zinc-950 p-3">
            <div className="flex items-baseline justify-between">
              <span className="min-w-0 font-medium">
                {DAY_TYPE_LABELS[d]}
                {(d === 'entreno_cardio' || d === 'descanso_activo') && (
                  <span className="block text-xs font-normal text-zinc-400">
                    + {stepsGoal.toLocaleString('es')} pasos
                  </span>
                )}
              </span>
              <span className="text-lg font-bold tabular-nums text-emerald-400"><AnimatedNumber value={all[d].kcal} duration={300} /> kcal</span>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2 text-center text-sm tabular-nums text-zinc-300">
              <span>P <AnimatedNumber value={all[d].proteinG} duration={300} /> g</span>
              <span>C <AnimatedNumber value={all[d].carbsG} duration={300} /> g</span>
              <span>G <AnimatedNumber value={all[d].fatG} duration={300} /> g</span>
            </div>
            <div className="mt-1 text-xs text-zinc-400">Mantenimiento {all[d].maintenance} kcal</div>
          </div>
        ))}
      </div>
    </div>
  )
}
