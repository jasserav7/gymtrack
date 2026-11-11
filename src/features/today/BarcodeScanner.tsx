import { useEffect, useRef, useState } from 'react'
import { lookupBarcode } from '../../data/openFoodFacts'
import { cleanBarcode, isValidBarcode } from '../../lib/barcode'
import type { FoodSuggestion } from '../../lib/foodSearch'
import { cameraAvailable, createDetector } from '../../platform/barcodeScan'

interface Props {
  onFound: (food: FoodSuggestion) => void
  onCancel: () => void
  /** Producto sin datos nutricionales (o no encontrado): el usuario lo escribe a mano. */
  onManual: (name?: string) => void
}

type View =
  | { kind: 'camera' }
  | { kind: 'looking'; code: string }
  | { kind: 'missing'; code: string; name?: string; noData: boolean }
  | { kind: 'error'; code: string }

/** Escáner de código de barras: cámara + búsqueda en Open Food Facts, o código escrito a mano. */
export function BarcodeScanner({ onFound, onCancel, onManual }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [view, setView] = useState<View>({ kind: 'camera' })
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const [manualError, setManualError] = useState(false)
  const handled = useRef(false)
  const lookupAbort = useRef<AbortController | null>(null)

  useEffect(() => () => lookupAbort.current?.abort(), [])

  const lookup = async (code: string) => {
    lookupAbort.current?.abort()
    const c = new AbortController()
    lookupAbort.current = c
    setView({ kind: 'looking', code })
    try {
      const r = await lookupBarcode(code, c.signal)
      if (c.signal.aborted) return
      if (r.status === 'found') onFound(r.food)
      else setView({ kind: 'missing', code, name: r.status === 'no-data' ? r.name : undefined, noData: r.status === 'no-data' })
    } catch {
      if (!c.signal.aborted) setView({ kind: 'error', code })
    }
  }

  // Cámara: se abre solo mientras se muestra la vista de cámara y se apaga siempre al salir.
  const scanning = view.kind === 'camera'
  useEffect(() => {
    if (!scanning) return
    if (!cameraAvailable()) {
      setCameraError('Este navegador no permite usar la cámara. Escribe el código.')
      return
    }
    handled.current = false
    const el = video.current
    let stopped = false
    let stream: MediaStream | undefined
    let timer: number | undefined

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        if (!el) return
        el.srcObject = stream
        await el.play().catch(() => undefined)
        const detector = await createDetector()
        const tick = async () => {
          if (stopped) return
          try {
            const text = await detector.detect(el)
            const code = text ? cleanBarcode(text) : ''
            // El dígito de control evita aceptar lecturas erróneas.
            if (code && isValidBarcode(code) && !handled.current) {
              handled.current = true
              navigator.vibrate?.(30)
              void lookup(code)
              return
            }
          } catch {
            // un fotograma ilegible no es un error: se prueba con el siguiente
          }
          timer = window.setTimeout(() => void tick(), 200)
        }
        void tick()
      } catch (e) {
        const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
        setCameraError(
          denied
            ? 'No hay permiso para usar la cámara. Actívalo en los ajustes del navegador o escribe el código.'
            : 'No se pudo abrir la cámara. Escribe el código.',
        )
      }
    })()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      if (el) el.srcObject = null
    }
    // `lookup` solo usa refs y setters estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning])

  const submitManual = () => {
    const code = cleanBarcode(manual)
    if (!isValidBarcode(code)) return setManualError(true)
    setManualError(false)
    void lookup(code)
  }

  return (
    <div className="space-y-3 rounded-lg bg-zinc-950 p-3" aria-label="Escanear código de barras">
      {view.kind === 'camera' && (
        <>
          {!cameraError && (
            <div className="relative overflow-hidden rounded-lg bg-black">
              <video ref={video} className="aspect-[4/3] w-full object-cover" playsInline muted aria-label="Vista de la cámara" />
              <div className="pointer-events-none absolute inset-x-[12%] top-1/2 h-[28%] -translate-y-1/2 rounded-lg border-2 border-emerald-400/80" />
            </div>
          )}
          <p role={cameraError ? 'alert' : 'status'} className={`text-sm ${cameraError ? 'text-amber-300' : 'text-zinc-300'}`}>
            {cameraError ?? 'Apunta al código de barras del envase y mantenlo dentro del marco.'}
          </p>
        </>
      )}

      {view.kind === 'looking' && (
        <p role="status" className="text-sm text-zinc-300">
          Buscando el producto {view.code} en Open Food Facts…
        </p>
      )}

      {view.kind === 'missing' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-amber-300">
            {view.noData
              ? `«${view.name ?? view.code}» está en Open Food Facts, pero sin información nutricional completa.`
              : `El código ${view.code} no está en Open Food Facts.`}{' '}
            Puedes escribir los valores de la etiqueta a mano.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => onManual(view.name)}>
              Escribir a mano
            </button>
            <button type="button" className="btn" onClick={() => setView({ kind: 'camera' })}>
              Escanear otro
            </button>
          </div>
        </div>
      )}

      {view.kind === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-amber-300">
            {navigator.onLine
              ? 'No se pudo consultar Open Food Facts. Inténtalo de nuevo en un momento.'
              : 'Sin conexión: buscar un producto por código necesita internet.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void lookup(view.code)}>
              Reintentar
            </button>
            <button type="button" className="btn" onClick={() => setView({ kind: 'camera' })}>
              Escanear otro
            </button>
          </div>
        </div>
      )}

      {(view.kind === 'camera' || view.kind === 'missing') && (
        <div>
          <label htmlFor="barcode-manual" className="label">
            O escribe el código
          </label>
          <div className="flex gap-2">
            <input
              id="barcode-manual"
              className="input min-w-0 flex-1"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Ej. 7501055363057"
              value={manual}
              aria-invalid={manualError}
              onChange={(e) => {
                setManual(e.target.value)
                setManualError(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submitManual()
                }
              }}
            />
            <button type="button" className="btn" onClick={submitManual}>
              Buscar
            </button>
          </div>
          {manualError && (
            <p role="alert" className="mt-1 text-xs text-amber-300">
              Código no válido: revisa los números (8, 12 o 13 dígitos).
            </p>
          )}
        </div>
      )}

      <button type="button" className="btn btn-ghost w-full" onClick={onCancel}>
        Cerrar escáner
      </button>
      <p className="text-xs text-zinc-400">La imagen de la cámara no sale del teléfono: solo se envía el número del código a Open Food Facts.</p>
    </div>
  )
}
