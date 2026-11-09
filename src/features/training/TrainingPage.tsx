import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { newId } from '../../data/defaults'
import type { Template } from '../../data/types'
import { repos, useActiveSession, useExercises, useTemplates } from '../../hooks/data'
import { unlockAudio } from '../../platform/audio'
import { duplicateTemplate, emptySession, previousByExercise, sessionFromTemplate, templateStats } from '../../lib/training'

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
    // Los kg y reps de la sesión anterior se rellenan de entrada (como Hevy): solo hay que marcar el check.
    const previous = previousByExercise(await repos.sessions.list())
    await repos.sessions.save(t ? sessionFromTemplate(t, newId(), now, previous) : emptySession(newId(), now))
    navigate('/entrenamiento/sesion', { viewTransition: true })
  }

  const duplicate = async (t: Template) => {
    await repos.templates.save(duplicateTemplate(t, newId, Date.now(), templates.length))
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Entrenamiento</h1>

      {active && (
        <Link viewTransition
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

      <button type="button" className="btn min-h-14 w-full justify-start gap-3 px-5 text-base" disabled={!!active} onClick={() => void start()}>
        <span aria-hidden="true" className="text-2xl leading-none">
          +
        </span>
        Empezar entrenamiento vacío
      </button>

      <section aria-labelledby="routines-h" className="space-y-3">
        <h2 id="routines-h" className="text-xl font-semibold">
          Rutinas
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <Link viewTransition to="/entrenamiento/rutina/nueva" className="btn min-h-14 justify-start gap-2 px-4">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 4h6a1 1 0 011 1v1H8V5a1 1 0 011-1zM8 6H6a1 1 0 00-1 1v13a1 1 0 001 1h12a1 1 0 001-1V7a1 1 0 00-1-1h-2M12 11v6M9 14h6" />
            </svg>
            Nueva rutina
          </Link>
          <Link viewTransition to="/entrenamiento/ejercicios" className="btn min-h-14 justify-start gap-2 px-4">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            Ejercicios
          </Link>
        </div>

        <h3 className="pt-1 text-sm font-medium text-zinc-400">Mis rutinas ({templates.length})</h3>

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

      <Link viewTransition to="/entrenamiento/historial" className="btn min-h-14 w-full justify-start gap-3 px-5">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5M12 7v5l3 2" />
        </svg>
        Historial y progreso
      </Link>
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
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const stats = templateStats(template)
  const preview = template.exercises.map((e) => names.get(e.exerciseId) ?? '—').join(', ')

  return (
    <article className="card space-y-3" aria-label={template.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-bold uppercase tracking-wide">{template.title}</h3>
          <p className="text-xs text-zinc-400">
            {stats.exercises} ejercicios · {stats.sets} series
          </p>
        </div>
        <button type="button" className="btn btn-ghost -mr-2 -mt-1" aria-label={`Más opciones de ${template.title}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
      </div>

      {preview && <p className="line-clamp-2 text-base text-zinc-400">{preview}</p>}

      {menu && (
        <div className="flex flex-wrap gap-2 rounded-lg bg-zinc-950 p-2">
          <Link viewTransition to={`/entrenamiento/rutina/${template.id}`} className="btn">
            Editar
          </Link>
          <button type="button" className="btn" onClick={onDuplicate}>
            Duplicar
          </button>
          {confirm ? (
            <button type="button" className="btn btn-danger ml-auto" onClick={onDelete}>
              ¿Seguro? Eliminar
            </button>
          ) : (
            <button type="button" className="btn ml-auto" onClick={() => setConfirm(true)}>
              Eliminar
            </button>
          )}
        </div>
      )}

      <button type="button" className="btn btn-primary min-h-14 w-full text-base" disabled={!canStart} onClick={onStart}>
        Empezar rutina
      </button>
      {!canStart && <p className="text-xs text-zinc-400">Termina tu entrenamiento en curso para empezar otro.</p>}
    </article>
  )
}
