import { describe, expect, it } from 'vitest'
import { DEFAULT_SOUND_STYLE, isSoundStyle, SOUND_STYLE_LABELS, SOUND_STYLES, soundDuration, tonesFor } from './sounds'

describe('sonidos del temporizador', () => {
  it('todos los estilos tienen etiqueta y notas válidas', () => {
    for (const style of SOUND_STYLES) {
      expect(SOUND_STYLE_LABELS[style].label).toBeTruthy()
      const tones = tonesFor(style)
      expect(tones.length).toBeGreaterThan(0)
      const beeps = tones.filter((t) => t.shape !== 'ring')
      tones.forEach((t) => {
        expect(t.dur).toBeGreaterThan(0)
        expect(t.freq).toBeGreaterThan(200)
        expect(t.peak).toBeGreaterThan(0)
        expect(t.peak).toBeLessThanOrEqual(0.6) // sin saturar la salida
      })
      // Los pitidos se suceden sin solaparse (las campanas sí suenan a la vez que sus parciales).
      beeps.forEach((t, i) => {
        if (i > 0) expect(t.at).toBeGreaterThanOrEqual(beeps[i - 1]!.at + beeps[i - 1]!.dur)
      })
    }
  })

  it('«ding»: dos campanadas de senos que se apagan, sin saturar al sumarse sus parciales', () => {
    const tones = tonesFor('ding')
    expect(tones.every((t) => t.wave === 'sine' && t.shape === 'ring')).toBe(true)
    const starts = [...new Set(tones.map((t) => t.at))]
    expect(starts).toHaveLength(2)
    for (const at of starts) {
      const together = tones.filter((t) => t.at === at)
      expect(together).toHaveLength(3) // fundamental + 2 parciales
      expect(together.reduce((sum, t) => sum + t.peak, 0)).toBeLessThanOrEqual(0.9) // margen bajo 1.0 para no saturar
      expect(Math.max(...together.map((t) => t.dur))).toBe(together[0]!.dur) // la fundamental es la que más dura
    }
    expect(tones[3]!.peak).toBeLessThan(tones[0]!.peak) // la segunda campanada es más suave
    expect(soundDuration('ding')).toBeLessThan(2) // corto: no se hace pesado
  })

  it('«suave» es el pitido de siempre (3 pitidos seno); los otros son más largos y más agudos/cortantes', () => {
    const suave = tonesFor('suave')
    expect(suave).toHaveLength(3)
    expect(suave.every((t) => t.wave === 'sine' && t.freq === 880)).toBe(true)
    expect(tonesFor('intenso').every((t) => t.wave === 'square' && t.freq > 880)).toBe(true)
    expect(tonesFor('intenso')).toHaveLength(5)
    expect(DEFAULT_SOUND_STYLE).toBe('ding')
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
