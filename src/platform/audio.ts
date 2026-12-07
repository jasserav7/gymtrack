// Audio del temporizador. En iOS el audio solo funciona tras un gesto del usuario:
// `unlockAudio()` se llama al iniciar la sesión y al marcar cada serie (ambos son gestos).

import { isIOSDevice } from '../lib/platform'
import { DEFAULT_SOUND_STYLE, tonesFor, type SoundStyle } from '../lib/sounds'
import { renderTones, toWav } from '../lib/wav'

type AudioCtor = typeof AudioContext

let ctx: AudioContext | null = null

/** Audio Session API (Safari 16.4+): decide si el sonido respeta el interruptor de silencio del iPhone. */
interface AudioSessionLike {
  type: string
}
function audioSession(): AudioSessionLike | undefined {
  return (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession
}

let restoreTimer: ReturnType<typeof setTimeout> | undefined

/**
 * En iPhone el audio web se silencia con el interruptor de silencio. Con la sesión de audio en `playback` el
 * aviso se oye igual, como una alarma o un reproductor. Se usa solo mientras suena y después vuelve a `auto`,
 * para no interrumpir la música del usuario el resto del tiempo.
 */
function playThroughSilentSwitch(durationSec: number): void {
  const session = audioSession()
  if (!session) return
  try {
    session.type = 'playback'
    clearTimeout(restoreTimer)
    restoreTimer = setTimeout(() => {
      try {
        session.type = 'auto'
      } catch {
        /* ignorar */
      }
    }, (durationSec + 0.5) * 1000)
  } catch {
    /* ignorar */
  }
}

function getCtor(): AudioCtor | undefined {
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  return w.AudioContext ?? w.webkitAudioContext
}

// iPhone: el audio web (Web Audio) se silencia con el interruptor de silencio y Safari lo suspende solo, y desde un
// temporizador (sin tocar la pantalla) no se puede reanudar. Un <audio> normal, en cambio, suena aunque el iPhone
// esté en silencio y, una vez desbloqueado con un toque, se puede reproducir después sin gesto. Por eso en iOS el aviso
// es un <audio> con el mismo sonido sintetizado (`lib/wav.ts`); Web Audio queda de respaldo.
const useMediaElement =
  typeof navigator !== 'undefined' && isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
let media: HTMLAudioElement | null = null
let mediaStyle: SoundStyle | null = null
let beeping = false
const urls = new Map<SoundStyle, string>()

function urlFor(style: SoundStyle): string {
  let url = urls.get(style)
  if (!url) {
    url = URL.createObjectURL(new Blob([toWav(renderTones(tonesFor(style)))], { type: 'audio/wav' }))
    urls.set(style, url)
  }
  return url
}

/** Desbloquea el <audio> con un gesto: lo reproduce en mudo un instante, para poder usarlo luego sin tocar la pantalla. */
function unlockMedia(): void {
  try {
    media ??= new Audio()
    const el = media
    if (el.dataset.unlocked === '1') return
    el.src = urlFor(DEFAULT_SOUND_STYLE)
    mediaStyle = DEFAULT_SOUND_STYLE
    el.muted = true
    void el
      .play()
      .then(() => {
        el.dataset.unlocked = '1'
        if (!beeping) el.pause() // si ya empezó el aviso real, no se corta
        el.muted = false
      })
      .catch(() => {
        el.muted = false
      })
  } catch {
    /* sin audio disponible */
  }
}

/** Reproduce el aviso con el <audio>; devuelve false si no se pudo (entonces se usa Web Audio). */
function playMedia(style: SoundStyle): boolean {
  const el = media
  if (!useMediaElement || !el || el.dataset.unlocked !== '1') return false
  try {
    beeping = true
    el.muted = false
    if (mediaStyle !== style) {
      el.src = urlFor(style)
      mediaStyle = style
    }
    el.currentTime = 0
    void el.play().catch(() => {
      beeping = false
      playWebAudio(style)
    })
    setTimeout(() => {
      beeping = false
    }, 3000)
    return true
  } catch {
    beeping = false
    return false
  }
}

/** Crea/reanuda el AudioContext y reproduce un buffer silencioso (desbloqueo en iOS). */
export function unlockAudio(): void {
  if (useMediaElement) unlockMedia()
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
  if (playMedia(style)) return
  playWebAudio(style)
}

function playWebAudio(style: SoundStyle): void {
  try {
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime + 0.02
    const tones = tonesFor(style)
    playThroughSilentSwitch(Math.max(...tones.map((t) => t.at + t.dur)))
    for (const tone of tones) {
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
