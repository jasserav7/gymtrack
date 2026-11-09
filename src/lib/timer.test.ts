import { describe, expect, it } from 'vitest'
import {
  adjustTimer,
  formatClock,
  isFinished,
  remainingFraction,
  remainingMs,
  remainingSec,
  startTimer,
} from './timer'

describe('timer basado en endAt', () => {
  it('termina en endAt aunque no haya ticks intermedios (pantalla bloqueada)', () => {
    const t = startTimer(1_000_000, 90)
    expect(t.endAt).toBe(1_090_000)
    // Nadie llamó a nada durante 60 s; al volver, el tiempo restante es correcto.
    expect(remainingSec(t.endAt, 1_060_000)).toBe(30)
    expect(isFinished(t.endAt, 1_060_000)).toBe(false)
    // Se desbloquea 5 minutos después: ya terminó, restante 0.
    expect(isFinished(t.endAt, 1_300_000)).toBe(true)
    expect(remainingMs(t.endAt, 1_300_000)).toBe(0)
  })

  it('remainingSec redondea hacia arriba', () => {
    expect(remainingSec(10_500, 10_000)).toBe(1)
    expect(remainingSec(10_000, 10_000)).toBe(0)
  })

  it('+15 s y −15 s ajustan endAt y la duración', () => {
    const t = startTimer(0, 60)
    expect(adjustTimer(t, 15, 10_000)).toEqual({ endAt: 75_000, durationSec: 75 })
    expect(adjustTimer(t, -15, 10_000)).toEqual({ endAt: 45_000, durationSec: 45 })
  })

  it('restar de más termina el temporizador de inmediato', () => {
    const t = startTimer(0, 60)
    const r = adjustTimer(t, -15, 55_000)
    expect(r.endAt).toBe(55_000)
    expect(isFinished(r.endAt, 55_000)).toBe(true)
  })

  it('sumar tras terminar reinicia desde ahora', () => {
    const t = startTimer(0, 60)
    expect(adjustTimer(t, 15, 100_000).endAt).toBe(115_000)
  })

  it('remainingFraction va de 1 a 0', () => {
    const t = startTimer(0, 100)
    expect(remainingFraction(t, 0)).toBe(1)
    expect(remainingFraction(t, 50_000)).toBe(0.5)
    expect(remainingFraction(t, 200_000)).toBe(0)
  })

  it('formatClock', () => {
    expect(formatClock(90)).toBe('1:30')
    expect(formatClock(5)).toBe('0:05')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(-4)).toBe('0:00')
  })
})
