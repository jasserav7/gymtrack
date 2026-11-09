import { useState } from 'react'
import { Modal } from '../../components/Modal'
import type { Exercise } from '../../data/types'
import { ExerciseLibrary } from './ExerciseLibrary'

interface Props {
  onAdd: (exercises: Exercise[]) => void
  onClose: () => void
}

/** Selector multi-ejercicio: marca varios y confirma con "Añadir". */
export function ExercisePicker({ onAdd, onClose }: Props) {
  const [picked, setPicked] = useState<Exercise[]>([])
  const ids = new Set(picked.map((e) => e.id))

  const toggle = (e: Exercise) =>
    setPicked((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : [...p, e]))

  return (
    <Modal title="Añadir ejercicios" onClose={onClose}>
      <ExerciseLibrary mode="pick" selected={ids} onToggle={toggle} />
      <div className="sticky bottom-0 -mx-4 -mb-4 mt-3 border-t border-zinc-800 bg-zinc-900 p-3">
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={picked.length === 0}
          onClick={() => {
            onAdd(picked)
            onClose()
          }}
        >
          {picked.length === 0 ? 'Elige ejercicios' : `Añadir (${picked.length})`}
        </button>
      </div>
    </Modal>
  )
}
