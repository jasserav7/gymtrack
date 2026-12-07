import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ExerciseInfoDialog } from '../../components/ExerciseInfoDialog'
import { ExerciseThumb } from '../../components/ExerciseThumb'
import type { Exercise, Template } from '../../data/types'
import { useActiveSession, useExercises, useTemplate } from '../../hooks/data'
import { estimatedDurationSec, formatDuration, formatRestLabel, repsSummary, setsByMuscle, templateStats } from '../../lib/training'
import { startSession } from './startSession'

/** Detalle de una rutina (como en Hevy): ejercicios con foto, series, reps y descanso, y un resumen con series por músculo. */
export function RoutineDetailPage() {
  const { id } = useParams()
  const template = useTemplate(id)
  const exercises = useExercises()
  const active = useActiveSession()

  if (template === undefined || exercises === undefined || active === undefined) return null
  if (template === null) {
    return (
      <div className="space-y-3">
        <p className="card text-zinc-300">Esa rutina no existe.</p>
        <Link viewTransition to="/entrenamiento" className="btn">
          Volver
        </Link>
      </div>
    )
  }
  return <RoutineDetail template={template} exercises={exercises} canStart={!active} />
}

function RoutineDetail({ template, exercises, canStart }: { template: Template; exercises: Exercise[]; canStart: boolean }) {
  const navigate = useNavigate()
  const [info, setInfo] = useState<Exercise | null>(null)
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const stats = templateStats(template)
  const muscles = setsByMuscle(template, byId)
  const maxSets = Math.max(1, ...muscles.map((m) => m.sets))

  const start = async () => {
    await startSession(template)
    navigate('/entrenamiento/sesion', { viewTransition: true })
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <Link viewTransition to="/entrenamiento" className="btn btn-ghost" aria-label="Volver a Entrenamiento">
          ←
        </Link>
        <h1 className="min-w-0 truncate font-display text-xl font-semibold uppercase tracking-[0.1em]">{template.title || 'Rutina sin título'}</h1>
      </header>

      <div className="@container">
        <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:grid-rows-[auto_1fr] @3xl:items-start">
          <div className="grid grid-cols-2 gap-3 @3xl:col-start-2 @3xl:row-start-1">
            <button type="button" className="btn btn-primary min-h-12" disabled={!canStart} onClick={() => void start()}>
              Empezar rutina
            </button>
            <Link viewTransition to={`/entrenamiento/rutina/${template.id}`} className="btn min-h-12">
              Editar rutina
            </Link>
            {!canStart && <p className="col-span-2 text-xs text-zinc-400">Termina tu entrenamiento en curso para empezar otro.</p>}
          </div>

          <section aria-label="Ejercicios" className="card @3xl:col-start-1 @3xl:row-span-2 @3xl:row-start-1">
            {template.exercises.length === 0 ? (
              <p className="text-sm text-zinc-400">Esta rutina aún no tiene ejercicios. Toca «Editar rutina» para añadirlos.</p>
            ) : (
              <ul className="divide-y divide-zinc-800/70">
                {template.exercises.map((e) => {
                  const exercise = byId.get(e.exerciseId)
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <ExerciseThumb exercise={exercise} size={56} onClick={exercise ? () => setInfo(exercise) : undefined} />
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug">{exercise?.name ?? 'Ejercicio eliminado'}</p>
                        <p className="text-sm text-zinc-400">
                          {e.sets.length} {e.sets.length === 1 ? 'serie' : 'series'} · {repsSummary(e.sets)} reps · <span className="whitespace-nowrap">Descanso {formatRestLabel(e.restSec)}</span>
                        </p>
                        {e.note && <p className="mt-0.5 text-sm text-zinc-400">{e.note}</p>}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="summary-h" className="card space-y-4 @3xl:col-start-2 @3xl:row-start-2">
            <h2 id="summary-h" className="font-semibold">
              Resumen de la rutina
            </h2>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-zinc-400">Ejercicios</dt>
                <dd className="text-lg font-semibold tabular-nums">{stats.exercises}</dd>
              </div>
              <div>
                <dt className="text-zinc-400">Series</dt>
                <dd className="text-lg font-semibold tabular-nums">{stats.sets}</dd>
              </div>
              <div>
                <dt className="text-zinc-400">Duración est.</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatDuration(estimatedDurationSec(template))}</dd>
              </div>
            </dl>

            {muscles.length > 0 && (
              <div>
                <div className="mb-2 flex justify-between text-sm text-zinc-400">
                  <span>Músculo</span>
                  <span>Series</span>
                </div>
                <ul className="space-y-2">
                  {muscles.map((m) => (
                    <li key={m.muscle} className="grid grid-cols-[6.5rem_minmax(0,1fr)_1.5rem] items-center gap-2 text-sm">
                      <span className="truncate">{m.muscle}</span>
                      <span className="h-3 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                        <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(m.sets / maxSets) * 100}%` }} />
                      </span>
                      <span className="text-right tabular-nums text-zinc-300">{m.sets}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>

      {info && <ExerciseInfoDialog exercise={info} onClose={() => setInfo(null)} />}
    </div>
  )
}
