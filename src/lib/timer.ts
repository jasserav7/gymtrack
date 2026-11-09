// Lógica del temporizador de descanso. Fuente de verdad: `endAt` (timestamp en ms).
// Nunca se cuenta con setInterval para el tiempo restante: el intervalo solo repinta.

export interface TimerState {
  endAt: number
  /** Duración total (para la barra de progreso); se ajusta con +/−15 s. */
  durationSec: number
}

export function startTimer(now: number, durationSec: number): TimerState {
  return { endAt: now + durationSec * 1000, durationSec }
}

export function remainingMs(endAt: number, now: number): number {
  return Math.max(0, endAt - now)
}

export function remainingSec(endAt: number, now: number): number {
  return Math.ceil(remainingMs(endAt, now) / 1000)
}

export function isFinished(endAt: number, now: number): boolean {
  return now >= endAt
}

/**
 * Suma o resta segundos. Si el descanso ya terminó y se suma, reinicia desde "ahora";
 * si se resta de más, el temporizador termina de inmediato.
 */
export function adjustTimer(state: TimerState, deltaSec: number, now: number): TimerState {
  const base = deltaSec > 0 ? Math.max(state.endAt, now) : state.endAt
  return {
    endAt: Math.max(now, base + deltaSec * 1000),
    durationSec: Math.max(1, state.durationSec + deltaSec),
  }
}

/** Fracción restante 0..1 para la barra de progreso. */
export function remainingFraction(state: TimerState, now: number): number {
  if (state.durationSec <= 0) return 0
  return Math.min(1, remainingMs(state.endAt, now) / (state.durationSec * 1000))
}

/** 90 → "1:30"; 3725 → "1:02:05". */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
