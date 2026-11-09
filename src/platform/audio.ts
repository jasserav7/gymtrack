// Audio del temporizador. En iOS el audio solo funciona tras un gesto del usuario:
// `unlockAudio()` se llama al iniciar la sesión y al marcar cada serie (ambos son gestos).

import { DEFAULT_SOUND_STYLE, tonesFor, type SoundStyle } from '../lib/sounds'

type AudioCtor = typeof AudioContext

let ctx: AudioContext | null = null

function getCtor(): AudioCtor | undefined {
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  return w.AudioContext ?? w.webkitAudioContext
}

/** Crea/reanuda el AudioContext y reproduce un buffer silencioso (desbloqueo en iOS). */
export function unlockAudio(): void {
  try {
    const Ctor = getCtor()
    if (!Ctor) return
    ctx ??= new Ctor()
    if (ctx.state === 'suspended') void ctx.resume()
    const src = ctx.createBufferSource()
    src.buffer = ctx.createBuffer(1, 1, 22050)
    src.connect(ctx.destination)
    src.start(0)
  } catch {
    /* sin audio disponible */
  }
}

/** Reproduce el sonido del temporizador con el estilo elegido. No hace nada si el audio no se pudo desbloquear. */
export function playBeep(style: SoundStyle = DEFAULT_SOUND_STYLE): void {
  try {
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime + 0.02
    for (const tone of tonesFor(style)) {
      const t = start + tone.at
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = tone.wave
      osc.frequency.value = tone.freq
      // Subida y bajada rápidas: sin chasquidos al empezar o terminar cada pitido.
      gain.gain.setValueAtTime(0.0001, t)
      if (tone.shape === 'ring') {
        // Campana: ataque casi instantáneo y caída exponencial hasta el final de la nota.
        gain.gain.exponentialRampToValueAtTime(tone.peak, t + 0.004)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + tone.dur)
      } else {
        gain.gain.exponentialRampToValueAtTime(tone.peak, t + 0.008)
        gain.gain.setValueAtTime(tone.peak, t + Math.max(0.008, tone.dur - 0.02))
        gain.gain.exponentialRampToValueAtTime(0.0001, t + tone.dur)
      }
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + tone.dur + 0.02)
    }
  } catch {
    /* ignorar */
  }
}

/** `navigator.vibrate` no existe en iOS: ahí solo hay sonido y aviso visual. */
export function vibrate(): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate([250, 120, 250])
}

/** Vibración muy corta (confirmación táctil al marcar una serie). No existe en iOS. */
export function haptic(ms = 12): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(ms)
}
