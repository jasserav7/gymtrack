import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { CellInput } from '../../components/CellInput'
import { ExerciseInfoDialog } from '../../components/ExerciseInfoDialog'
import { ExerciseThumb } from '../../components/ExerciseThumb'
import { newId } from '../../data/defaults'
import type { Exercise, Session, SessionExercise } from '../../data/types'
import { repos, useActiveSession, useExercises, useSessions } from '../../hooks/data'
import { useNow } from '../../hooks/useNow'
import { useWakeLock } from '../../hooks/useWakeLock'
import { unlockAudio } from '../../platform/audio'
import { formatClock, startTimer } from '../../lib/timer'
import {
  addExerciseToSession,
  addSessionSet,
  formatRepRange,
  formatSet,
  previousByExercise,
  previousSetAt,
  removeSessionExercise,
  removeSessionSet,
  sessionDoneCount,
  sessionVolume,
  suggestProgression,
  updateSessionSet,
} from '../../lib/training'
import { ExercisePicker } from './ExercisePicker'

export function SessionPage() {
  const active = useActiveSession()
  const sessions = useSessions()
  const exercises = useExercises()

  if (active === undefined || sessions === undefined || exercises === undefined) return null
  if (active === null) return <Navigate to="/entrenamiento" replace />
  return <ActiveSession key={active.id} initial={active} sessions={sessions} exercises={exercises} />
}

interface Props {
  initial: Session
  sessions: Session[]
  exercises: Exercise[]
}

function ActiveSession({ initial, sessions, exercises }: Props) {
  const navigate = useNavigate()
  // Copia local para que escribir sea instantáneo; cada cambio también se guarda en IndexedDB.
  const [session, setSession] = useState<Session>(initial)
  const [picker, setPicker] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const now = useNow(1000)
  useWakeLock(true)

  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises])
  const previous = useMemo(() => previousByExercise(sessions), [sessions])

  const commit = (next: Session) => {
    setSession(next)
    void repos.sessions.save(next)
  }

  const toggleDone = (exIdx: number, setIdx: number) => {
    const ex = session.exercises[exIdx]
    const set = ex?.sets[setIdx]
    if (!ex || !set) return
    if (set.done) {
      commit(updateSessionSet(session, exIdx, setIdx, { done: false, completedAt: undefined }))
      return
    }
    const prev = previousSetAt(previous.get(ex.exerciseId), setIdx)
    const reps = set.reps ?? prev?.reps ?? null
    if (reps === null) return // sin reps no se puede completar
    const kg = set.kg ?? prev?.kg ?? ex.targets[setIdx]?.targetKg ?? 0
    unlockAudio() // gesto del usuario
    commit(updateSessionSet(session, exIdx, setIdx, { kg, reps, done: true, completedAt: Date.now() }))
    if (ex.restSec > 0) void repos.restTimer.set({ id: 'rest', ...startTimer(Date.now(), ex.restSec), sessionId: session.id })
  }

  const finish = async () => {
    const finalSession: Session = { ...session, endedAt: Date.now() }
    if (sessionDoneCount(finalSession) === 0) {
      await repos.sessions.remove(session.id)
    } else {
      await repos.sessions.save(finalSession)
    }
    await repos.restTimer.clear()
    navigate('/entrenamiento')
  }

  const cancel = async () => {
    await repos.sessions.remove(session.id)
    await repos.restTimer.clear()
    navigate('/entrenamiento')
  }

  const addExercises = (list: Exercise[]) => {
    let next = session
    for (const ex of list) next = addExerciseToSession(next, ex, newId())
    commit(next)
  }

  const done = sessionDoneCount(session)
  const total = session.exercises.reduce((n, e) => n + e.sets.length, 0)
  const volume = Math.round(sessionVolume(session))

  return (
    <div className="space-y-4">
      <header className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-4 py-2 backdrop-blur">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{session.title}</h1>
          <p className="text-xs tabular-nums text-zinc-400">
            {formatClock((now - session.startedAt) / 1000)} · {done}/{total} series · {volume} kg
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void finish()}>
          Terminar
        </button>
      </header>

      {session.exercises.length === 0 && (
        <p className="card text-sm text-zinc-400">Añade ejercicios para empezar a registrar series.</p>
      )}

      {session.exercises.map((ex, exIdx) => (
        <ExerciseBlock
          key={ex.id}
          ex={ex}
          name={byId.get(ex.exerciseId)?.name ?? 'Ejercicio eliminado'}
          exercise={byId.get(ex.exerciseId)}
          prev={previous.get(ex.exerciseId)}
          onToggle={(setIdx) => toggleDone(exIdx, setIdx)}
          onPatch={(setIdx, patch) => commit(updateSessionSet(session, exIdx, setIdx, patch))}
          onAddSet={() => commit(addSessionSet(session, exIdx))}
          onRemoveSet={(setIdx) => commit(removeSessionSet(session, exIdx, setIdx))}
          onRemove={() => commit(removeSessionExercise(session, exIdx))}
        />
      ))}

      <button type="button" className="btn w-full" onClick={() => setPicker(true)}>
        + Añadir ejercicio
      </button>

      <div className="pt-4 text-center">
        {confirmCancel ? (
          <button type="button" className="btn btn-danger" onClick={() => void cancel()}>
            ¿Seguro? Se perderá el entrenamiento
          </button>
        ) : (
          <button type="button" className="btn btn-ghost text-red-400" onClick={() => setConfirmCancel(true)}>
            Cancelar entrenamiento
          </button>
        )}
      </div>
      <p className="text-center text-xs text-zinc-400">
        <Link to="/entrenamiento" className="underline">
          Salir sin terminar
        </Link>{' '}
        (el entrenamiento queda guardado)
      </p>

      {picker && <ExercisePicker onAdd={addExercises} onClose={() => setPicker(false)} />}
    </div>
  )
}

interface BlockProps {
  ex: SessionExercise
  name: string
  exercise?: Exercise
  prev: Session['exercises'][number]['sets'] | undefined
  onToggle: (setIdx: number) => void
  onPatch: (setIdx: number, patch: Partial<SessionExercise['sets'][number]>) => void
  onAddSet: () => void
  onRemoveSet: (setIdx: number) => void
  onRemove: () => void
}

function ExerciseBlock({ ex, name, exercise, prev, onToggle, onPatch, onAddSet, onRemoveSet, onRemove }: BlockProps) {
  const [menu, setMenu] = useState(false)
  const [info, setInfo] = useState(false)
  const suggestion = suggestProgression(prev, ex.targets)
  const target = ex.targets[0]
  const sameTarget = ex.targets.length > 0 && ex.targets.every((t) => t.repsMin === target?.repsMin && t.repsMax === target?.repsMax)

  return (
    <section className="card" aria-label={name}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <ExerciseThumb exercise={exercise} onClick={exercise ? () => setInfo(true) : undefined} />
          <div className="min-w-0">
          <h2 className="font-semibold">{name}</h2>
          <p className="text-xs text-zinc-400">
            {ex.targets.length > 0 &&
              (sameTarget && target
                ? `Objetivo: ${ex.targets.length} × ${formatRepRange(target)} reps · `
                : `Objetivo: ${ex.targets.map(formatRepRange).join(' / ')} reps · `)}
            Descanso {formatClock(ex.restSec)}
          </p>
          </div>
        </div>
        <button type="button" className="btn btn-ghost" aria-label={`Más opciones de ${name}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          ⋮
        </button>
      </div>
      {info && exercise && <ExerciseInfoDialog exercise={exercise} onClose={() => setInfo(false)} />}
      {menu && (
        <div className="mt-2 flex">
          <button type="button" className="btn btn-danger ml-auto" onClick={onRemove}>
            Quitar ejercicio
          </button>
        </div>
      )}
      {ex.note && <p className="mt-2 rounded-lg bg-amber-950/40 p-2 text-sm text-amber-200">{ex.note}</p>}
      {suggestion && (
        <p role="note" className="mt-2 rounded-lg bg-emerald-950/50 p-2 text-sm text-emerald-300">
          ↑ {suggestion.message}
        </p>
      )}

      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-xs uppercase text-zinc-400">
            <th className="w-8 text-left font-medium">Serie</th>
            <th className="font-medium">Anterior</th>
            <th className="font-medium">Kg</th>
            <th className="font-medium">Reps</th>
            <th className="w-14 font-medium">RIR</th>
            <th className="w-12">
              <span className="sr-only">Hecha</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ex.sets.map((set, i) => {
            const p = previousSetAt(prev, i)
            const canComplete = set.done || set.reps !== null || p?.reps !== undefined
            return (
              <tr key={i} className={set.done ? 'bg-emerald-950/40' : ''}>
                <td className="py-1 pl-1 font-semibold">{i + 1}</td>
                <td className="px-1 text-center text-xs text-zinc-400">{p ? formatSet(p) : '—'}</td>
                <td className="px-1 py-1">
                  <CellInput
                    label={`Kg, serie ${i + 1}`}
                    value={set.kg}
                    placeholder={p?.kg !== undefined && p.kg !== null ? String(p.kg) : ex.targets[i]?.targetKg ? String(ex.targets[i]?.targetKg) : '0'}
                    onChange={(kg) => onPatch(i, { kg })}
                  />
                </td>
                <td className="px-1 py-1">
                  <CellInput
                    label={`Reps, serie ${i + 1}`}
                    value={set.reps}
                    placeholder={p?.reps !== undefined && p.reps !== null ? String(p.reps) : ex.targets[i] ? formatRepRange(ex.targets[i]) : ''}
                    onChange={(reps) => onPatch(i, { reps })}
                  />
                </td>
                <td className="px-1 py-1">
                  <select
                    className="input px-1 text-center"
                    aria-label={`RIR, serie ${i + 1}`}
                    value={set.rir ?? ''}
                    onChange={(e) => onPatch(i, { rir: e.target.value === '' ? undefined : Number(e.target.value) })}
                  >
                    <option value="">—</option>
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="pl-1">
                  <button
                    type="button"
                    className={`btn px-2 ${set.done ? 'btn-primary' : ''}`}
                    aria-label={set.done ? `Desmarcar serie ${i + 1}` : `Marcar serie ${i + 1} como hecha`}
                    aria-pressed={set.done}
                    disabled={!canComplete}
                    onClick={() => onToggle(i)}
                  >
                    ✓
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <div className="mt-3 flex gap-2">
        <button type="button" className="btn flex-1" onClick={onAddSet}>
          + Añadir serie
        </button>
        {ex.sets.length > 1 && (
          <button type="button" className="btn btn-ghost" onClick={() => onRemoveSet(ex.sets.length - 1)}>
            Quitar última
          </button>
        )}
      </div>
    </section>
  )
}
