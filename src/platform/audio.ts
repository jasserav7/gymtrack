// Audio del temporizador. En iOS el audio solo funciona tras un gesto del usuario:
// `unlockAudio()` se llama al iniciar la sesión y al marcar cada serie (ambos son gestos).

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

/** Tres pitidos cortos. No hace nada si el audio no se pudo desbloquear. */
export function playBeep(): void {
  try {
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime
    for (let i = 0; i < 3; i++) {
      const t = start + i * 0.3
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.22)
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
