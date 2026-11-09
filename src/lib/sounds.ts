// Sonidos del temporizador como datos puros (sin Web Audio): `platform/audio.ts` los reproduce.

export const SOUND_STYLES = ['ding', 'suave', 'intenso', 'alarma'] as const
export type SoundStyle = (typeof SOUND_STYLES)[number]

/** Estilo por defecto (también para ajustes guardados antes de existir el selector). */
export const DEFAULT_SOUND_STYLE: SoundStyle = 'ding'

export const SOUND_STYLE_LABELS: Record<SoundStyle, { label: string; hint: string }> = {
  ding: { label: 'Ding', hint: 'Dos campanadas suaves: se nota sin ser estridente.' },
  suave: { label: 'Suave', hint: 'Tres pitidos redondos y discretos.' },
  intenso: { label: 'Intenso', hint: 'Cinco pitidos agudos y cortantes; se oyen sobre el ruido del gimnasio.' },
  alarma: { label: 'Alarma', hint: 'Dos tonos alternados, como un reloj de cuenta atrás. El más fuerte.' },
}

/** Una nota: cuándo empieza (s desde el inicio), cuánto dura, su frecuencia, su forma de onda y su volumen máximo (0-1). */
export interface Tone {
  at: number
  dur: number
  freq: number
  wave: OscillatorType
  peak: number
  /**
   * `beep`: sube, se mantiene y baja (pitidos). `ring`: ataque instantáneo y caída exponencial durante toda la nota
   * (campana: suena y se va apagando). Ausente = `beep`.
   */
  shape?: 'beep' | 'ring'
}

/**
 * Una campanada: la nota fundamental más dos parciales inarmónicos (×2,76 y ×5,4, como en una campana de verdad),
 * cada uno más débil y que se apaga antes. Así suena a «ding» y no a pitido.
 */
function bell(at: number, freq: number, level: number): Tone[] {
  return [
    { at, dur: 1.1, freq, wave: 'sine', peak: 0.5 * level, shape: 'ring' },
    { at, dur: 0.5, freq: freq * 2.76, wave: 'sine', peak: 0.18 * level, shape: 'ring' },
    { at, dur: 0.25, freq: freq * 5.4, wave: 'sine', peak: 0.06 * level, shape: 'ring' },
  ]
}

/**
 * Las ondas cuadradas y de diente de sierra tienen muchos armónicos y se perciben mucho más fuertes que un seno
 * con la misma amplitud: por eso su `peak` es menor y aun así suenan más intensas.
 */
export function tonesFor(style: SoundStyle): Tone[] {
  switch (style) {
    case 'ding':
      // Dos campanadas (Do6 ≈ 1046 Hz); la segunda un poco más suave. Volumen ajustado para que su golpe inicial se oiga al nivel de «suave» aunque luego se apague.
      return [...bell(0, 1046.5, 1.15), ...bell(0.45, 1046.5, 0.92)]

    case 'suave':
      return Array.from({ length: 3 }, (_, i) => ({ at: i * 0.3, dur: 0.2, freq: 880, wave: 'sine' as const, peak: 0.5 }))

    case 'intenso':
      // Cinco pitidos agudos (1 kHz, onda cuadrada), el último más largo para cerrar.
      return Array.from({ length: 5 }, (_, i) => ({
        at: i * 0.22,
        dur: i === 4 ? 0.3 : 0.14,
        freq: 1000,
        wave: 'square' as const,
        peak: 0.45,
      }))

    case 'alarma': {
      // Dos ráfagas de cuatro pares de tonos alternados (1,4 kHz / 1 kHz), con una pausa entre ellas.
      const tones: Tone[] = []
      for (const burst of [0, 1.15]) {
        for (let i = 0; i < 8; i++) {
          tones.push({ at: burst + i * 0.1, dur: 0.085, freq: i % 2 === 0 ? 1400 : 1000, wave: 'square', peak: 0.45 })
        }
      }
      return tones
    }
  }
}

/** Duración total (s) de un estilo, hasta que termina la última nota. */
export function soundDuration(style: SoundStyle): number {
  return Math.max(...tonesFor(style).map((t) => t.at + t.dur))
}

export function isSoundStyle(value: unknown): value is SoundStyle {
  return typeof value === 'string' && (SOUND_STYLES as readonly string[]).includes(value)
}
