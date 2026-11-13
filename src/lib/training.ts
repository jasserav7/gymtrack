import type {
  Exercise,
  ID,
  Session,
  SessionExercise,
  SessionSet,
  Template,
  TemplateExercise,
  TemplateSet,
} from '../data/types'
import { warmupPlan, type WarmupStep } from './warmup'

/** Incremento sugerido cuando se alcanza el tope del rango de reps. */
export const WEIGHT_STEP_KG = 2.5

export function arrayMove<T>(arr: readonly T[], from: number, to: number): T[] {
  const next = [...arr]
  if (from < 0 || from >= next.length || to < 0 || to >= next.length) return next
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item as T)
  return next
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Opciones del selector de descanso (en segundos), siempre incluye `current`. */
export function restOptions(current: number): number[] {
  const base = [0, ...Array.from({ length: 24 }, (_, i) => (i + 1) * 15)] // 0:00 … 6:00
  return base.includes(current) ? base : [...base, current].sort((a, b) => a - b)
}

// ---------- Plantillas ----------

export function newTemplateSet(): TemplateSet {
  return { repsMin: 8, repsMax: 12 }
}

/** Reps de la serie en la rutina: las indicadas o, si no hay, el tope del rango. */
export function setReps(s: Pick<TemplateSet, 'reps' | 'repsMax'>): number {
  return s.reps ?? s.repsMax
}

/** Rangos de repeticiones que se ofrecen al editar una rutina. */
export const REP_RANGES: ReadonlyArray<readonly [number, number]> = [
  [3, 5],
  [4, 6],
  [4, 8],
  [5, 8],
  [6, 8],
  [6, 10],
  [8, 10],
  [8, 12],
  [10, 12],
  [12, 15],
  [15, 20],
  [20, 25],
]

export const NO_RANGE = 'none'

/** Valor del selector de rango: "none" (sin rango) o "min-max". */
export function rangeValue(s: Pick<TemplateSet, 'repsMin' | 'repsMax'>): string {
  return s.repsMin === s.repsMax ? NO_RANGE : `${s.repsMin}-${s.repsMax}`
}

/** Opciones del selector de rango; siempre incluye el rango actual aunque no esté en la lista (p. ej. 4-5 de una rutina antigua). */
export function rangeOptions(current: string): Array<{ value: string; label: string }> {
  const presets = REP_RANGES.map(([min, max]) => `${min}-${max}`)
  const values = presets.includes(current) || current === NO_RANGE ? presets : [...presets, current]
  return [{ value: NO_RANGE, label: 'Sin rango' }, ...values.map((v) => ({ value: v, label: v }))]
}

/** Aplica un rango elegido en el selector. «Sin rango» deja el mismo número como mínimo y máximo (las reps de la serie). */
export function withRange(s: TemplateSet, value: string): TemplateSet {
  if (value === NO_RANGE) {
    const reps = setReps(s)
    return { ...s, reps, repsMin: reps, repsMax: reps }
  }
  const [min, max] = value.split('-').map(Number)
  if (!Number.isFinite(min) || !Number.isFinite(max) || min! <= 0 || max! < min!) return s
  return { ...s, repsMin: min!, repsMax: max! }
}

/** Cambia las reps de la serie. Si no tiene rango, el rango sigue a las reps (mínimo = máximo = reps). */
export function withReps(s: TemplateSet, reps: number): TemplateSet {
  return s.repsMin === s.repsMax ? { ...s, reps, repsMin: reps, repsMax: reps } : { ...s, reps }
}

export function templateStats(t: Pick<Template, 'exercises'>): { exercises: number; sets: number } {
  return { exercises: t.exercises.length, sets: t.exercises.reduce((n, e) => n + e.sets.length, 0) }
}

/** Segundos que se calcula que dura cada serie en sí (el descanso se suma aparte). */
const SET_WORK_SEC = 40

/** Duración estimada de la rutina: por cada serie, ~40 s de trabajo + el descanso del ejercicio. */
export function estimatedDurationSec(t: Pick<Template, 'exercises'>): number {
  return t.exercises.reduce((total, e) => total + e.sets.length * (SET_WORK_SEC + e.restSec), 0)
}

/** 2580 → "43 min"; 3900 → "1 h 5 min". */
export function formatDuration(sec: number): string {
  const minutes = Math.round(sec / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Series por músculo principal, de más a menos (para el resumen de la rutina). */
export function setsByMuscle(
  t: Pick<Template, 'exercises'>,
  byId: ReadonlyMap<string, Pick<Exercise, 'muscle'>>,
): Array<{ muscle: string; sets: number }> {
  const totals = new Map<string, number>()
  for (const e of t.exercises) {
    const muscle = byId.get(e.exerciseId)?.muscle ?? 'Otro'
    totals.set(muscle, (totals.get(muscle) ?? 0) + e.sets.length)
  }
  return [...totals].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle, 'es'))
}

/** Reps objetivo de todas las series de un ejercicio: "8", "7-8" o, si varían, el rango completo ("4-8"). */
export function repsSummary(sets: readonly TemplateSet[]): string {
  if (sets.length === 0) return '—'
  const min = Math.min(...sets.map((s) => s.repsMin))
  const max = Math.max(...sets.map((s) => s.repsMax))
  return min === max ? String(min) : `${min}-${max}`
}

/** Un cambio que el entrenamiento de hoy propone para la rutina. */
export interface RoutineChange {
  exerciseId: ID
  /** Número de serie (desde 1). */
  set: number
  /** Serie que no existía en la rutina (hiciste más series que las planeadas). */
  added?: boolean
  kg?: { from: number | null; to: number }
  reps?: { from: number; to: number }
}

/**
 * Compara el entrenamiento con su rutina y propone actualizarla con los kg y reps que hiciste hoy.
 * Solo toca series marcadas como hechas (por su posición); no borra series que dejaste sin hacer. El rango no cambia:
 * si la serie no tenía rango, sigue a las reps. Devuelve la rutina actualizada y la lista de cambios (vacía si no hay diferencias).
 */
export function routineUpdate(template: Template, session: Pick<Session, 'exercises'>): { template: Template; changes: RoutineChange[] } {
  const changes: RoutineChange[] = []
  const used = new Set<number>()

  const exercises = template.exercises.map((te) => {
    const idx = session.exercises.findIndex((se, i) => se.exerciseId === te.exerciseId && !used.has(i))
    const se = session.exercises[idx]
    if (!se) return te
    used.add(idx)

    const sets = [...te.sets]
    se.sets.forEach((done, i) => {
      if (!done.done || done.reps === null) return
      const isNew = i >= te.sets.length
      const base = sets[i] ?? (sets.length > 0 ? { ...sets[sets.length - 1]! } : newTemplateSet())
      const kgChanged = done.kg !== null && done.kg !== base.targetKg
      const repsChanged = done.reps !== setReps(base)
      if (!isNew && !kgChanged && !repsChanged) return

      const withKg = kgChanged ? { ...base, targetKg: done.kg as number } : base
      sets[i] = withReps(withKg, done.reps)
      changes.push({
        exerciseId: te.exerciseId,
        set: i + 1,
        ...(isNew ? { added: true } : {}),
        ...(kgChanged || isNew ? { kg: { from: base.targetKg ?? null, to: done.kg ?? 0 } } : {}),
        ...(repsChanged || isNew ? { reps: { from: setReps(base), to: done.reps } } : {}),
      })
    })
    return { ...te, sets }
  })

  return { template: { ...template, exercises }, changes }
}

export function formatRepRange(s: TemplateSet): string {
  return s.repsMin === s.repsMax ? String(s.repsMin) : `${s.repsMin}-${s.repsMax}`
}

/** 90 → "1min 30s"; 45 → "45s"; 180 → "3min 0s" (como Hevy). */
export function formatRestLabel(sec: number): string {
  if (sec < 60) return `${sec}s`
  return `${Math.floor(sec / 60)}min ${sec % 60}s`
}

export function duplicateTemplate(
  t: Template,
  newId: () => ID,
  now: number,
  order: number,
): Template {
  return {
    ...t,
    id: newId(),
    title: `${t.title} (copia)`,
    order,
    createdAt: now,
    updatedAt: now,
    exercises: t.exercises.map((e) => ({
      ...e,
      id: newId(),
      sets: e.sets.map((s) => ({ ...s })),
    })),
  }
}

// ---------- Sesión ----------

export function emptySession(id: ID, now: number, title = 'Entrenamiento'): Session {
  return { id, title, startedAt: now, exercises: [] }
}

/**
 * Serie inicial con valores ya puestos (como Hevy): lo de la sesión anterior; si no hay, el objetivo de la rutina
 * (kg objetivo y las reps de la serie; si no hay, el tope del rango). Se pueden editar; solo cuentan al marcar la serie como hecha.
 */
export function prefillSet(prev: SessionSet | undefined, target: TemplateSet | undefined): SessionSet {
  return { kg: prev?.kg ?? target?.targetKg ?? null, reps: prev?.reps ?? (target ? setReps(target) : null), done: false }
}

function sessionExerciseFromTemplate(e: TemplateExercise, previous?: ReadonlyMap<ID, SessionSet[]>): SessionExercise {
  const prev = previous?.get(e.exerciseId)
  return {
    id: e.id,
    exerciseId: e.exerciseId,
    note: e.note,
    restSec: e.restSec,
    targets: e.sets.map((s) => ({ ...s })),
    sets: e.sets.map((target, i) => prefillSet(previousSetAt(prev, i), target)),
  }
}

export function sessionFromTemplate(
  t: Template,
  id: ID,
  now: number,
  previous?: ReadonlyMap<ID, SessionSet[]>,
): Session {
  return {
    id,
    templateId: t.id,
    title: t.title,
    startedAt: now,
    exercises: t.exercises.map((e) => sessionExerciseFromTemplate(e, previous)),
  }
}

export function addExerciseToSession(
  s: Session,
  ex: Exercise,
  rowId: ID,
  restSec = 90,
  previous?: ReadonlyMap<ID, SessionSet[]>,
): Session {
  const row: SessionExercise = {
    id: rowId,
    exerciseId: ex.id,
    note: '',
    restSec,
    targets: [],
    sets: [prefillSet(previousSetAt(previous?.get(ex.id), 0), undefined)],
  }
  return { ...s, exercises: [...s.exercises, row] }
}

function mapExercise(s: Session, exIdx: number, fn: (e: SessionExercise) => SessionExercise): Session {
  return { ...s, exercises: s.exercises.map((e, i) => (i === exIdx ? fn(e) : e)) }
}

export function updateSessionSet(
  s: Session,
  exIdx: number,
  setIdx: number,
  patch: Partial<SessionSet>,
): Session {
  return mapExercise(s, exIdx, (e) => ({
    ...e,
    sets: e.sets.map((set, i) => (i === setIdx ? { ...set, ...patch } : set)),
  }))
}

/** Añade una serie copiando kg y reps de la última (o de la sesión anterior si aún no hay ninguna). */
export function addSessionSet(s: Session, exIdx: number, previous?: ReadonlyMap<ID, SessionSet[]>): Session {
  return mapExercise(s, exIdx, (e) => {
    const last = e.sets.at(-1)
    const prevSet = previousSetAt(previous?.get(e.exerciseId), e.sets.length)
    return {
      ...e,
      sets: [...e.sets, { kg: last?.kg ?? prevSet?.kg ?? null, reps: last?.reps ?? prevSet?.reps ?? null, done: false }],
    }
  })
}

/** Cambia datos del ejercicio dentro de la sesión (descanso, nota) sin tocar la rutina. */
export function updateSessionExercise(s: Session, exIdx: number, patch: Partial<Pick<SessionExercise, 'restSec' | 'note'>>): Session {
  return mapExercise(s, exIdx, (e) => ({ ...e, ...patch }))
}

export function removeSessionSet(s: Session, exIdx: number, setIdx: number): Session {
  return mapExercise(s, exIdx, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== setIdx) }))
}

/** Peso de trabajo del ejercicio: el de la primera serie con peso (de ahí salen los % del calentamiento). */
export function workingKg(e: Pick<SessionExercise, 'sets'>): number | null {
  return e.sets.find((x) => (x.kg ?? 0) > 0)?.kg ?? null
}

/** Pone (o recalcula) el calentamiento del ejercicio a partir del peso de trabajo y los pasos del usuario. */
export function setWarmups(s: Session, exIdx: number, steps: readonly WarmupStep[]): Session {
  return mapExercise(s, exIdx, (e) => {
    const plan = warmupPlan(workingKg(e), steps)
    return {
      ...e,
      warmups: plan.length === 0 ? undefined : plan.map((w) => ({ kg: w.kg, reps: w.reps, pct: w.pct, done: false })),
    }
  })
}

export function updateWarmupSet(s: Session, exIdx: number, idx: number, patch: Partial<SessionSet>): Session {
  return mapExercise(s, exIdx, (e) => ({
    ...e,
    warmups: e.warmups?.map((w, i) => (i === idx ? { ...w, ...patch } : w)),
  }))
}

export function clearWarmups(s: Session, exIdx: number): Session {
  return mapExercise(s, exIdx, (e) => ({ ...e, warmups: undefined }))
}

/** Descanso tras una serie de calentamiento: breve (máx. 60 s) y nunca más que el del ejercicio; 0 = sin descanso. */
export function warmupRestSec(restSec: number): number {
  return Math.min(restSec, 60)
}

export function removeSessionExercise(s: Session, exIdx: number): Session {
  return { ...s, exercises: s.exercises.filter((_, i) => i !== exIdx) }
}

export function doneSets(e: Pick<SessionExercise, 'sets'>): SessionSet[] {
  return e.sets.filter((x) => x.done && x.reps !== null)
}

/** Series con valores pero sin marcar como hechas (no se guardan al terminar). */
export function unfinishedSetCount(s: Session): number {
  return s.exercises.reduce((n, e) => n + e.sets.filter((x) => !x.done).length, 0)
}

export interface FinalizeOptions {
  title: string
  notes: string
  /** Nuevo inicio elegido por el usuario; la duración se conserva. */
  startedAt?: number
  /** Momento en que se pulsó "Terminar". */
  now: number
}

/**
 * Cierra la sesión para guardarla: conserva solo las series hechas (y los ejercicios que tengan alguna),
 * aplica título/notas y, si se cambió la fecha, desplaza inicio y fin manteniendo la duración.
 */
export function finalizeSession(s: Session, o: FinalizeOptions): Session {
  const duration = Math.max(0, o.now - s.startedAt)
  const startedAt = o.startedAt ?? s.startedAt
  const exercises = s.exercises
    .map((e) => {
      const warmups = (e.warmups ?? []).filter((x) => x.done && x.reps !== null)
      return { ...e, sets: e.sets.filter((x) => x.done && x.reps !== null), warmups: warmups.length > 0 ? warmups : undefined }
    })
    .filter((e) => e.sets.length > 0)
  const notes = o.notes.trim()
  return {
    ...s,
    title: o.title.trim() || s.title,
    notes: notes === '' ? undefined : notes,
    startedAt,
    endedAt: startedAt + duration,
    exercises,
  }
}

export function sessionDoneCount(s: Session): number {
  return s.exercises.reduce((n, e) => n + doneSets(e).length, 0)
}

/** Series completadas de la sesión anterior de cada ejercicio (la más reciente terminada que lo incluya). */
export function previousByExercise(sessions: readonly Session[]): Map<ID, SessionSet[]> {
  const finished = sessions
    .filter((s) => s.endedAt !== undefined)
    .sort((a, b) => b.startedAt - a.startedAt)
  const map = new Map<ID, SessionSet[]>()
  for (const s of finished) {
    for (const e of s.exercises) {
      if (map.has(e.exerciseId)) continue
      const sets = doneSets(e)
      if (sets.length > 0) map.set(e.exerciseId, sets)
    }
  }
  return map
}

/** Serie de la sesión anterior que corresponde a la serie `index` (si hay menos, la última). */
export function previousSetAt(prev: readonly SessionSet[] | undefined, index: number): SessionSet | undefined {
  if (!prev || prev.length === 0) return undefined
  return prev[Math.min(index, prev.length - 1)]
}

export function formatSet(s: Pick<SessionSet, 'kg' | 'reps'>): string {
  return `${s.kg ?? 0} kg × ${s.reps ?? 0}`
}

// ---------- Progresión ----------

/** Salto pequeño de peso (discos de 0,625 kg por lado) para cuando casi se llegó al tope de reps. */
export const MICRO_STEP_KG = 1.25

export interface Progression {
  /** Serie más pesada de la sesión anterior. */
  lastKg: number
  lastReps: number
  /** Peso que toca hoy (igual a `lastKg` si no toca subir). */
  nextKg: number
  /** `up`: tope de reps en todas las series (+2,5 kg). `micro`: la serie pesada llegó al tope (+1,25 kg). `hold`: repetir. */
  kind: 'up' | 'micro' | 'hold'
}

const roundKg = (n: number) => Math.round(n * 100) / 100

/** Peso con coma decimal, como se escribe en español: 82,5. */
export function formatKg(kg: number): string {
  return String(roundKg(kg)).replace('.', ',')
}

/**
 * Qué toca hoy a partir de la sesión anterior (solo es una sugerencia):
 * - tope de reps en todas las series objetivo → +2,5 kg;
 * - solo la serie más pesada llegó al tope y ninguna bajó del mínimo → +1,25 kg;
 * - si no, repetir el peso. Sin rangos de reps objetivo (ejercicio suelto) siempre es repetir.
 */
export function suggestProgression(
  prev: readonly SessionSet[] | undefined,
  targets: readonly TemplateSet[],
): Progression | null {
  if (!prev || prev.length === 0) return null
  const topKg = Math.max(...prev.map((s) => s.kg ?? 0))
  if (topKg <= 0) return null // peso corporal: no hay kg que subir
  const topIdx = prev.reduce((best, s, i) => ((s.kg ?? 0) > (prev[best]?.kg ?? 0) || ((s.kg ?? 0) === (prev[best]?.kg ?? 0) && (s.reps ?? 0) > (prev[best]?.reps ?? 0)) ? i : best), 0)
  const lastReps = prev[topIdx]?.reps ?? 0
  const base = { lastKg: topKg, lastReps }
  const targetAt = (i: number) => targets[Math.min(i, targets.length - 1)]
  if (targets.length === 0) return { ...base, nextKg: topKg, kind: 'hold' }

  const hitAll = prev.length >= targets.length && targets.every((t, i) => (prev[i]?.reps ?? 0) >= t.repsMax)
  if (hitAll) return { ...base, nextKg: roundKg(topKg + WEIGHT_STEP_KG), kind: 'up' }

  const topHit = lastReps >= (targetAt(topIdx)?.repsMax ?? Infinity)
  const noneBelowMin = prev.every((s, i) => (s.reps ?? 0) >= (targetAt(i)?.repsMin ?? 0))
  if (topHit && noneBelowMin) return { ...base, nextKg: roundKg(topKg + MICRO_STEP_KG), kind: 'micro' }
  return { ...base, nextKg: topKg, kind: 'hold' }
}

/** ¿Esta serie superaría el peso máximo histórico? (sin historial no hay récord que superar). */
export function beatsWeightRecord(kg: number | null, prKg: number | undefined): boolean {
  return prKg !== undefined && kg !== null && kg > prKg
}

/** Pone `kg` en las series de trabajo que aún no se han hecho (las hechas no se tocan). */
export function applyKgToPending(s: Session, exIdx: number, kg: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: e.sets.map((set) => (set.done ? set : { ...set, kg })) } : e,
    ),
  }
}

// ---------- Métricas ----------

/** 1RM estimado (Epley). */
export function estimate1RM(kg: number, reps: number): number {
  if (reps <= 0 || kg <= 0) return 0
  return reps === 1 ? kg : kg * (1 + reps / 30)
}

export function setsVolume(sets: readonly SessionSet[]): number {
  return sets.reduce((v, s) => (s.done && s.reps !== null ? v + (s.kg ?? 0) * s.reps : v), 0)
}

export function sessionVolume(s: Session): number {
  return s.exercises.reduce((v, e) => v + setsVolume(e.sets), 0)
}
