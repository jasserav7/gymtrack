import { useEffect, useRef, useState } from 'react'

interface Props {
  value: number
  /** Cómo se muestra el número mientras avanza (por defecto, entero). */
  format?: (n: number) => string
  /** Duración en ms. */
  duration?: number
}

const defaultFormat = (n: number) => String(Math.round(n))

/** Número que "cuenta" hasta su nuevo valor en vez de saltar. Respeta prefers-reduced-motion. */
export function AnimatedNumber({ value, format = defaultFormat, duration = 450 }: Props) {
  const [shown, setShown] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const from = current.current
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = reduced || duration <= 0 ? 1 : Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 4) // ease-out: arranca rápido y se asienta
      current.current = from + (value - from) * eased
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      {/* Los lectores de pantalla leen solo el valor final, no los intermedios. */}
      <span className="sr-only">{format(value)}</span>
    </>
  )
}
