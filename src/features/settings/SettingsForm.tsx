import { useState } from 'react'
import { repos } from '../../hooks/data'
import type { Settings } from '../../data/types'
import { NumberField } from '../../components/NumberField'
import { sanitizeWarmup } from '../../lib/warmup'
import { Slider } from '../../components/Slider'
import { NotificationPermission } from './NotificationPermission'
import { GoalControls } from './GoalControls'
import { WarmupControls } from './WarmupControls'
import { playBeep, unlockAudio } from '../../platform/audio'
import { DEFAULT_SOUND_STYLE, SOUND_STYLE_LABELS, SOUND_STYLES } from '../../lib/sounds'
import {
  DAY_TYPES,
  FACTOR_DAY_TYPES,
  stepsKcal,
  DAY_TYPE_LABELS,
  LIMITS,
  DEFAULT_FACTORS,
  DEFAULT_STEPS_GOAL,
  factorFor,
  goalPatch,
  legacyGoal,
  STEPS_LIMITS,
  needsConfirmation,
  resolveFormula,
  validateProfile,
  withDayType,
  type DayType,
  type Sex,
} from '../../lib/nutrition'
import { inputErrors } from './validation'
import { MacroPreview } from './MacroPreview'

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const

interface Props {
  initial: Settings
  mode: 'onboarding' | 'settings'
  onSaved?: () => void
}

export function SettingsForm({ initial, mode, onSaved }: Props) {
  const [draft, setDraft] = useState<Settings>(() => ({
    ...initial,
    factors: { ...DEFAULT_FACTORS, ...initial.factors },
    // Ajustes guardados antes de existir los objetivos: se deduce el objetivo del déficit que tenían.
    ...(initial.goal ? {} : goalPatch(legacyGoal(initial.deficit), initial.deficit)),
  }))
  const [confirmed, setConfirmed] = useState(false)
  const [saved, setSaved] = useState(false)

  const update = (patch: Partial<Settings>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setConfirmed(false)
    setSaved(false)
  }

  // En el registro peso, estatura, edad y sexo empiezan vacíos: hay que rellenarlos para ver las metas y guardar.
  const [sexChosen, setSexChosen] = useState(mode === 'settings')
  const incomplete = Number.isNaN(draft.weightKg) || Number.isNaN(draft.heightCm) || Number.isNaN(draft.age) || !sexChosen
  const errors = incomplete ? [] : inputErrors(draft)
  const formulaMissing = resolveFormula(draft) === null
  const warnings = !incomplete && errors.length === 0 ? validateProfile(draft) : []
  const mustConfirm = needsConfirmation(warnings) && !formulaMissing
  const canSave = !incomplete && errors.length === 0 && !formulaMissing && (!mustConfirm || confirmed)

  const save = async () => {
    await repos.settings.save({ ...draft, ...(draft.warmup ? { warmup: sanitizeWarmup(draft.warmup) } : {}), onboarded: true })
    setSaved(true)
    onSaved?.()
  }

  return (
    <div className="@container">
    <form
      className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_20rem]"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) void save()
      }}
    >
      <div className="space-y-4">
        <section className="card space-y-3" aria-labelledby="s-body">
          <h2 id="s-body" className="font-semibold">
            Tus datos
          </h2>
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <NumberField id="weight" label="Peso" suffix="kg" value={draft.weightKg} min={30} max={300} onChange={(weightKg) => update({ weightKg })} />
            <NumberField id="height" label="Estatura" suffix="cm" value={draft.heightCm} min={100} max={250} onChange={(heightCm) => update({ heightCm })} />
            <NumberField id="age" label="Edad" suffix="años" value={draft.age} min={12} max={100} onChange={(age) => update({ age })} />
            <div>
              <label htmlFor="sex" className="label">
                Sexo
              </label>
              <select
                id="sex"
                className="input"
                value={sexChosen ? draft.sex : ''}
                onChange={(e) => {
                  setSexChosen(true)
                  update({ sex: e.target.value as Sex })
                }}
              >
                {!sexChosen && (
                  <option value="" disabled>
                    Elegir…
                  </option>
                )}
                <option value="male">Hombre</option>
                <option value="female">Mujer</option>
                <option value="other">Otro / prefiero no decir</option>
              </select>
            </div>
          </div>
          {draft.sex === 'other' && (
            <div>
              <label htmlFor="formula" className="label">
                Fórmula de BMR a usar
              </label>
              <select
                id="formula"
                className="input"
                value={draft.formulaForOther ?? ''}
                onChange={(e) =>
                  update({ formulaForOther: e.target.value === '' ? undefined : (e.target.value as 'male' | 'female') })
                }
              >
                <option value="">Elegir…</option>
                <option value="male">Masculina (+5)</option>
                <option value="female">Femenina (−161)</option>
              </select>
            </div>
          )}
        </section>

        <section className="card space-y-4" aria-labelledby="s-macros">
          <h2 id="s-macros" className="font-semibold">
            Macros y objetivo
          </h2>
          <GoalControls draft={draft} update={update} />
          <div>
            <label htmlFor="protein" className="label">
              Proteína: <span className="tabular-nums text-emerald-400">{draft.proteinPerKg.toFixed(2)} g/kg</span>{' '}
              {!incomplete && <span className="text-zinc-400">({Math.round(draft.proteinPerKg * draft.weightKg)} g)</span>}
            </label>
            <Slider id="protein" min={LIMITS.proteinPerKg.min} max={LIMITS.proteinPerKg.max} step={0.05} value={draft.proteinPerKg} onChange={(proteinPerKg) => update({ proteinPerKg })} />
            <p className="text-xs text-zinc-400">
              Recomendado ({LIMITS.proteinPerKg.recommendedMin}-{LIMITS.proteinPerKg.recommendedMax} g/kg).
              Permitido {LIMITS.proteinPerKg.min}-{LIMITS.proteinPerKg.max}.
            </p>
          </div>
          <NumberField
            id="fat"
            label="Grasa"
            suffix="g/kg"
            value={draft.fatPerKg}
            min={0.3}
            max={3}
            hint={`Mínimo efectivo ${LIMITS.fatPerKgFloor} g/kg. Los carbohidratos son lo que sobra.`}
            onChange={(fatPerKg) => update({ fatPerKg })}
          />
        </section>

        <section className="card space-y-3" aria-labelledby="s-steps">
          <h2 id="s-steps" className="font-semibold">
            Pasos al día
          </h2>
          <NumberField
            id="steps"
            label="Objetivo de pasos al día"
            suffix="pasos"
            value={draft.stepsGoal ?? DEFAULT_STEPS_GOAL}
            min={STEPS_LIMITS.min}
            max={STEPS_LIMITS.max}
            hint={`«Entreno + cardio» = factor de Entreno + pasos; «Descanso activo» = factor de Descanso + pasos. ${incomplete ? '' : ` Tus pasos suman ≈ ${Math.round(stepsKcal(draft)).toLocaleString('es')} kcal a esos días.`}`}
            onChange={(stepsGoal) => update({ stepsGoal })}
          />
        </section>

        <section className="card space-y-3" aria-labelledby="s-warmup">
          <h2 id="s-warmup" className="font-semibold">
            Series de calentamiento
          </h2>
          <WarmupControls draft={draft} update={update} />
        </section>

        <section className="card space-y-3" aria-labelledby="s-factors">
          <h2 id="s-factors" className="font-semibold">
            Factores de actividad
          </h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-3">
            {FACTOR_DAY_TYPES.map((d) => (
              <NumberField
                key={d}
                id={`factor-${d}`}
                label={DAY_TYPE_LABELS[d]}
                value={factorFor(draft.factors, d)}
                min={1}
                max={2.5}
                onChange={(v) => update({ factors: { ...draft.factors, [d]: v } })}
              />
            ))}
          </div>
        </section>

        <section className="card space-y-3" aria-labelledby="s-week">
          <h2 id="s-week" className="font-semibold">
            Semana tipo
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
            {WEEKDAYS.map((name, i) => (
              <div key={name} className="min-w-0">
                <label htmlFor={`wd-${i}`} className="label">
                  {name}
                </label>
                <select
                  id={`wd-${i}`}
                  className="input"
                  value={draft.weekMap[i]}
                  onChange={(e) => update({ weekMap: withDayType(draft.weekMap, i, e.target.value as DayType) })}
                >
                  {DAY_TYPES.map((d) => (
                    <option key={d} value={d}>
                      {DAY_TYPE_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>

        <section className="card space-y-2" aria-labelledby="s-timer">
          <h2 id="s-timer" className="font-semibold">
            Temporizador de descanso
          </h2>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5 shrink-0 accent-emerald-500" checked={draft.timerSound} onChange={(e) => update({ timerSound: e.target.checked })} />
            Sonido al terminar
          </label>
          {draft.timerSound && (
            <fieldset className="space-y-2 pl-1">
              <legend className="label">Tipo de sonido</legend>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
                {SOUND_STYLES.map((style) => {
                  const selected = (draft.timerSoundStyle ?? DEFAULT_SOUND_STYLE) === style
                  return (
                    <label
                      key={style}
                      className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-emerald-400 ${
                        selected ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300' : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      <input
                        type="radio"
                        name="sound-style"
                        className="sr-only"
                        checked={selected}
                        onChange={() => {
                          update({ timerSoundStyle: style })
                          unlockAudio() // el cambio es un toque: sirve para desbloquear el audio y se oye al elegir
                          playBeep(style)
                        }}
                      />
                      {SOUND_STYLE_LABELS[style].label}
                    </label>
                  )
                })}
              </div>
              <p className="text-xs text-zinc-400">{SOUND_STYLE_LABELS[draft.timerSoundStyle ?? DEFAULT_SOUND_STYLE].hint}</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  unlockAudio()
                  playBeep(draft.timerSoundStyle ?? DEFAULT_SOUND_STYLE)
                }}
              >
                Probar sonido
              </button>
            </fieldset>
          )}
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5 shrink-0 accent-emerald-500" checked={draft.timerVibration} onChange={(e) => update({ timerVibration: e.target.checked })} />
            Vibrar al terminar (solo con la app abierta; no disponible en iOS)
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-emerald-500"
              checked={draft.timerNotification ?? true}
              onChange={(e) => update({ timerNotification: e.target.checked })}
            />
            Avisar con una notificación si la app está en segundo plano
          </label>
          {(draft.timerNotification ?? true) && <NotificationPermission />}
        </section>
      </div>

      <aside className="space-y-4 @3xl:sticky @3xl:top-4 @3xl:self-start">
        <section className="card" aria-labelledby="s-preview">
          <h2 id="s-preview" className="mb-2 font-semibold">
            Tus metas
          </h2>
          {incomplete ? (
            <p className="text-sm text-zinc-400">Completa peso, estatura, edad y sexo para ver tus metas.</p>
          ) : (
            <MacroPreview profile={draft} />
          )}
        </section>

        {(errors.length > 0 || warnings.length > 0) && (
          <section className="space-y-2" aria-live="polite">
            {errors.map((m) => (
              <p key={m} role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
                {m}
              </p>
            ))}
            {warnings.map((w) => (
              <p
                key={w.code + w.message}
                role={w.requiresConfirmation ? 'alert' : 'status'}
                className={`rounded-lg p-3 text-sm ${w.requiresConfirmation ? 'bg-amber-950 text-amber-200' : 'bg-zinc-800 text-zinc-300'}`}
              >
                {w.message}
              </p>
            ))}
          </section>
        )}

        {mustConfirm && (
          <label className="flex items-start gap-3 rounded-lg bg-amber-950 p-3 text-sm text-amber-100">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-amber-500" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Entiendo las advertencias y quiero guardar de todas formas.
          </label>
        )}

        <p className="text-xs text-zinc-400">
          Las cifras son estimaciones y no reemplazan a un profesional de la salud.
        </p>

        <button type="submit" className="btn btn-primary w-full" disabled={!canSave}>
          {mode === 'onboarding' ? 'Empezar' : 'Guardar cambios'}
        </button>
        {saved && mode === 'settings' && (
          <p role="status" className="text-center text-sm text-emerald-400">
            Guardado ✓
          </p>
        )}
      </aside>
    </form>
    </div>
  )
}
