import { useMemo, useState } from 'react'
import { ExerciseInfoDialog } from '../../components/ExerciseInfoDialog'
import { ExerciseThumb } from '../../components/ExerciseThumb'
import { Modal } from '../../components/Modal'
import { newId } from '../../data/defaults'
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type Muscle } from '../../data/types'
import { repos, useExercises } from '../../hooks/data'

interface LibraryProps {
  mode: 'manage' | 'pick'
  /** Ids seleccionados (solo modo pick). */
  selected?: ReadonlySet<string>
  onToggle?: (exercise: Exercise) => void
}

/** Biblioteca de ejercicios con búsqueda y filtros por músculo/equipo. */
export function ExerciseLibrary({ mode, selected, onToggle }: LibraryProps) {
  const exercises = useExercises()
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState<Muscle | ''>('')
  const [equipment, setEquipment] = useState<Equipment | ''>('')
  const [form, setForm] = useState<{ exercise?: Exercise } | null>(null)
  const [info, setInfo] = useState<Exercise | null>(null)
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (exercises ?? [])
      .filter((e) => !e.archived)
      .filter((e) => (muscle === '' || e.muscle === muscle) && (equipment === '' || e.equipment === equipment))
      .filter((e) => q === '' || e.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [exercises, query, muscle, equipment])

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" onClick={() => setForm({})}>
          + Ejercicio personalizado
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="lib-equipment" className="sr-only">
            Equipo
          </label>
          <select id="lib-equipment" className="input" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment | '')}>
            <option value="">Todo el equipo</option>
            {EQUIPMENT.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="lib-muscle" className="sr-only">
            Músculo
          </label>
          <select id="lib-muscle" className="input" value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle | '')}>
            <option value="">Todos los músculos</option>
            {MUSCLES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="lib-search" className="sr-only">
          Buscar ejercicios
        </label>
        <input id="lib-search" type="search" className="input" placeholder="Buscar ejercicios…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <p className="text-xs text-zinc-400" aria-live="polite">
        {list.length} ejercicio{list.length === 1 ? '' : 's'}
      </p>

      <ul className="divide-y divide-zinc-800">
        {list.map((e) => {
          const isSelected = selected?.has(e.id) ?? false
          return (
            <li key={e.id} className="flex min-w-0 items-center gap-1">
              {mode === 'pick' ? (
                <button
                  type="button"
                  className={`flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2 py-1 text-left ${isSelected ? 'bg-emerald-950/60' : 'hover:bg-zinc-800/50'}`}
                  aria-pressed={isSelected}
                  onClick={() => onToggle?.(e)}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs ${isSelected ? 'border-emerald-400 bg-emerald-500 text-zinc-950' : 'border-zinc-600'}`}
                    aria-hidden="true"
                  >
                    {isSelected ? '✓' : ''}
                  </span>
                  <ExerciseThumb exercise={e} size={44} />
                  <ExerciseText exercise={e} />
                </button>
              ) : (
                <>
                  <div className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2 py-1">
                    <ExerciseThumb exercise={e} size={44} onClick={() => setInfo(e)} />
                    <ExerciseText exercise={e} />
                  </div>
                  {e.isCustom && (
                    <button type="button" className="btn btn-ghost text-xs" onClick={() => setForm({ exercise: e })}>
                      Editar
                    </button>
                  )}
                </>
              )}
              {mode === 'pick' && (
                <button type="button" className="btn btn-ghost" aria-label={`Ver cómo se hace: ${e.name}`} onClick={() => setInfo(e)}>
                  ⓘ
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {list.length === 0 && <p className="text-sm text-zinc-400">Sin resultados.</p>}

      {info && <ExerciseInfoDialog exercise={info} onClose={() => setInfo(null)} />}

      {form && (
        <ExerciseForm
          exercise={form.exercise}
          existing={exercises ?? []}
          onSaved={(saved) => {
            if (mode === 'pick' && !form.exercise) onToggle?.(saved)
            setForm(null)
          }}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  )
}

function ExerciseText({ exercise }: { exercise: Exercise }) {
  return (
    <span className="min-w-0">
      <span className="block truncate font-medium">{exercise.name}</span>
      <span className="block text-xs text-zinc-400">
        {exercise.muscle} · {exercise.equipment}
        {exercise.isCustom && <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase">Propio</span>}
      </span>
    </span>
  )
}

interface FormProps {
  exercise?: Exercise
  existing: readonly Exercise[]
  onSaved: (exercise: Exercise) => void
  onClose: () => void
}

/** Crear/editar ejercicio personalizado: nombre, músculo y equipo (las reps y el peso se definen después). */
function ExerciseForm({ exercise, existing, onSaved, onClose }: FormProps) {
  const editing = exercise !== undefined
  const [name, setName] = useState(exercise?.name ?? '')
  const [muscle, setMuscle] = useState<Muscle>(exercise?.muscle ?? 'Pecho')
  const [equipment, setEquipment] = useState<Equipment>(exercise?.equipment ?? 'Máquina')
  const [message, setMessage] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const trimmed = name.trim()
  const duplicate = existing.some(
    (e) => e.id !== exercise?.id && !e.archived && e.name.toLowerCase() === trimmed.toLowerCase(),
  )
  const valid = trimmed !== '' && !duplicate

  const save = async () => {
    const saved: Exercise = {
      id: exercise?.id ?? newId(),
      name: trimmed,
      muscle,
      equipment,
      isCustom: true,
      archived: false,
    }
    await repos.exercises.save(saved)
    onSaved(saved)
  }

  const remove = async () => {
    if (!exercise) return
    const result = await repos.exercises.removeOrArchive(exercise.id)
    if (result === 'archived') {
      setMessage('Tiene historial: se archivó (ya no aparece en la biblioteca, pero conserva tus datos).')
      setTimeout(onClose, 1500)
    } else {
      onClose()
    }
  }

  return (
    <Modal title={editing ? 'Editar ejercicio' : 'Ejercicio personalizado'} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) void save()
        }}
      >
        <div>
          <label htmlFor="ex-name" className="label">
            Nombre
          </label>
          <input id="ex-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={duplicate} />
          {duplicate && <p className="mt-1 text-xs text-red-400">Ya existe un ejercicio con ese nombre.</p>}
        </div>
        <div>
          <label htmlFor="ex-muscle" className="label">
            Músculo que trabaja
          </label>
          <select id="ex-muscle" className="input" value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle)}>
            {MUSCLES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ex-equipment" className="label">
            Equipo
          </label>
          <select id="ex-equipment" className="input" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
            {EQUIPMENT.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        {message && (
          <p role="status" className="text-sm text-amber-300">
            {message}
          </p>
        )}
        <div className="flex gap-2 pt-2">
          {editing &&
            (confirmDelete ? (
              <button type="button" className="btn btn-danger" onClick={() => void remove()}>
                ¿Seguro? Eliminar
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => setConfirmDelete(true)}>
                Eliminar
              </button>
            ))}
          <button type="submit" className="btn btn-primary ml-auto" disabled={!valid}>
            {editing ? 'Guardar' : 'Crear'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
