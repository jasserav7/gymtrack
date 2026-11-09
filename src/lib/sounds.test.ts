import { describe, expect, it } from 'vitest'
import { DEFAULT_SOUND_STYLE, isSoundStyle, SOUND_STYLE_LABELS, SOUND_STYLES, soundDuration, tonesFor } from './sounds'

describe('sonidos del temporizador', () => {
  it('todos los estilos tienen etiqueta y notas válidas, en orden y sin solaparse', () => {
    for (const style of SOUND_STYLES) {
      expect(SOUND_STYLE_LABELS[style].label).toBeTruthy()
      const tones = tonesFor(style)
      expect(tones.length).toBeGreaterThan(0)
      tones.forEach((t, i) => {
        expect(t.dur).toBeGreaterThan(0)
        expect(t.freq).toBeGreaterThan(200)
        expect(t.peak).toBeGreaterThan(0)
        expect(t.peak).toBeLessThanOrEqual(0.6) // sin saturar la salida
        if (i > 0) expect(t.at).toBeGreaterThanOrEqual(tones[i - 1]!.at + tones[i - 1]!.dur) // cada nota empieza cuando acabó la anterior
      })
    }
  })

  it('«suave» es el pitido de siempre (3 pitidos seno); los otros son más largos y más agudos/cortantes', () => {
    const suave = tonesFor('suave')
    expect(suave).toHaveLength(3)
    expect(suave.every((t) => t.wave === 'sine' && t.freq === 880)).toBe(true)
    expect(tonesFor('intenso').every((t) => t.wave === 'square' && t.freq > 880)).toBe(true)
    expect(tonesFor('intenso')).toHaveLength(5)
    expect(tonesFor('alarma').every((t) => t.wave === 'square')).toBe(true)
    expect(soundDuration('alarma')).toBeGreaterThan(soundDuration('suave'))
  })

  it('la alarma alterna dos tonos distintos', () => {
    const freqs = new Set(tonesFor('alarma').map((t) => t.freq))
    expect(freqs.size).toBe(2)
  })

  it('el estilo por defecto es válido y se valida lo que viene de ajustes guardados', () => {
    expect(isSoundStyle(DEFAULT_SOUND_STYLE)).toBe(true)
    expect(isSoundStyle('inventado')).toBe(false)
    expect(isSoundStyle(undefined)).toBe(false)
  })
})
