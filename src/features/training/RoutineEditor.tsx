import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CellInput } from '../../components/CellInput'
import { ExerciseInfoDialog } from '../../components/ExerciseInfoDialog'
import { ExerciseThumb } from '../../components/ExerciseThumb'
import { newId } from '../../data/defaults'
import type { Exercise, Template, TemplateExercise } from '../../data/types'
import { repos, useExercises, useTemplates } from '../../hooks/data'
import { formatClock } from '../../lib/timer'
import { arrayMove, newTemplateSet, rangeOptions, rangeValue, restOptions, setReps, templateStats, withRange, withReps } from '../../lib/training'
import { ExercisePicker } from './ExercisePicker'

interface Props {
  initial: Template
  isNew: boolean
}

export function RoutineEditor({ initial, isNew }: Props) {
  const navigate = useNavigate()
  const exercises = useExercises()
  const templates = useTemplates()
  const [draft, setDraft] = useState<Template>(initial)
  const [picker, setPicker] = useState(false)
  const [saving, setSaving] = useState(false)

  const byId = new Map((exercises ?? []).map((e) => [e.id, e]))
  const stats = templateStats(draft)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const setRows = (fn: (rows: TemplateExercise[]) => TemplateExercise[]) =>
    setDraft((d) => ({ ...d, exercises: fn(d.exercises) }))

  const patchRow = (id: string, patch: Partial<TemplateExercise>) =>
    setRows((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  const move = (from: number, to: number) => setRows((rows) => arrayMove(rows, from, to))

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    setRows((rows) => {
      const from = rows.findIndex((r) => r.id === e.active.id)
      const to = rows.findIndex((r) => r.id === e.over?.id)
      return arrayMove(rows, from, to)
    })
  }

  const addExercises = (list: Exercise[]) =>
    setRows((rows) => [
      ...rows,
      ...list.map<TemplateExercise>((ex) => ({
        id: newId(),
        exerciseId: ex.id,
        note: '',
        restSec: 90,
        sets: [newTemplateSet()],
      })),
    ])

  const save = async () => {
    setSaving(true)
    const order = isNew ? (templates ?? []).length : draft.order
    await repos.templates.save({
      ...draft,
      title: draft.title.trim() || 'Rutina sin nombre',
      order,
      updatedAt: Date.now(),
    })
    navigate('/entrenamiento', { viewTransition: true })
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link viewTransition to="/entrenamiento" className="btn btn-ghost" aria-label="Volver">
            ←
          </Link>
          <h1 className="text-xl font-bold">{isNew ? 'Nueva rutina' : 'Editar rutina'}</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
          {isNew ? 'Guardar rutina' : 'Actualizar rutina'}
        </button>
      </header>

      <div className="card space-y-3">
        <div>
          <label htmlFor="routine-title" className="label">
            Título de la rutina
          </label>
          <input
            id="routine-title"
            className="input"
            value={draft.title}
            placeholder="Ej. Upper"
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          />
        </div>
        <p className="text-sm text-zinc-400">
          <span className="font-semibold text-zinc-100">{stats.exercises}</span> ejercicios ·{' '}
          <span className="font-semibold text-zinc-100">{stats.sets}</span> series en total
        </p>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={draft.exercises.map((r) => r.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-3">
            {draft.exercises.map((row, i) => (
              <ExerciseCard
                key={row.id}
                row={row}
                index={i}
                last={i === draft.exercises.length - 1}
                exercise={byId.get(row.exerciseId)}
                onChange={(patch) => patchRow(row.id, patch)}
                onMove={(to) => move(i, to)}
                onRemove={() => setRows((rows) => rows.filter((r) => r.id !== row.id))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {draft.exercises.length === 0 && (
        <p className="card text-sm text-zinc-400">Aún no hay ejercicios. Añade los de tu rutina.</p>
      )}

      <button type="button" className="btn w-full" onClick={() => setPicker(true)}>
        + Añadir ejercicio
      </button>

      {picker && <ExercisePicker onAdd={addExercises} onClose={() => setPicker(false)} />}
    </div>
  )
}

interface CardProps {
  row: TemplateExercise
  index: number
  last: boolean
  exercise?: Exercise
  onChange: (patch: Partial<TemplateExercise>) => void
  onMove: (to: number) => void
  onRemove: () => void
}

function ExerciseCard({ row, index, last, exercise, onChange, onMove, onRemove }: CardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id })
  const [menu, setMenu] = useState(false)
  const [info, setInfo] = useState(false)
  const name = exercise?.name ?? 'Ejercicio eliminado'

  const patchSet = (i: number, patch: Partial<TemplateExercise['sets'][number]>) =>
    onChange({ sets: row.sets.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const replaceSet = (i: number, next: TemplateExercise['sets'][number]) =>
    onChange({ sets: row.sets.map((s, k) => (k === i ? next : s)) })

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`card ${isDragging ? 'relative z-10 opacity-90 ring-2 ring-emerald-400' : ''}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost cursor-grab touch-none px-2 active:cursor-grabbing"
          aria-label={`Reordenar ${name}`}
          {...attributes}
          {...listeners}
        >
          <svg width="14" height="20" viewBox="0 0 14 20" fill="#a1a1aa" aria-hidden="true">
            {[3, 10].flatMap((x) => [4, 10, 16].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" />))}
          </svg>
        </button>
        <ExerciseThumb exercise={exercise} onClick={exercise ? () => setInfo(true) : undefined} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{name}</h2>
          {exercise && (
            <p className="text-xs text-zinc-400">
              {exercise.muscle} · {exercise.equipment}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          aria-label={`Más opciones de ${name}`}
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
        >
          ⋮
        </button>
      </div>

      {info && exercise && <ExerciseInfoDialog exercise={exercise} onClose={() => setInfo(false)} />}

      {menu && (
        <div className="mt-2 flex flex-wrap gap-2 rounded-lg bg-zinc-950 p-2">
          <button type="button" className="btn" disabled={index === 0} onClick={() => onMove(index - 1)}>
            ↑ Subir
          </button>
          <button type="button" className="btn" disabled={last} onClick={() => onMove(index + 1)}>
            ↓ Bajar
          </button>
          <button type="button" className="btn btn-danger ml-auto" onClick={onRemove}>
            Quitar ejercicio
          </button>
        </div>
      )}

      <div className="mt-3 space-y-3">
        <div>
          <label htmlFor={`note-${row.id}`} className="label">
            Nota
          </label>
          <textarea
            id={`note-${row.id}`}
            className="input min-h-16 py-2"
            placeholder="Añadir nota fija"
            value={row.note}
            onChange={(e) => onChange({ note: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor={`rest-${row.id}`} className="label">
            Temporizador de descanso
          </label>
          <select
            id={`rest-${row.id}`}
            className="input w-40"
            value={row.restSec}
            onChange={(e) => onChange({ restSec: Number(e.target.value) })}
          >
            {restOptions(row.restSec).map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Sin descanso' : formatClock(s)}
              </option>
            ))}
          </select>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase text-zinc-400">
              <th className="w-8 text-left font-medium">Serie</th>
              <th className="font-medium">Kg</th>
              <th className="font-medium">Reps</th>
              <th className="w-[4.5rem] font-medium min-[360px]:w-[5.75rem]">Rango</th>
              <th className="w-9">
                <span className="sr-only">Quitar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {row.sets.map((s, i) => (
              <tr key={i}>
                <td className="py-1 font-semibold">{i + 1}</td>
                <td className="px-1 py-1">
                  <CellInput
                    label={`Kg objetivo, serie ${i + 1}`}
                    value={s.targetKg ?? null}
                    placeholder="—"
                    onChange={(v) => patchSet(i, { targetKg: v ?? undefined })}
                  />
                </td>
                <td className="px-1 py-1">
                  <CellInput
                    label={`Reps hechas, serie ${i + 1}`}
                    value={setReps(s)}
                    onChange={(v) => {
                      if (v !== null && v > 0) replaceSet(i, withReps(s, Math.round(v)))
                    }}
                  />
                </td>
                <td className="px-1 py-1">
                  <select
                    className="input pl-1.5 pr-0 text-center text-sm"
                    aria-label={`Rango de repeticiones, serie ${i + 1}`}
                    value={rangeValue(s)}
                    onChange={(e) => replaceSet(i, withRange(s, e.target.value))}
                  >
                    {rangeOptions(rangeValue(s)).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-ghost min-w-9 px-1"
                    aria-label={`Quitar serie ${i + 1}`}
                    disabled={row.sets.length <= 1}
                    onClick={() => onChange({ sets: row.sets.filter((_, k) => k !== i) })}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          className="btn w-full"
          onClick={() => {
            const lastSet = row.sets.at(-1)
            onChange({ sets: [...row.sets, lastSet ? { ...lastSet } : newTemplateSet()] })
          }}
        >
          + Añadir serie
        </button>
      </div>
    </li>
  )
}
