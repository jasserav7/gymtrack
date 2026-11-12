import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LineChart } from '../../components/LineChart'
import { SegmentedControl } from '../../components/SegmentedControl'
import type { Session } from '../../data/types'
import { repos, useExercises, useSessions } from '../../hooks/data'
import { formatDateLong } from '../../lib/dates'
import { exerciseHistory, exercisesWithHistory } from '../../lib/history'
import { localDateKey } from '../../lib/nutrition'
import { exerciseRecords, formatRecord, RECORD_LABELS, recordList } from '../../lib/records'
import { doneSets, sessionDoneCount, sessionVolume } from '../../lib/training'

type Metric = 'e1rm' | 'volume'

export function HistoryPage() {
  const sessions = useSessions()
  const exercises = useExercises()
  if (!sessions || !exercises) return null

  const finished = sessions.filter((s) => s.endedAt !== undefined)
  const names = new Map(exercises.map((e) => [e.id, e.name]))

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <Link viewTransition to="/entrenamiento" className="btn btn-ghost" aria-label="Volver">
          ←
        </Link>
        <h1 className="text-xl font-bold">Historial</h1>
      </header>

      {finished.length === 0 ? (
        <p className="card text-sm text-zinc-400">Todavía no has terminado ningún entrenamiento.</p>
      ) : (
        <>
          <ExerciseProgress sessions={finished} names={names} />
          <section aria-labelledby="sessions-h" className="space-y-2">
            <h2 id="sessions-h" className="text-lg font-semibold">
              Sesiones ({finished.length})
            </h2>
            {finished.map((s) => (
              <SessionCard key={s.id} session={s} names={names} />
            ))}
          </section>
        </>
      )}
    </div>
  )
}

function ExerciseProgress({ sessions, names }: { sessions: Session[]; names: Map<string, string> }) {
  const options = useMemo(
    () =>
      [...exercisesWithHistory(sessions)]
        .map((id) => ({ id, name: names.get(id) ?? 'Ejercicio eliminado' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [sessions, names],
  )
  const [chosen, setChosen] = useState<string>('')
  const [metric, setMetric] = useState<Metric>('e1rm')
  const exerciseId = options.some((o) => o.id === chosen) ? chosen : (options[0]?.id ?? '')
  const points = useMemo(() => exerciseHistory(sessions, exerciseId), [sessions, exerciseId])
  const records = useMemo(() => recordList(exerciseRecords(sessions, exerciseId)), [sessions, exerciseId])

  if (options.length === 0) return null

  const last = points.at(-1)
  const first = points[0]

  return (
    <section className="card space-y-3" aria-labelledby="prog-h">
      <h2 id="prog-h" className="font-semibold">
        Progreso por ejercicio
      </h2>
      <div>
        <label htmlFor="prog-ex" className="label">
          Ejercicio
        </label>
        <select id="prog-ex" className="input" value={exerciseId} onChange={(e) => setChosen(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <SegmentedControl
        ariaLabel="Métrica"
        value={metric}
        options={[
          { value: 'e1rm', label: '1RM estimado (kg)' },
          { value: 'volume', label: 'Volumen (kg)' },
        ]}
        onChange={setMetric}
      />

      <LineChart
        ariaLabel={`Gráfica de ${metric === 'e1rm' ? '1RM estimado' : 'volumen'} por sesión`}
        yFormat={(y) => String(Math.round(y))}
        series={[
          {
            id: metric,
            label: metric === 'e1rm' ? '1RM estimado (Epley)' : 'Volumen por sesión',
            color: '#34d399',
            kind: 'line',
            points: points.map((p) => ({ x: p.startedAt, y: p[metric] })),
          },
        ]}
      />

      {records.length > 0 && (
        <div className="rounded-lg bg-zinc-950 p-3" aria-label="Récords personales">
          <h3 className="mb-1 text-sm font-semibold text-amber-300">🏆 Récords personales</h3>
          <dl className="space-y-1 text-sm">
            {records.map((r) => (
              <div key={r.kind} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-zinc-300">{RECORD_LABELS[r.kind]}</dt>
                <dd className="tabular-nums">
                  <span className="font-semibold">{formatRecord(r.kind, r.value, r.kg, r.reps)}</span>
                  <span className="text-zinc-400"> · {formatDateLong(localDateKey(new Date(r.startedAt)))}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {last && first && points.length > 1 && (
        <p className="text-sm text-zinc-400">
          Mejor serie: {first.bestSet.kg} kg × {first.bestSet.reps} → {last.bestSet.kg} kg × {last.bestSet.reps}
        </p>
      )}
      {points.length === 1 && last && (
        <p className="text-sm text-zinc-400">
          Una sesión registrada: {last.bestSet.kg} kg × {last.bestSet.reps}. Con más sesiones verás la línea de progreso.
        </p>
      )}
    </section>
  )
}

function SessionCard({ session, names }: { session: Session; names: Map<string, string> }) {
  const [confirm, setConfirm] = useState(false)
  const minutes = Math.max(1, Math.round(((session.endedAt ?? session.startedAt) - session.startedAt) / 60_000))
  const date = formatDateLong(localDateKey(new Date(session.startedAt)))

  return (
    <details className="card group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
        <span>
          <span className="block font-semibold">{session.title}</span>
          <span className="block text-xs text-zinc-400">{date}</span>
        </span>
        <span className="text-right text-xs tabular-nums text-zinc-400">
          {minutes} min · {sessionDoneCount(session)} series
          <br />
          {Math.round(sessionVolume(session)).toLocaleString('es-419')} kg
        </span>
      </summary>
      <div className="mt-3 space-y-3 border-t border-zinc-800 pt-3">
        {session.notes && <p className="whitespace-pre-wrap rounded-lg bg-zinc-950 p-3 text-sm text-zinc-300">{session.notes}</p>}
        {session.exercises.map((e) => {
          const sets = doneSets(e)
          if (sets.length === 0) return null
          return (
            <div key={e.id}>
              <div className="text-sm font-medium">{names.get(e.exerciseId) ?? 'Ejercicio eliminado'}</div>
              <div className="text-sm tabular-nums text-zinc-400">
                {sets.map((s) => `${s.kg ?? 0} kg × ${s.reps}${s.rir !== undefined ? ` (RIR ${s.rir})` : ''}`).join(' · ')}
              </div>
              {e.warmups && e.warmups.length > 0 && (
                <div className="text-xs tabular-nums text-zinc-400">
                  Calentamiento: {e.warmups.map((w) => `${w.kg ?? 0} kg × ${w.reps}`).join(' · ')}
                </div>
              )}
            </div>
          )
        })}
        <div className="flex justify-end">
          {confirm ? (
            <button type="button" className="btn btn-danger" onClick={() => void repos.sessions.remove(session.id)}>
              ¿Seguro? Eliminar sesión
            </button>
          ) : (
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(true)}>
              Eliminar sesión
            </button>
          )}
        </div>
      </div>
    </details>
  )
}
