import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
}

/** Duración de la animación de salida (ms); debe coincidir con `.sheet` en index.css. */
const EXIT_MS = 220

/**
 * Diálogo modal nativo (<dialog>): foco atrapado, Esc cierra, accesible por defecto.
 * Entra como hoja desde abajo (móvil) o tarjeta centrada (≥ 640 px) y sale con animación antes de desmontarse.
 */
export function Modal({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => window.clearTimeout(timer.current)
  }, [])

  const requestClose = useCallback(() => {
    if (timer.current !== undefined) return // ya se está cerrando
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setClosing(true)
    timer.current = window.setTimeout(onClose, reduced ? 0 : EXIT_MS)
  }, [onClose])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      data-closing={closing ? '' : undefined}
      // Esc: se cancela el cierre inmediato del navegador para poder animar la salida.
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) requestClose()
      }}
      className="sheet"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className="btn btn-ghost" onClick={requestClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </dialog>
  )
}
