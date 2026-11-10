import { AnimatedNumber } from '../../components/AnimatedNumber'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Slider } from '../../components/Slider'
import type { Settings } from '../../data/types'
import {
  GOAL_INFO,
  GOAL_MODES,
  GOAL_RANGE,
  goalPatch,
  macrosForDay,
  resolveFormula,
  resolveGoal,
  weeklyChangeKg,
  type GoalMode,
} from '../../lib/nutrition'

interface Props {
  draft: Settings
  update: (patch: Partial<Settings>) => void
}

const fmtKg = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${Math.abs(kg).toFixed(2)}`

/** Objetivo (déficit, recomposición, mantenimiento, superávit) y cuántas kcal por encima o por debajo del mantenimiento. */
export function GoalControls({ draft, update }: Props) {
  const plan = resolveGoal(draft)
  const range = GOAL_RANGE[plan.goal]
  const info = GOAL_INFO[plan.goal]
  const hasAmount = plan.goal !== 'maintain'
  const hasBody = [draft.weightKg, draft.heightCm, draft.age].every(Number.isFinite)
  const preview = !hasBody || resolveFormula(draft) === null ? null : macrosForDay(draft, 'entreno')
  const weekly = weeklyChangeKg(plan.delta)

  const chooseGoal = (goal: GoalMode) => {
    // Al cambiar de objetivo se parte de una cantidad típica de ese objetivo; al mover el control se ajusta.
    update(goalPatch(goal, goal === plan.goal ? plan.amount : GOAL_RANGE[goal].def))
  }

  return (
    <div className="space-y-3">
      <div>
        <span className="label" id="goal-label">
          Objetivo
        </span>
        <SegmentedControl
          ariaLabel="Objetivo"
          value={plan.goal}
          options={GOAL_MODES.map((g) => ({ value: g, label: GOAL_INFO[g].label, short: GOAL_INFO[g].short }))}
          onChange={chooseGoal}
        />
        <p className="mt-2 text-sm text-zinc-300">{info.blurb}</p>
      </div>

      {hasAmount && (
        <div>
          <label htmlFor="goal-kcal" className="label">
            {info.amountLabel}:{' '}
            <span className="tabular-nums text-emerald-400">
              {plan.goal === 'surplus' ? '+' : plan.goal === 'maintain' ? '' : '−'}
              {plan.amount} kcal al día
            </span>
          </label>
          <Slider
            id="goal-kcal"
            min={range.min}
            max={range.max}
            step={5}
            value={plan.amount}
            onChange={(amount) => update(goalPatch(plan.goal, amount))}
          />
        </div>
      )}

      <div className="rounded-lg bg-zinc-950 p-3 text-sm" aria-live="polite">
        {preview ? (
          <>
            <p className="text-zinc-300">
              En día de entreno: <span className="font-semibold tabular-nums text-zinc-100">
                <AnimatedNumber value={preview.kcal} duration={300} /> kcal
              </span>{' '}
              <span className="text-zinc-400">(mantenimiento {preview.maintenance})</span>
            </p>
            <p className="mt-1 text-zinc-400">
              {plan.goal === 'maintain'
                ? 'Peso estable: comes lo que gastas.'
                : `Cambio de peso estimado: ≈ ${fmtKg(weekly)} kg por semana (orientativo).`}
            </p>
          </>
        ) : (
          <p className="text-zinc-400">{hasBody ? 'Elige la fórmula de BMR para ver tus kcal.' : 'Completa tus datos para ver tus kcal.'}</p>
        )}
      </div>
    </div>
  )
}
