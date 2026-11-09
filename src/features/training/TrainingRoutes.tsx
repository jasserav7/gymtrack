import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { newId } from '../../data/defaults'
import type { Template } from '../../data/types'
import { useTemplate } from '../../hooks/data'
import { ExerciseLibrary } from './ExerciseLibrary'
import { RoutineEditor } from './RoutineEditor'

export function RoutineEditorPage() {
  const { id } = useParams()
  const isNew = id === 'nueva'
  const template = useTemplate(isNew ? undefined : id)
  // Borrador en blanco creado una sola vez (id y fechas estables entre renders).
  const [blank] = useState<Template>(() => ({
    id: newId(),
    title: '',
    order: 0,
    exercises: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }))

  if (!isNew && template === undefined) return null
  if (!isNew && template === null) {
    return (
      <div className="space-y-3">
        <p className="card text-zinc-300">Esa rutina no existe.</p>
        <Link viewTransition to="/entrenamiento" className="btn">
          Volver
        </Link>
      </div>
    )
  }

  return <RoutineEditor key={isNew ? 'new' : id} initial={isNew ? blank : (template as Template)} isNew={isNew} />
}

export function ExercisesPage() {
  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <Link viewTransition to="/entrenamiento" className="btn btn-ghost" aria-label="Volver">
          ←
        </Link>
        <h1 className="text-xl font-bold">Biblioteca de ejercicios</h1>
      </header>
      <ExerciseLibrary mode="manage" />
    </div>
  )
}
