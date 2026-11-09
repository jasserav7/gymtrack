import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { newId } from '../../data/defaults'
import type { Template } from '../../data/types'
import { repos, useActiveSession, useExercises, useTemplates } from '../../hooks/data'
import { unlockAudio } from '../../platform/audio'
import { duplicateTemplate, emptySession, sessionFromTemplate, templateStats } from '../../lib/training'

export function TrainingPage() {
  const templates = useTemplates()
  const exercises = useExercises()
  const active = useActiveSession()
  const navigate = useNavigate()

  if (templates === undefined || active === undefined) return null
  const names = new Map((exercises ?? []).map((e) => [e.id, e.name]))

  const start = async (t?: Template) => {
    unlockAudio() // gesto del usuario: habilita el audio del temporizador (iOS)
    const now = Date.now()
    await repos.sessions.save(t ? sessionFromTemplate(t, newId(), now) : emptySession(newId(), now))
    navigate('/entrenamiento/sesion')
  }

  const duplicate = async (t: Template) => {
    await repos.templates.save(duplicateTemplate(t, newId, Date.now(), templates.length))
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Entrenamiento</h1>

      {active && (
        <Link
          to="/entrenamiento/sesion"
          className="card flex items-center justify-between border border-emerald-500/50 bg-emerald-950/40"
        >
          <span>
            <span className="block font-semibold text-emerald-300">Entrenamiento en curso</span>
            <span className="text-sm text-zinc-400">{active.title}</span>
          </span>
          <span className="btn btn-primary">Continuar</span>
        </Link>
      )}

      <section aria-labelledby="routines-h" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="routines-h" className="text-lg font-semibold">
            Rutinas
          </h2>
          <Link to="/entrenamiento/rutina/nueva" className="btn">
            + Nueva rutina
          </Link>
        </div>

        {templates.length === 0 && (
          <p className="card text-sm text-zinc-400">Aún no tienes rutinas. Crea la primera.</p>
        )}

        {templates.map((t) => (
          <RoutineCard
            key={t.id}
            template={t}
            names={names}
            canStart={!active}
            onStart={() => void start(t)}
            onDuplicate={() => void duplicate(t)}
            onDelete={() => void repos.templates.remove(t.id)}
          />
        ))}
      </section>

      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" className="btn" disabled={!!active} onClick={() => void start()}>
          Entrenamiento vacío
        </button>
        <Link to="/entrenamiento/historial" className="btn">
          Historial y progreso
        </Link>
        <Link to="/entrenamiento/ejercicios" className="btn">
          Biblioteca de ejercicios
        </Link>
      </div>
    </div>
  )
}

interface CardProps {
  template: Template
  names: Map<string, string>
  canStart: boolean
  onStart: () => void
  onDuplicate: () => void
  onDelete: () => void
}

function RoutineCard({ template, names, canStart, onStart, onDuplicate, onDelete }: CardProps) {
  const [confirm, setConfirm] = useState(false)
  const stats = templateStats(template)
  const preview = template.exercises
    .slice(0, 3)
    .map((e) => names.get(e.exerciseId) ?? '—')
    .join(', ')

  return (
    <article className="card space-y-3" aria-label={template.title}>
      <div>
        <h3 className="text-lg font-semibold">{template.title}</h3>
        <p className="text-sm text-zinc-400">
          {stats.exercises} ejercicios · {stats.sets} series
        </p>
        {preview && (
          <p className="mt-1 truncate text-xs text-zinc-500">
            {preview}
            {template.exercises.length > 3 ? '…' : ''}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary flex-1" disabled={!canStart} onClick={onStart}>
          Empezar
        </button>
        <Link to={`/entrenamiento/rutina/${template.id}`} className="btn">
          Editar
        </Link>
        <button type="button" className="btn" onClick={onDuplicate}>
          Duplicar
        </button>
        {confirm ? (
          <button type="button" className="btn btn-danger" onClick={onDelete}>
            ¿Seguro? Eliminar
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirm(true)}>
            Eliminar
          </button>
        )}
      </div>
      {!canStart && <p className="text-xs text-zinc-500">Termina tu entrenamiento en curso para empezar otro.</p>}
    </article>
  )
}
