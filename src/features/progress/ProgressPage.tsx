import { useMemo, useState } from 'react'
import { LineChart } from '../../components/LineChart'
import { NumberField } from '../../components/NumberField'
import { newId } from '../../data/defaults'
import type { BodyLog, BodyLogKind, Settings } from '../../data/types'
import { repos, useBodyLogs, useSettings } from '../../hooks/data'
import { addDays, formatDateLong, parseDateKey, todayKey } from '../../lib/dates'
import { GOAL_RANGE, goalPatch, needsConfirmation, resolveGoal, validateProfile } from '../../lib/nutrition'
import {
  applyDeltaToGoal,
  evaluateAdjustment,
  movingAverage,
  trendKgPerWeek,
  type LogPoint,
} from '../../lib/progress'

const KIND_LABEL: Record<BodyLogKind, string> = { weight: 'Peso', waist: 'Cintura' }
const KIND_UNIT: Record<BodyLogKind, string> = { weight: 'kg', waist: 'cm' }

const toPoint = (l: BodyLog): LogPoint => ({ date: l.date, value: l.value })
const fmtSigned = (n: number, digits = 2) => `${n > 0 ? '+' : ''}${n.toFixed(digits)}`

export function ProgressPage() {
  const settings = useSettings()
  const logs = useBodyLogs()

  const weights = useMemo(() => (logs ?? []).filter((l) => l.kind === 'weight').map(toPoint), [logs])
  const waists = useMemo(() => (logs ?? []).filter((l) => l.kind === 'waist').map(toPoint), [logs])

  if (!settings || logs === undefined) return null

  const lastWeight = weights.at(-1)
  const moving = movingAverage(weights)
  const avg7 = moving.at(-1)?.avg
  const trend = trendKgPerWeek(weights)
  const lastWaist = waists.at(-1)
  const firstWaist = waists[0]

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Progreso corporal</h1>

      <LogForm settings={settings} lastWeight={lastWeight?.value} lastWaist={lastWaist?.value} />

      <section aria-label="Resumen" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Peso actual" value={lastWeight ? `${lastWeight.value} kg` : '—'} />
        <Stat label="Promedio 7 días" value={avg7 !== undefined ? `${avg7} kg` : '—'} />
        <Stat
          label="Tendencia"
          value={trend !== null ? `${fmtSigned(trend)} kg/sem` : '—'}
          hint={trend === null ? 'Necesita 2 semanas con ≥ 2 pesajes' : 'Entre las dos últimas semanas'}
        />
        <Stat
          label="Cintura"
          value={lastWaist ? `${lastWaist.value} cm` : '—'}
          hint={lastWaist && firstWaist && waists.length > 1 ? `${fmtSigned(lastWaist.value - firstWaist.value, 1)} cm desde el inicio` : undefined}
        />
      </section>

      <section className="card space-y-2" aria-labelledby="w-chart">
        <h2 id="w-chart" className="font-semibold">
          Peso
        </h2>
        <LineChart
          ariaLabel="Gráfica de peso diario y promedio móvil de 7 días"
          yFormat={(y) => y.toFixed(1)}
          series={[
            { id: 'daily', label: 'Pesaje', color: '#a8a297', kind: 'dots', points: moving.map((m) => ({ x: parseDateKey(m.date).getTime(), y: m.value })) },
            { id: 'avg', label: 'Promedio móvil 7 días', color: '#c9a36b', kind: 'line', points: moving.map((m) => ({ x: parseDateKey(m.date).getTime(), y: m.avg })) },
          ]}
        />
      </section>

      {waists.length > 0 && (
        <section className="card space-y-2" aria-labelledby="c-chart">
          <h2 id="c-chart" className="font-semibold">
            Cintura
          </h2>
          <LineChart
            ariaLabel="Gráfica de cintura"
            yFormat={(y) => y.toFixed(1)}
            series={[
              { id: 'waist', label: 'Cintura (cm)', color: '#d0704f', kind: 'line', points: waists.map((w) => ({ x: parseDateKey(w.date).getTime(), y: w.value })) },
            ]}
          />
        </section>
      )}

      <AdjustmentPanel settings={settings} weights={weights} waists={waists} avg7={avg7} />

      <RecentLogs logs={logs} />

      <p className="text-center text-xs text-zinc-400">
        Las cifras son estimaciones y no reemplazan a un profesional de la salud.
      </p>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-3">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-zinc-400">{hint}</div>}
    </div>
  )
}

// ---------- Registro ----------

function LogForm({ settings, lastWeight, lastWaist }: { settings: Settings; lastWeight?: number; lastWaist?: number }) {
  const [date, setDate] = useState(todayKey())
  const [weight, setWeight] = useState(lastWeight ?? settings.weightKg)
  const [waist, setWaist] = useState(lastWaist ?? 70)
  const [saved, setSaved] = useState<string | null>(null)

  const save = async (kind: BodyLogKind, value: number) => {
    // Una medición por tipo y día: si ya existe, se reemplaza.
    const existing = (await repos.bodyLogs.list(kind)).find((l) => l.date === date)
    await repos.bodyLogs.save({ id: existing?.id ?? newId(), date, kind, value, createdAt: Date.now() })
    setSaved(`${KIND_LABEL[kind]} registrado (${value} ${KIND_UNIT[kind]}).`)
  }

  return (
    <section className="card space-y-3" aria-labelledby="log-h">
      <h2 id="log-h" className="font-semibold">
        Registrar medición
      </h2>
      <div>
        <label htmlFor="log-date" className="label">
          Fecha
        </label>
        <input id="log-date" type="date" className="input w-48" value={date} max={todayKey()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        {/* El campo muestra la fecha según el idioma del teléfono (a veces mes/día): aquí queda escrita sin ambigüedad. */}
        <p className="mt-1 text-sm text-zinc-400">{formatDateLong(date)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <NumberField id="log-weight" label="Peso" suffix="kg" value={weight} min={30} max={300} onChange={setWeight} />
          </div>
          <button type="button" className="btn btn-primary" disabled={!(weight >= 30 && weight <= 300)} onClick={() => void save('weight', weight)}>
            Guardar
          </button>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <NumberField id="log-waist" label="Cintura (semanal)" suffix="cm" value={waist} min={30} max={250} onChange={setWaist} />
          </div>
          <button type="button" className="btn btn-primary" disabled={!(waist >= 30 && waist <= 250)} onClick={() => void save('waist', waist)}>
            Guardar
          </button>
        </div>
      </div>
      {saved && (
        <p role="status" className="text-sm text-emerald-400">
          {saved}
        </p>
      )}
      <p className="text-xs text-zinc-400">Pésate 3-4 veces por semana, en ayunas y en condiciones parecidas. Mide la cintura una vez por semana.</p>
    </section>
  )
}

function RecentLogs({ logs }: { logs: BodyLog[] }) {
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const recent = [...logs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 12)
  if (recent.length === 0) return null
  return (
    <section className="card" aria-labelledby="recent-h">
      <h2 id="recent-h" className="mb-2 font-semibold">
        Últimas mediciones
      </h2>
      <ul className="divide-y divide-zinc-800">
        {recent.map((l) => (
          <li key={l.id} className="flex min-h-11 items-center justify-between gap-2">
            <span className="text-sm">
              <span className="text-zinc-400">{formatDateLong(l.date)} · </span>
              {KIND_LABEL[l.kind]}{' '}
              <span className="font-semibold tabular-nums">
                {l.value} {KIND_UNIT[l.kind]}
              </span>
            </span>
            {confirmId === l.id ? (
              <button type="button" className="btn btn-danger" onClick={() => void repos.bodyLogs.remove(l.id)}>
                ¿Seguro?
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" aria-label={`Eliminar ${KIND_LABEL[l.kind].toLowerCase()} del ${l.date}`} onClick={() => setConfirmId(l.id)}>
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------- Panel de ajuste semanal ----------

interface PanelProps {
  settings: Settings
  weights: LogPoint[]
  waists: LogPoint[]
  avg7?: number
}

function AdjustmentPanel({ settings, weights, waists, avg7 }: PanelProps) {
  const [justApplied, setJustApplied] = useState<string | null>(null)
  const plan = resolveGoal(settings)
  const evaluation = evaluateAdjustment({ weights, waists, since: settings.lastAdjustmentDate, goal: plan.goal })

  const apply = async (next: Settings) => {
    await repos.settings.save(next)
    const after = resolveGoal(next)
    setJustApplied(`tu ${after.goal === 'surplus' ? 'superávit' : 'déficit'} ahora es ${after.amount} kcal`)
  }

  return (
    <section className="card space-y-3" aria-labelledby="adj-h">
      <h2 id="adj-h" className="font-semibold">
        Ajuste semanal
      </h2>
      <p className="text-xs text-zinc-400">
        Se evalúa con tus últimas {3} semanas. Son solo sugerencias: nada cambia hasta que tú lo apliques.
        {settings.lastAdjustmentDate && (
          <>
            {' '}
            Último ajuste: {formatDateLong(settings.lastAdjustmentDate)}. Próxima evaluación desde el{' '}
            {formatDateLong(addDays(settings.lastAdjustmentDate, 21))}.
          </>
        )}
      </p>

      {evaluation.status === 'insufficient' ? (
        <div className="rounded-lg bg-zinc-950 p-3">
          <p className="text-sm">
            Semanas listas: <span className="font-semibold">{evaluation.weeksFound}/3</span>
          </p>
          <p className="mt-1 text-sm text-zinc-400">{evaluation.message}</p>
        </div>
      ) : (
        <Ready evaluation={evaluation} settings={settings} onApply={apply} />
      )}

      {justApplied !== null && (
        <p role="status" className="text-sm text-emerald-400">
          Ajuste aplicado: {justApplied}. Espera 3 semanas antes de volver a evaluar.
        </p>
      )}

      {avg7 !== undefined && Math.abs(avg7 - settings.weightKg) >= 0.3 && (
        <div className="rounded-lg bg-zinc-950 p-3 text-sm">
          <p className="text-zinc-300">
            Tu promedio de 7 días ({avg7} kg) difiere del peso en Ajustes ({settings.weightKg} kg). Tus metas usan el de Ajustes.
          </p>
          <button type="button" className="btn mt-2" onClick={() => void repos.settings.save({ ...settings, weightKg: avg7 })}>
            Usar {avg7} kg en Ajustes
          </button>
        </div>
      )}
    </section>
  )
}

type ReadyEvaluation = Extract<ReturnType<typeof evaluateAdjustment>, { status: 'ready' }>

function Ready({
  evaluation,
  settings,
  onApply,
}: {
  evaluation: ReadyEvaluation
  settings: Settings
  onApply: (s: Settings) => Promise<void>
}) {
  const [confirmed, setConfirmed] = useState(false)
  const { rule } = evaluation
  const plan = resolveGoal(settings)
  const newAmount = applyDeltaToGoal(plan.goal, plan.amount, rule.kcalDelta)
  const next: Settings = { ...settings, ...goalPatch(plan.goal, newAmount), lastAdjustmentDate: todayKey() }
  const label = plan.goal === 'surplus' ? 'superávit' : 'déficit'
  const range = GOAL_RANGE[plan.goal]
  const warnings = rule.kcalDelta !== 0 ? validateProfile(next) : []
  const mustConfirm = needsConfirmation(warnings)
  const requested = plan.goal === 'surplus' ? plan.amount + rule.kcalDelta : plan.amount - rule.kcalDelta
  const capped = rule.kcalDelta !== 0 && requested !== newAmount
  const canApply = rule.kcalDelta !== 0 && newAmount !== plan.amount && (!mustConfirm || confirmed)
  const tone =
    rule.code === 'hold' ? 'border-emerald-500/40 bg-emerald-950/30' : 'border-amber-500/40 bg-amber-950/30'

  return (
    <div className={`space-y-2 rounded-lg border p-3 ${tone}`}>
      <p className="text-xs text-zinc-400">
        {formatDateLong(evaluation.from)} – {formatDateLong(evaluation.to)} · cambio {fmtSigned(evaluation.rateKgPerWeek)} kg/sem
        {evaluation.waistDeltaCm !== null && <> · cintura {fmtSigned(evaluation.waistDeltaCm, 1)} cm</>}
      </p>
      <h3 className="text-lg font-bold">{rule.title}</h3>
      <p className="text-sm text-zinc-200">{rule.message}</p>
      {rule.kcalDelta !== 0 && (
        <p className="text-sm">
          Sugerencia: <span className="font-semibold">{rule.kcalDelta > 0 ? '+' : '−'}{Math.abs(rule.kcalDelta)} kcal/día</span> → {label} de {plan.amount} a{' '}
          <span className="font-semibold">{newAmount} kcal</span>.
          {capped && ` (Limitado por el rango de ${label} ${range.min}-${range.max}; para ir más allá, cambia el objetivo en Ajustes.)`}
        </p>
      )}
      {warnings.map((w) => (
        <p key={w.code + w.message} className="rounded bg-amber-950 p-2 text-xs text-amber-200">
          {w.message}
        </p>
      ))}
      {mustConfirm && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-amber-500" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          Entiendo las advertencias y quiero aplicar el ajuste.
        </label>
      )}
      {rule.kcalDelta !== 0 && (
        <button type="button" className="btn btn-primary" disabled={!canApply} onClick={() => void onApply(next)}>
          Aplicar: {label} {newAmount} kcal
        </button>
      )}
    </div>
  )
}
