import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import swSource from '../../public/rest-timer-sw.js?raw'

type Handler = (event: unknown) => void

interface FakeClient {
  visibilityState: 'visible' | 'hidden'
  focus: () => Promise<void>
}

/** Ejecuta public/rest-timer-sw.js con un `self` simulado y devuelve lo necesario para probarlo. */
function loadSw(opts: { clients?: FakeClient[]; showFails?: boolean } = {}) {
  const handlers: Record<string, Handler> = {}
  const shown: Array<{ title: string; options: Record<string, unknown> }> = []
  const opened: string[] = []
  const closedByPush: boolean[] = []
  const self = {
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn
    },
    clients: {
      matchAll: async () => opts.clients ?? [],
      openWindow: async (url: string) => {
        opened.push(url)
      },
    },
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => {
        if (opts.showFails) throw new TypeError('sin permiso')
        shown.push({ title, options })
      },
      getNotifications: async () => shown.map((n) => ({ tag: String(n.options.tag), close: () => closedByPush.push(true) })),
    },
  }
  // El script usa `self`, `setTimeout` y `Date` como globales; se inyectan los (falsos) del test.
  new Function('self', 'setTimeout', 'Date', swSource)(self, globalThis.setTimeout, globalThis.Date)

  const waits: Promise<unknown>[] = []
  const message = (data: unknown) => handlers.message?.({ data, waitUntil: (p: Promise<unknown>) => waits.push(p) })
  const click = (data?: { url?: string }) => {
    const closed = { value: false }
    handlers.notificationclick?.({
      notification: { close: () => (closed.value = true), data },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    })
    return closed
  }
  const push = () => handlers.push?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
  /** Avanza el reloj simulado y deja terminar las tareas ya vencidas (sin esperar a las que aún no les toca). */
  const settle = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms)
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }
  return { shown, opened, closedByPush, message, click, push, settle, waits }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

describe('rest-timer-sw: aviso de fin de descanso en segundo plano', () => {
  it('muestra la notificación al llegar endAt si no hay ninguna ventana a la vista', async () => {
    const sw = loadSw()
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 90_000 })
    await sw.settle(89_000)
    expect(sw.shown).toHaveLength(0) // todavía no
    await sw.settle(1_100)
    expect(sw.shown).toHaveLength(1)
    expect(sw.shown[0]!.title).toBe('Descanso terminado')
    expect(sw.shown[0]!.options).toMatchObject({
      tag: 'rest-timer',
      renotify: false,
      vibrate: [250, 120, 250, 120, 250],
      data: { url: '/entrenamiento/sesion' },
    })
  })

  it('no avisa si la app está a la vista (ya suena ella)', async () => {
    const sw = loadSw({ clients: [{ visibilityState: 'visible', focus: async () => {} }] })
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 5_000 })
    await sw.settle(6_000)
    expect(sw.shown).toHaveLength(0)
  })

  it('con `force` (prueba de Ajustes) avisa aunque la app esté a la vista', async () => {
    const sw = loadSw({ clients: [{ visibilityState: 'visible', focus: async () => {} }] })
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 5_000, force: true, title: 'Prueba' })
    await sw.settle(6_000)
    expect(sw.shown).toHaveLength(1)
    expect(sw.shown[0]!.title).toBe('Prueba')
  })

  it('sí avisa si las ventanas existen pero están ocultas', async () => {
    const sw = loadSw({ clients: [{ visibilityState: 'hidden', focus: async () => {} }] })
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 5_000 })
    await sw.settle(6_000)
    expect(sw.shown).toHaveLength(1)
  })

  it('cancelar (saltar el descanso) evita el aviso', async () => {
    const sw = loadSw()
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 30_000 })
    await sw.settle(10_000)
    sw.message({ type: 'rest-timer:cancel' })
    await sw.settle(30_000)
    expect(sw.shown).toHaveLength(0)
  })

  it('reprogramar (±15 s) avisa solo una vez, en el nuevo momento', async () => {
    const sw = loadSw()
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 30_000 })
    await sw.settle(5_000)
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 40_000 }) // +15 s: termina más tarde
    await sw.settle(26_000) // pasa el momento original
    expect(sw.shown).toHaveLength(0)
    await sw.settle(15_000)
    expect(sw.shown).toHaveLength(1)
  })

  it('no retiene al service worker si falta más de ~4,5 min (solo avisa la página)', async () => {
    const sw = loadSw()
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 10 * 60_000 })
    await sw.settle(11 * 60_000)
    expect(sw.shown).toHaveLength(0)
  })

  it('si no hay permiso (showNotification falla) no lanza errores', async () => {
    const sw = loadSw({ showFails: true })
    sw.message({ type: 'rest-timer:schedule', endAt: Date.now() + 1_000 })
    await expect(sw.settle(2_000)).resolves.toBeUndefined()
  })

  it('ignora mensajes ajenos o mal formados', async () => {
    const sw = loadSw()
    sw.message(null)
    sw.message({ type: 'otra-cosa' })
    sw.message({ type: 'rest-timer:schedule', endAt: 'no-es-numero' })
    await sw.settle(5_000)
    expect(sw.shown).toHaveLength(0)
  })

  it('tocar la notificación abre la app si no hay ventana, o enfoca la existente', async () => {
    const empty = loadSw()
    const closed = empty.click({ url: '/entrenamiento/sesion' })
    await empty.settle(0)
    expect(closed.value).toBe(true)
    expect(empty.opened).toEqual(['/entrenamiento/sesion'])

    const focus = vi.fn(async () => {})
    const withWindow = loadSw({ clients: [{ visibilityState: 'hidden', focus }] })
    withWindow.click({ url: '/entrenamiento/sesion' })
    await withWindow.settle(0)
    expect(focus).toHaveBeenCalledOnce()
    expect(withWindow.opened).toEqual([])
  })
})

describe('rest-timer-sw: push del servidor (iPhone)', () => {
  it('con la app en segundo plano muestra el aviso con sonido y vibración', async () => {
    const sw = loadSw({ clients: [] })
    sw.push()
    await sw.settle(0)
    expect(sw.shown).toHaveLength(1)
    expect(sw.shown[0]!.title).toBe('Descanso terminado')
    expect(sw.shown[0]!.options.silent).toBe(false)
    expect(sw.closedByPush).toHaveLength(0)
  })

  it('cada push usa una etiqueta distinta y cierra el aviso anterior (Safari no soporta renotify)', async () => {
    const sw = loadSw({ clients: [] })
    sw.push()
    await sw.settle(0)
    vi.setSystemTime(1_060_000)
    sw.push()
    await sw.settle(0)
    expect(sw.shown).toHaveLength(2)
    expect(sw.shown[0]!.options.tag).not.toBe(sw.shown[1]!.options.tag)
    expect(String(sw.shown[1]!.options.tag).startsWith('rest-timer')).toBe(true)
    expect(sw.closedByPush.length).toBeGreaterThanOrEqual(1) // el primero se cerró antes de mostrar el segundo
  })

  it('con la app a la vista lo muestra en silencio y lo cierra enseguida (Safari exige mostrar siempre)', async () => {
    const sw = loadSw({ clients: [{ visibilityState: 'visible', focus: async () => {} }] })
    sw.push()
    await sw.settle(2000)
    expect(sw.shown).toHaveLength(1)
    expect(sw.shown[0]!.options.silent).toBe(true)
    expect(sw.closedByPush).toHaveLength(1)
  })
})
