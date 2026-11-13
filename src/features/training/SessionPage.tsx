import { useMemo, useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { AnimatedNumber } from '../../components/AnimatedNumber'
import { CellInput } from '../../components/CellInput'
import { ExerciseInfoDialog } from '../../components/ExerciseInfoDialog'
import { ExerciseThumb } from '../../components/ExerciseThumb'
import { Modal } from '../../components/Modal'
import { newId } from '../../data/defaults'
import type { Exercise, Session, SessionExercise, SessionSet, Template } from '../../data/types'
import { repos, useActiveSession, useExercises, useSessions, useSettings } from '../../hooks/data'
import { useNow } from '../../hooks/useNow'
import { useNotifyStatus } from '../../hooks/useNotifyStatus'
import { useWakeLock } from '../../hooks/useWakeLock'
import { haptic, unlockAudio } from '../../platform/audio'
import { exerciseRecords } from '../../lib/records'
import { formatClock, startTimer } from '../../lib/timer'
import {
  addExerciseToSession,
  addSessionSet,
  applyKgToPending,
  beatsWeightRecord,
  clearWarmups,
  formatKg,
  formatRepRange,
  formatRestLabel,
  previousByExercise,
  previousSetAt,
  removeSessionExercise,
  removeSessionSet,
  restOptions,
  sessionDoneCount,
  sessionVolume,
  setWarmups,
  suggestProgression,
  updateSessionExercise,
  updateSessionSet,
  updateWarmupSet,
  warmupRestSec,
  workingKg,
} from '../../lib/training'
import { formatWarmupStep, warmupSteps, type WarmupStep } from '../../lib/warmup'
import { ExercisePicker } from './ExercisePicker'
import { SaveWorkout } from './SaveWorkout'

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

const TIMER_PRESETS = [30, 60, 90, 120, 180, 300]
const NOTIFY_PROMPT_KEY = 'gymtrack:notify-prompt-dismissed'

function promptDismissed(): boolean {
  try {
    return localStorage.getItem(NOTIFY_PROMPT_KEY) === '1'
  } catch {
    return false
  }
}

/** Pide permiso de notificaciones en el momento en que sirve: al empezar a entrenar (con un toque del usuario). */
function NotifyPrompt() {
  const { status, request } = useNotifyStatus()
  const [dismissed, setDismissed] = useState(promptDismissed)
  if (status !== 'default' || dismissed) return null

  const dismiss = () => {
    try {
      localStorage.setItem(NOTIFY_PROMPT_KEY, '1')
    } catch {
      /* sin almacenamiento: se oculta solo esta vez */
    }
    setDismissed(true)
  }

  return (
    <aside className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3" aria-label="Avisos del descanso">
      <p className="text-sm text-zinc-200">
        <strong>¿Avisamos cuando termine el descanso?</strong> Así te llega una notificación (con sonido y vibración) aunque salgas de la app o bloquees el teléfono.
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn btn-primary" onClick={() => void request()}>
          Activar avisos
        </button>
        <button type="button" className="btn btn-ghost" onClick={dismiss}>
          Ahora no
        </button>
      </div>
    </aside>
  )
}

function ActiveSession({ initial, sessions, exercises }: Props) {
  const navigate = useNavigate()
  // Copia local para que escribir sea instantáneo; cada cambio también se guarda en IndexedDB.
  const [session, setSession] = useState<Session>(initial)
  const [picker, setPicker] = useState(false)
  const [timerDialog, setTimerDialog] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  /** Si tiene valor, se muestra la pantalla "Guardar entrenamiento" (fija la duración). */
  const [finishedAt, setFinishedAt] = useState<number | null>(null)
  const now = useNow(1000)
  useWakeLock(true)
  const settings = useSettings()
  const steps = warmupSteps(settings ?? {})

  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises])
  const previous = useMemo(() => previousByExercise(sessions), [sessions])
  /** Peso máximo histórico por ejercicio (solo sesiones terminadas). */
  const records = useMemo(() => {
    const m = new Map<string, number>()
    for (const ex of session.exercises) {
      const w = exerciseRecords(sessions, ex.exerciseId).weight?.value
      if (w !== undefined) m.set(ex.exerciseId, w)
    }
    return m
  }, [sessions, session.exercises])

  const commit = (next: Session) => {
    setSession(next)
    void repos.sessions.save(next)
  }

  const startRest = (seconds: number) =>
    repos.restTimer.set({ id: 'rest', ...startTimer(Date.now(), seconds), sessionId: session.id })

  /** Marca/desmarca una serie. Al marcarla se arranca el descanso del ejercicio (como en Hevy). */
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
    if (reps === null) return // ejercicio nuevo sin reps escritas
    const kg = set.kg ?? prev?.kg ?? ex.targets[setIdx]?.targetKg ?? 0
    unlockAudio() // gesto del usuario: habilita el sonido del temporizador (iOS)
    commit(updateSessionSet(session, exIdx, setIdx, { kg, reps, done: true, completedAt: Date.now() }))
    if (ex.restSec > 0) void startRest(ex.restSec)
    // Confirmación táctil corta (respeta el ajuste de vibración).
    void repos.settings.get().then((st) => {
      if (st?.timerVibration ?? true) haptic()
    })
  }

  /** Marca/desmarca una serie de calentamiento: arranca un descanso breve, pero no cuenta para volumen ni series. */
  const toggleWarmup = (exIdx: number, idx: number) => {
    const ex = session.exercises[exIdx]
    const w = ex?.warmups?.[idx]
    if (!ex || !w) return
    if (w.done) {
      commit(updateWarmupSet(session, exIdx, idx, { done: false, completedAt: undefined }))
      return
    }
    if (w.reps === null) return
    unlockAudio()
    commit(updateWarmupSet(session, exIdx, idx, { kg: w.kg ?? 0, done: true, completedAt: Date.now() }))
    const rest = warmupRestSec(ex.restSec)
    if (rest > 0) void startRest(rest)
    if (settings?.timerVibration ?? true) haptic()
  }

  /** Guarda la sesión ya revisada en la pantalla de confirmación. */
  const save = async (final: Session, routine?: Template) => {
    if (routine) await repos.templates.save(routine) // el usuario eligió actualizar la rutina con los valores de hoy
    await repos.sessions.save(final)
    await repos.restTimer.clear()
    navigate('/entrenamiento', { viewTransition: true })
  }

  const cancel = async () => {
    await repos.sessions.remove(session.id)
    await repos.restTimer.clear()
    navigate('/entrenamiento', { viewTransition: true })
  }

  const addExercises = (list: Exercise[]) => {
    let next = session
    for (const ex of list) next = addExerciseToSession(next, ex, newId(), 90, previous)
    commit(next)
  }

  const done = sessionDoneCount(session)
  const volume = Math.round(sessionVolume(session))

  if (finishedAt !== null) {
    return (
      <SaveWorkout
        session={session}
        endedAt={finishedAt}
        onBack={() => setFinishedAt(null)}
        onSave={(final, routine) => void save(final, routine)}
        onDiscard={() => void cancel()}
      />
    )
  }

  return (
    <div className="space-y-4">
      <header className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-4 py-2 backdrop-blur">
        <button type="button" className="btn btn-ghost min-w-0 gap-2 px-2 text-base" onClick={() => navigate('/entrenamiento', { viewTransition: true })} aria-label="Minimizar entrenamiento (sigue en curso)">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
          <span className="truncate">{session.title}</span>
        </button>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-ghost px-2" aria-label="Temporizador de descanso" onClick={() => setTimerDialog(true)}>
            <ClockIcon size={26} />
          </button>
          <button type="button" className="btn btn-primary px-5 text-base" onClick={() => {
              setFinishedAt(Date.now())
              void repos.restTimer.clear() // al terminar, el descanso en curso ya no aplica
            }}>
            Terminar
          </button>
        </div>
      </header>

      <section aria-label="Resumen" className="grid grid-cols-3 gap-2 px-1">
        <Stat label="Duración" value={formatClock((now - session.startedAt) / 1000)} accent />
        <Stat
          label="Volumen"
          value={<AnimatedNumber value={volume} format={(n) => `${Math.round(n).toLocaleString('es-419')} kg`} />}
        />
        <Stat label="Series" value={<AnimatedNumber value={done} />} />
      </section>

      <NotifyPrompt />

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
          prKg={records.get(ex.exerciseId)}
          onApplyKg={(kg) => commit(applyKgToPending(session, exIdx, kg))}
          onToggle={(setIdx) => toggleDone(exIdx, setIdx)}
          onPatch={(setIdx, patch) => commit(updateSessionSet(session, exIdx, setIdx, patch))}
          onPatchExercise={(patch) => commit(updateSessionExercise(session, exIdx, patch))}
          onAddSet={() => commit(addSessionSet(session, exIdx, previous))}
          onRemoveSet={(setIdx) => commit(removeSessionSet(session, exIdx, setIdx))}
          onRemove={() => commit(removeSessionExercise(session, exIdx))}
          warmupSteps={steps}
          onAddWarmups={() => commit(setWarmups(session, exIdx, steps))}
          onClearWarmups={() => commit(clearWarmups(session, exIdx))}
          onToggleWarmup={(idx) => toggleWarmup(exIdx, idx)}
          onPatchWarmup={(idx, patch) => commit(updateWarmupSet(session, exIdx, idx, patch))}
        />
      ))}

      <button type="button" className="btn w-full" onClick={() => setPicker(true)}>
        + Añadir ejercicio
      </button>

      <div className="pt-2 text-center">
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

      {picker && <ExercisePicker onAdd={addExercises} onClose={() => setPicker(false)} />}

      {timerDialog && (
        <Modal title="Temporizador de descanso" onClose={() => setTimerDialog(false)}>
          <p className="mb-3 text-sm text-zinc-400">Inicia un descanso manual. También arranca solo al marcar una serie.</p>
          <div className="grid grid-cols-3 gap-2">
            {TIMER_PRESETS.map((s) => (
              <button
                key={s}
                type="button"
                className="btn"
                onClick={() => {
                  unlockAudio()
                  void startRest(s)
                  setTimerDialog(false)
                }}
              >
                {formatClock(s)}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}

function Stat({ label, value, accent }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div>
      <div className="text-xs text-zinc-400">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${accent ? 'text-emerald-400' : ''}`}>{value}</div>
    </div>
  )
}

function ClockIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9 2h6" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* Tic tenue: indica dónde pulsar; se oculta cuando el tic definitivo se dibuja encima. */}
      <path className="check-ghost" d="M5 12.5l4.5 4.5L19 7.5" />
      <path className="check-path" pathLength="20" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

interface BlockProps {
  ex: SessionExercise
  name: string
  exercise?: Exercise
  prev: SessionSet[] | undefined
  /** Peso máximo histórico del ejercicio (para marcar con un trofeo la serie que lo superaría). */
  prKg: number | undefined
  onApplyKg: (kg: number) => void
  onToggle: (setIdx: number) => void
  onPatch: (setIdx: number, patch: Partial<SessionSet>) => void
  onPatchExercise: (patch: Partial<Pick<SessionExercise, 'restSec' | 'note'>>) => void
  onAddSet: () => void
  onRemoveSet: (setIdx: number) => void
  onRemove: () => void
  warmupSteps: readonly WarmupStep[]
  onAddWarmups: () => void
  onClearWarmups: () => void
  onToggleWarmup: (idx: number) => void
  onPatchWarmup: (idx: number, patch: Partial<SessionSet>) => void
}

function ExerciseBlock({
  ex,
  name,
  exercise,
  prev,
  prKg,
  onApplyKg,
  onToggle,
  onPatch,
  onPatchExercise,
  onAddSet,
  onRemoveSet,
  onRemove,
  warmupSteps: steps,
  onAddWarmups,
  onClearWarmups,
  onToggleWarmup,
  onPatchWarmup,
}: BlockProps) {
  const [menu, setMenu] = useState(false)
  const [info, setInfo] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [rirChosen, setRirChosen] = useState(false)
  /** Serie que acaba de marcarse: solo ella hace el "pop" (no las ya hechas al cargar la pantalla). */
  const [popIdx, setPopIdx] = useState<number | null>(null)
  const [popWarm, setPopWarm] = useState<number | null>(null)
  const warmups = ex.warmups ?? []
  const canWarm = steps.length > 0 && (workingKg(ex) ?? 0) > 0
  const showRir = rirChosen || ex.sets.some((s) => s.rir !== undefined)
  const suggestion = suggestProgression(prev, ex.targets)
  const pendingNeedsKg = suggestion !== null && ex.sets.some((s) => !s.done && (s.kg ?? 0) !== suggestion.nextKg)
  const target = ex.targets[0]
  const sameTarget = ex.targets.length > 0 && ex.targets.every((t) => t.repsMin === target?.repsMin && t.repsMax === target?.repsMax)

  // Columnas SERIE / ANTERIOR / KG / REPS (/ RIR) / check. Se adaptan al ancho de la tarjeta (container query):
  // en contenedores muy estrechos se oculta "Anterior" (los valores ya vienen prellenados con lo anterior)
  // en vez de aplastarlo, y así nada se sale de la tarjeta (≈320 px, o con RIR en móviles).
  const cols = showRir
    ? 'grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_3.25rem_2.5rem] gap-1.5 @min-[26rem]:grid-cols-[2.5rem_minmax(0,1fr)_4rem_4rem_3.5rem_2.75rem] @min-[26rem]:gap-2'
    : 'grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-1.5 @min-[18rem]:grid-cols-[2.5rem_minmax(0,1fr)_4rem_4rem_2.75rem] @min-[18rem]:gap-2'
  const prevCell = showRir ? 'hidden @min-[26rem]:block' : 'hidden @min-[18rem]:block'

  return (
    <section className="card @container" aria-label={name}>
      <div className="flex items-center gap-3">
        <ExerciseThumb exercise={exercise} size={56} onClick={exercise ? () => setInfo(true) : undefined} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold leading-tight text-emerald-400">{name}</h2>
          {ex.targets.length > 0 && target && (
            <p className="text-xs text-zinc-400">
              Objetivo: {sameTarget ? `${ex.targets.length} × ${formatRepRange(target)}` : ex.targets.map(formatRepRange).join(' / ')} reps
            </p>
          )}
        </div>
        <button type="button" className="btn btn-ghost" aria-label={`Más opciones de ${name}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="12" cy="19" r="2" />
          </svg>
        </button>
      </div>

      {menu && (
        <div className="mt-2 flex flex-wrap gap-2 rounded-lg bg-zinc-950 p-2">
          <button type="button" className="btn" onClick={() => setRirChosen((v) => !v)} disabled={ex.sets.some((s) => s.rir !== undefined)}>
            {showRir ? 'Ocultar RIR' : 'Mostrar RIR'}
          </button>
          {warmups.length > 0 && (
            <>
              <button type="button" className="btn" disabled={!canWarm} onClick={onAddWarmups}>
                Recalcular calentamiento
              </button>
              <button type="button" className="btn" onClick={onClearWarmups}>
                Quitar calentamiento
              </button>
            </>
          )}
          <button type="button" className="btn" disabled={ex.sets.length <= 1} onClick={() => onRemoveSet(ex.sets.length - 1)}>
            Quitar última serie
          </button>
          <button type="button" className="btn btn-danger ml-auto" onClick={onRemove}>
            Quitar ejercicio
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <label className="btn relative cursor-pointer gap-2 font-medium">
          <ClockIcon />
          Descanso: {formatRestLabel(ex.restSec)}
          <select
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={`Descanso de ${name}`}
            value={ex.restSec}
            onChange={(e) => onPatchExercise({ restSec: Number(e.target.value) })}
          >
            {restOptions(ex.restSec).map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Sin descanso' : formatRestLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn gap-2 font-medium" aria-expanded={noteOpen || ex.note !== ''} onClick={() => setNoteOpen((o) => !o)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5M12 11v6M9 14h6" />
          </svg>
          Nota
        </button>
        {warmups.length === 0 && steps.length > 0 && (
          <button
            type="button"
            className="btn gap-2 font-medium"
            disabled={!canWarm}
            title={canWarm ? steps.map(formatWarmupStep).join(' · ') : 'Escribe primero el peso de la serie de trabajo'}
            onClick={onAddWarmups}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3c1 3.5 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.8 2.2C10.6 8 11 5.5 12 3z" />
            </svg>
            Calentamiento
          </button>
        )}
      </div>

      {(noteOpen || ex.note !== '') && (
        <textarea
          className="input mt-2 min-h-16 py-2 text-sm"
          aria-label={`Nota de ${name}`}
          placeholder="Escribe una nota para este ejercicio…"
          value={ex.note}
          onChange={(e) => onPatchExercise({ note: e.target.value })}
        />
      )}

      {suggestion && (
        <div role="note" className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
          <p className="min-w-0 tabular-nums">
            La semana pasada:{' '}
            <strong className="font-semibold text-emerald-400">
              {formatKg(suggestion.lastKg)} kg × {suggestion.lastReps}
            </strong>
            {suggestion.kind !== 'hold' && (
              <>
                {' · '}hoy toca <strong className="font-semibold text-emerald-400">{formatKg(suggestion.nextKg)}</strong>
                <span className="text-zinc-400"> (+{formatKg(suggestion.nextKg - suggestion.lastKg)})</span>
              </>
            )}
          </p>
          {suggestion.kind !== 'hold' && pendingNeedsKg && (
            <button type="button" className="btn btn-ghost min-h-9 shrink-0 px-3 text-emerald-400" onClick={() => onApplyKg(suggestion.nextKg)}>
              Usar {formatKg(suggestion.nextKg)}
            </button>
          )}
        </div>
      )}

      <div className="mt-4" role="table" aria-label={`Series de ${name}`}>
        <div role="row" className={`grid ${cols} items-center px-1 pb-1 text-xs font-medium uppercase text-zinc-400`}>
          <span role="columnheader">Serie</span>
          <span role="columnheader" className={prevCell}>
            Anterior
          </span>
          <span role="columnheader" className="text-center">
            Kg
          </span>
          <span role="columnheader" className="text-center">
            Reps
          </span>
          {showRir && (
            <span role="columnheader" className="text-center">
              RIR
            </span>
          )}
          <span role="columnheader" className="sr-only">
            Hecha
          </span>
        </div>

        <div className="space-y-1.5">
          {warmups.map((w, i) => (
            <div key={`w${i}`} role="row" data-done={w.done} className={`set-row grid ${cols} items-center rounded-lg px-1 py-1`}>
              <span role="cell" className="flex h-11 items-center justify-center rounded-lg bg-zinc-800 font-semibold text-amber-300" title="Serie de calentamiento" aria-label={`Calentamiento ${i + 1}`}>
                C
              </span>
              <span role="cell" className={`${prevCell} truncate text-xs tabular-nums text-zinc-400`}>
                {w.pct !== undefined ? `${w.pct} %` : '—'}
              </span>
              <span role="cell">
                <CellInput label={`Kg, calentamiento ${i + 1}`} value={w.kg} placeholder="0" className="h-11 text-lg" onChange={(kg) => onPatchWarmup(i, { kg })} />
              </span>
              <span role="cell">
                <CellInput label={`Reps, calentamiento ${i + 1}`} value={w.reps} className="h-11 text-lg" onChange={(reps) => onPatchWarmup(i, { reps })} />
              </span>
              {showRir && <span role="cell" aria-hidden="true" />}
              <span role="cell">
                <button
                  type="button"
                  className={`check-btn ${popWarm === i ? 'is-popping' : ''} flex h-11 w-full cursor-pointer items-center justify-center rounded-lg ${w.done ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'} disabled:cursor-not-allowed disabled:opacity-40`}
                  aria-label={w.done ? `Desmarcar calentamiento ${i + 1}` : `Marcar calentamiento ${i + 1} como hecho`}
                  aria-pressed={w.done}
                  disabled={!w.done && w.reps === null}
                  onAnimationEnd={() => setPopWarm(null)}
                  onClick={() => {
                    if (!w.done) setPopWarm(i)
                    onToggleWarmup(i)
                  }}
                >
                  <CheckIcon />
                </button>
              </span>
            </div>
          ))}
          {ex.sets.map((set, i) => {
            const p = previousSetAt(prev, i)
            const canComplete = set.done || set.reps !== null || p?.reps != null
            return (
              <div
                key={i}
                role="row"
                data-done={set.done}
                className={`set-row grid ${cols} items-center rounded-lg px-1 py-1`}
              >
                <span role="cell" className="relative flex h-11 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 font-semibold tabular-nums">
                  {i + 1}
                  {beatsWeightRecord(set.kg, prKg) && (
                    <svg className="absolute -left-1.5 -top-1.5 text-emerald-400" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Superaría tu peso máximo">
                      <path d="M7 3h10v2h3v3a4 4 0 01-4 4h-.3A5 5 0 0113 15v2h3v2H8v-2h3v-2a5 5 0 01-2.7-3H8a4 4 0 01-4-4V5h3V3zm-1 4v1a2 2 0 001.3 1.9A6 6 0 017 7H6zm12 0h-1a6 6 0 01-.3 1.9A2 2 0 0018 8V7z" />
                    </svg>
                  )}
                </span>
                <span role="cell" className={`${prevCell} truncate text-xs tabular-nums text-zinc-400`}>
                  {p ? `${formatKg(p.kg ?? 0)} × ${p.reps}` : '—'}
                </span>
                <span role="cell">
                  <CellInput label={`Kg, serie ${i + 1}`} value={set.kg} placeholder="0" className="h-11 text-lg" onChange={(kg) => onPatch(i, { kg })} />
                </span>
                <span role="cell">
                  <CellInput label={`Reps, serie ${i + 1}`} value={set.reps} placeholder={ex.targets[i] ? formatRepRange(ex.targets[i]!) : ''} className="h-11 text-lg" onChange={(reps) => onPatch(i, { reps })} />
                </span>
                {showRir && (
                  <span role="cell">
                    <select
                      className="input h-11 px-1 text-center"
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
                  </span>
                )}
                <span role="cell">
                  <button
                    type="button"
                    className={`check-btn ${popIdx === i ? 'is-popping' : ''} flex h-11 w-full cursor-pointer items-center justify-center rounded-lg ${set.done ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'} disabled:cursor-not-allowed disabled:opacity-40`}
                    aria-label={set.done ? `Desmarcar serie ${i + 1}` : `Marcar serie ${i + 1} como hecha`}
                    aria-pressed={set.done}
                    disabled={!canComplete}
                    title={canComplete ? undefined : 'Escribe las repeticiones para completar la serie'}
                    onAnimationEnd={() => setPopIdx(null)}
                    onClick={() => {
                      if (!set.done) setPopIdx(i)
                      onToggle(i)
                    }}
                  >
                    <CheckIcon />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <button type="button" className="btn mt-3 w-full gap-2 text-base" onClick={onAddSet}>
        + Añadir serie
      </button>

      {info && exercise && <ExerciseInfoDialog exercise={exercise} onClose={() => setInfo(false)} />}
    </section>
  )
}
