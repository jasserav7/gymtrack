import { describe, expect, it } from 'vitest'
import { SOUND_STYLES, tonesFor } from './sounds'
import { renderTones, toWav, WAV_RATE } from './wav'

describe('wav', () => {
  it.each(SOUND_STYLES)('%s: genera audio con sonido, sin pasarse del rango y con la duración de sus notas', (style) => {
    const tones = tonesFor(style)
    const samples = renderTones(tones)
    const end = Math.max(...tones.map((t) => t.at + t.dur))
    expect(samples.length / WAV_RATE).toBeGreaterThanOrEqual(end)
    const peak = samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0)
    expect(peak).toBeGreaterThan(3000)
    expect(peak).toBeLessThanOrEqual(32767)
  })

  it('empieza con silencio y escribe una cabecera WAV válida', () => {
    const samples = renderTones(tonesFor('suave'))
    expect(samples[0]).toBe(0)
    const wav = toWav(samples)
    const view = new DataView(wav.buffer)
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE')
    expect(view.getUint32(24, true)).toBe(WAV_RATE)
    expect(view.getUint32(40, true)).toBe(samples.length * 2)
    expect(wav.length).toBe(44 + samples.length * 2)
  })
})
