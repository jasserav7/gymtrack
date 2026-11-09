import { useState } from 'react'
import { exerciseImageUrls } from '../data/exerciseImages'
import type { Exercise } from '../data/types'

interface Props {
  exercise?: Pick<Exercise, 'id' | 'name'>
  /** Lado en px del círculo. */
  size?: number
  /** Si se pasa, la miniatura es un botón (abre el detalle del ejercicio). */
  onClick?: () => void
}

/** Miniatura circular del ejercicio (como en Hevy). Sin foto o si falla la descarga: icono de mancuerna. */
export function ExerciseThumb({ exercise, size = 48, onClick }: Props) {
  const url = exercise ? exerciseImageUrls(exercise.id)?.[0] : undefined
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const show = url && url !== failedUrl

  const circle = (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700"
      style={{ width: size, height: size }}
      aria-hidden={onClick ? undefined : true}
    >
      {show ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          crossOrigin="anonymous"
          className="size-full object-cover"
          style={{ objectPosition: '50% 40%', transform: 'scale(1.9)', transformOrigin: '50% 42%' }}
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" />
        </svg>
      )}
    </span>
  )

  if (!onClick) return circle
  return (
    <button
      type="button"
      className="shrink-0 rounded-full"
      aria-label={`Ver cómo se hace: ${exercise?.name ?? 'ejercicio'}`}
      onClick={onClick}
    >
      {circle}
    </button>
  )
}
