import { useEffect, useState } from 'react'

/** false en el primer pintado y true un fotograma después: sirve para animar un llenado "de 0 al valor" al abrir una pantalla. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return mounted
}
