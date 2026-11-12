import { useState } from 'react'
import type { Session, Template } from '../../data/types'
import { useExercises, useSessions, useTemplate } from '../../hooks/data'
import { formatRecord, formatRecordValue, newRecords, RECORD_LABELS } from '../../lib/records'
import { formatClock } from '../../lib/timer'
import { fromDatetimeLocal, toDatetimeLocal } from '../../lib/dates'
import { finalizeSession, routineUpdate, sessionDoneCount, sessionVolume, unfinishedSetCount } from '../../lib/training'

interface Props {
  session: Session
  /** Momento en que se pulsó "Terminar" (fija la duración). */
  endedAt: number
  onBack: () => void
  /** `routine`: la rutina actualizada con los valores de hoy, si el usuario lo pidió. */
  onSave: (final: Session, routine?: Template) => void
  onDiscard: () => void
}

/** Pantalla "Guardar entrenamiento" (como Hevy): revisar, poner título y notas, guardar o descartar. */
export function SaveWorkout({ session, endedAt, onBack, onSave, onDiscard }: Props) {
  const [title, setTitle] = useState(session.title)
  const [notes, setNotes] = useState(session.notes ?? '')
  const [initialStart] = useState(() => toDatetimeLocal(session.startedAt))
  const [start, setStart] = useState(initialStart)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [updateRoutine, setUpdateRoutine] = useState(false)
  const template = useTemplate(session.templateId)
  const exercises = useExercises()
  const history = useSessions()

  const duration = Math.max(0, endedAt - session.startedAt)
  const startMs = fromDatetimeLocal(start)
  // Solo se puede mover el inicio hacia atrás (registrar un entrenamiento de antes), nunca al futuro.
  const dateValid = Number.isFinite(startMs) && startMs <= session.startedAt

  const preview = finalizeSession(session, { title, notes, now: endedAt })
  const done = sessionDoneCount(preview)
  const volume = Math.round(sessionVolume(preview))
  const unfinished = unfinishedSetCount(session)
  const canSave = done > 0 && dateValid
  // Cambios que el entrenamiento de hoy propone para su rutina (kg y reps distintos a los de la rutina).
  const proposal = template && done > 0 ? routineUpdate(template, session) : null
  const hasChanges = proposal !== null && proposal.changes.length > 0
  const names = new Map((exercises ?? []).map((e) => [e.id, e.name]))
  // Marcas que este entrenamiento le gana al historial (la primera vez que se hace un ejercicio no cuenta).
  const records = done > 0 && history ? newRecords(history, preview) : []
  const recordsByExercise = new Map<string, typeof records>()
  for (const r of records) recordsByExercise.set(r.exerciseId, [...(recordsByExercise.get(r.exerciseId) ?? []), r])

  const save = () =>
    onSave(
      finalizeSession(session, {
        title,
        notes,
        now: endedAt,
        // Solo si el usuario cambió el campo (el input no guarda los segundos).
        startedAt: dateValid && start !== initialStart ? startMs : undefined,
      }),
      updateRoutine && hasChanges ? { ...proposal.template, updatedAt: Date.now() } : undefined,
    )

  return (
    <div className="space-y-5">
      <header className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-4 py-2 backdrop-blur">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="Volver al entrenamiento">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </button>
        <h1 className="flex-1 text-center text-base font-semibold sm:text-lg">Guardar entrenamiento</h1>
        <button type="button" className="btn btn-primary px-5 text-base" disabled={!canSave} onClick={save}>
          Guardar
        </button>
      </header>

      <div className="relative">
        <label htmlFor="save-title" className="sr-only">
          Título del entrenamiento
        </label>
        <input
          id="save-title"
          className="w-full bg-transparent pr-12 text-3xl font-bold uppercase outline-none placeholder:text-zinc-400 focus-visible:outline-emerald-400"
          value={title}
          placeholder="Título"
          onChange={(e) => setTitle(e.target.value)}
        />
        {title !== '' && (
          <button type="button" className="btn btn-ghost absolute right-0 top-1/2 -translate-y-1/2 rounded-full" aria-label="Borrar título" onClick={() => setTitle('')}>
            ✕
          </button>
        )}
      </div>

      <div>
        <label htmlFor="save-notes" className="sr-only">
          Notas del entrenamiento
        </label>
        <textarea
          id="save-notes"
          className="min-h-24 w-full resize-none bg-transparent text-lg outline-none placeholder:text-zinc-400 focus-visible:outline-emerald-400"
          placeholder="¿Cómo te fue el entrenamiento?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <section aria-label="Resumen" className="grid grid-cols-3 gap-2 border-y border-zinc-800 py-4">
        <Stat label="Duración" value={formatClock(duration / 1000)} accent />
        <Stat label="Volumen" value={`${volume.toLocaleString('es-419')} kg`} />
        <Stat label="Series" value={String(done)} />
      </section>

      {records.length > 0 && (
        <section aria-label="Récords nuevos" className="space-y-2 rounded-xl border border-amber-400/40 bg-amber-950/20 p-4">
          <h2 className="font-semibold text-amber-300">
            🏆 {recordsByExercise.size === 1 ? 'Récord nuevo' : `Récords nuevos en ${recordsByExercise.size} ejercicios`}
          </h2>
          <ul className="space-y-2">
            {[...recordsByExercise].map(([exerciseId, list]) => (
              <li key={exerciseId}>
                <div className="font-medium">{names.get(exerciseId) ?? 'Ejercicio'}</div>
                <ul className="text-sm text-zinc-300">
                  {list.map((r) => (
                    <li key={r.kind}>
                      {RECORD_LABELS[r.kind]}: <span className="font-semibold text-amber-200">{formatRecord(r.kind, r.value, r.kg, r.reps)}</span>
                      <span className="text-zinc-400"> (antes {formatRecordValue(r.kind, r.before)})</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {done === 0 && (
        <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
          No marcaste ninguna serie como hecha, así que no hay nada que guardar. Vuelve para completar series o descarta el entrenamiento.
        </p>
      )}
      {done > 0 && unfinished > 0 && (
        <p role="status" className="rounded-lg bg-amber-950 p-3 text-sm text-amber-200">
          Tienes {unfinished} {unfinished === 1 ? 'serie sin marcar' : 'series sin marcar'}: no se guardarán. Si las hiciste, vuelve y márcalas.
        </p>
      )}

      {hasChanges && template && (
        <section aria-label="Actualizar la rutina" className="space-y-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-emerald-500" checked={updateRoutine} onChange={(e) => setUpdateRoutine(e.target.checked)} />
            <span className="min-w-0">
              <span className="block font-semibold">Actualizar la rutina «{template.title}»</span>
              <span className="block text-sm text-zinc-400">
                Usa los kg y reps de hoy como los nuevos valores de la rutina ({proposal.changes.length}{' '}
                {proposal.changes.length === 1 ? 'cambio' : 'cambios'}). El rango no se modifica.
              </span>
            </span>
          </label>
          <details className="text-sm text-zinc-300">
            <summary className="cursor-pointer py-1 font-medium">Ver cambios</summary>
            <ul className="mt-2 space-y-1.5">
              {proposal.changes.map((c) => (
                <li key={`${c.exerciseId}-${c.set}`}>
                  <span className="font-medium text-zinc-100">{names.get(c.exerciseId) ?? 'Ejercicio'}</span> · serie {c.set}
                  {c.added ? ' (nueva)' : ''}:{' '}
                  {[
                    c.kg ? `${c.kg.from === null ? '—' : c.kg.from} → ${c.kg.to} kg` : null,
                    c.reps ? `${c.reps.from} → ${c.reps.to} reps` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <div className="border-b border-zinc-800 pb-4">
        <label htmlFor="save-date" className="label">
          Fecha y hora de inicio
        </label>
        <input
          id="save-date"
          type="datetime-local"
          className="input w-full sm:w-72"
          value={start}
          max={initialStart}
          aria-invalid={!dateValid}
          onChange={(e) => setStart(e.target.value)}
        />
        {!dateValid && <p className="mt-1 text-sm text-red-400">La fecha no puede ser posterior al inicio real del entrenamiento.</p>}
      </div>

      <div className="space-y-3 pb-8 text-center">
        {confirmDiscard ? (
          <div className="space-y-3 rounded-xl border border-red-500/40 bg-red-950/30 p-4" role="alertdialog" aria-label="Confirmar descarte">
            <p className="font-medium">¿Descartar este entrenamiento?</p>
            <p className="text-sm text-zinc-400">Se perderá todo lo que registraste. No se puede deshacer.</p>
            <div className="flex justify-center gap-2">
              <button type="button" className="btn" onClick={() => setConfirmDiscard(false)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-danger" onClick={onDiscard}>
                Sí, descartar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost min-h-12 w-full text-base text-red-400" onClick={() => setConfirmDiscard(true)}>
            Descartar entrenamiento
          </button>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-xs text-zinc-400">{label}</div>
      <div className={`text-2xl font-semibold tabular-nums ${accent ? 'text-emerald-400' : ''}`}>{value}</div>
    </div>
  )
}
