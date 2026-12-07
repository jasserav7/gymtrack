import type { Tone } from './sounds'

export const WAV_RATE = 22050

function sample(wave: OscillatorType, phase: number): number {
  const p = phase - Math.floor(phase)
  switch (wave) {
    case 'square':
      return p < 0.5 ? 1 : -1
    case 'sawtooth':
      return 2 * p - 1
    case 'triangle':
      return 4 * Math.abs(p - 0.5) - 1
    default:
      return Math.sin(2 * Math.PI * p)
  }
}

/** Volumen de una nota en el instante `t` (s desde su inicio): misma envolvente que `platform/audio.ts` (ring / beep). */
function envelope(tone: Tone, t: number): number {
  const floor = 0.0001
  if (tone.shape === 'ring') {
    if (t < 0.004) return tone.peak * (t / 0.004)
    return tone.peak * Math.pow(floor / tone.peak, (t - 0.004) / Math.max(0.001, tone.dur - 0.004))
  }
  const hold = Math.max(0.008, tone.dur - 0.02)
  if (t < 0.008) return tone.peak * (t / 0.008)
  if (t < hold) return tone.peak
  return tone.peak * Math.pow(floor / tone.peak, (t - hold) / Math.max(0.001, tone.dur - hold))
}

/** Mezcla las notas en muestras de 16 bits (mono). Pura: sirve para probarla sin audio. */
export function renderTones(tones: readonly Tone[], rate = WAV_RATE): Int16Array {
  const lead = 0.05 // un instante de silencio al principio: evita el chasquido al arrancar el reproductor
  const total = tones.reduce((m, t) => Math.max(m, t.at + t.dur), 0) + lead + 0.05
  const out = new Int16Array(Math.ceil(total * rate))
  for (const tone of tones) {
    const first = Math.floor((tone.at + lead) * rate)
    const count = Math.floor(tone.dur * rate)
    for (let i = 0; i < count && first + i < out.length; i++) {
      const t = i / rate
      const v = sample(tone.wave, tone.freq * t) * envelope(tone, t)
      out[first + i] = Math.max(-32767, Math.min(32767, (out[first + i] ?? 0) + Math.round(v * 32767)))
    }
  }
  return out
}

/** Empaqueta muestras de 16 bits mono como archivo WAV. */
export function toWav(samples: Int16Array, rate = WAV_RATE): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // tamaño del bloque fmt
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true) // bytes por segundo
  view.setUint16(32, 2, true) // bytes por muestra
  view.setUint16(34, 16, true) // bits
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => view.setInt16(44 + i * 2, s, true))
  return bytes
}
