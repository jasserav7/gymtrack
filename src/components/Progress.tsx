import { useMounted } from '../hooks/useMounted'
import { formatInt } from '../lib/format'
import { progressRatio } from '../lib/meals'
import { AnimatedNumber } from './AnimatedNumber'

interface RingProps {
  consumed: number
  target: number
}

/** Hojas por rama de la corona. */
const LEAVES = 12
const CENTER = 130
const RADIUS = 96

interface Leaf {
  key: string
  /** Posición a lo largo de la rama (0 = abajo, 1 = arriba): decide cuándo se enciende. */
  t: number
  x: number
  y: number
  rotate: number
  scale: number
}

/** Geometría de la corona: dos ramas simétricas que suben por los lados, con hojas hacia fuera y hacia dentro. */
function buildLeaves(): Leaf[] {
  const leaves: Leaf[] = []
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < LEAVES; i++) {
      const t = i / (LEAVES - 1)
      // Ángulo en el círculo (SVG, y hacia abajo): 90° es abajo; cada rama sube hasta cerca de la cima.
      const a = side === -1 ? 96 + t * 160 : 84 - t * 160
      const rad = (a * Math.PI) / 180
      const x = CENTER + RADIUS * Math.cos(rad)
      const y = CENTER + RADIUS * Math.sin(rad)
      const tangent = side === -1 ? a + 90 : a - 90
      const tilt = side === -1 ? -38 : 38 // hacia fuera
      const scale = 1 - t * 0.28
      leaves.push({ key: `${side}o${i}`, t, x, y, rotate: tangent + tilt, scale })
      leaves.push({ key: `${side}i${i}`, t, x, y, rotate: tangent - tilt, scale: scale * 0.85 })
    }
  }
  return leaves
}
const LAUREL = buildLeaves()

/** Corona de laurel: cada hoja se enciende al avanzar el consumo de calorías (rojiza si te pasas). */
export function CalorieRing({ consumed, target }: RingProps) {
  const mounted = useMounted()
  // Al abrir la pantalla las hojas se encienden de abajo arriba; después siguen los cambios con suavidad.
  const ratio = mounted ? progressRatio(consumed, target) : 0
  const left = Math.round(target - consumed)
  const over = left < 0
  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[17rem]"
      role="img"
      aria-label={`${Math.round(consumed)} de ${target} kcal consumidas`}
    >
      <svg viewBox="0 0 260 260" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {LAUREL.map((l) => (
          <g key={l.key} transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.rotate.toFixed(1)}) scale(${l.scale.toFixed(2)})`}>
            <path
              className="leaf"
              data-lit={ratio > 0 && l.t <= ratio + 0.04}
              data-over={over}
              style={{ transitionDelay: `${Math.round(l.t * 420)}ms` }}
              d="M0 0 C7 -7.5 22 -7.5 32 0 C22 7.5 7 7.5 0 0 Z"
            />
            <path d="M2 0 H27" stroke="#0f0e0d" strokeOpacity="0.35" strokeWidth="0.9" fill="none" />
          </g>
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span className={`display-num text-[3.4rem] leading-none tabular-nums ${over ? 'text-red-300' : 'text-zinc-50'}`}>
          <AnimatedNumber value={Math.abs(left)} format={formatInt} />
        </span>
        <span className="mt-1 text-sm text-zinc-400">{over ? 'kcal de más' : 'kcal restantes'}</span>
      </div>
    </div>
  )
}

interface BarProps {
  label: string
  consumed: number
  target: number
  color: string
}

export function MacroBar({ label, consumed, target, color }: BarProps) {
  const over = consumed > target
  const mounted = useMounted()
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-sm text-zinc-300">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className="truncate">{label}</span>
      </div>
      <p className={`mt-1 whitespace-nowrap text-xl font-semibold tabular-nums ${over ? 'text-red-400' : ''}`}>
        <AnimatedNumber value={consumed} />
        <span className="text-sm font-normal text-zinc-400"> / {target} g</span>
      </p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(consumed)}
        aria-valuemin={0}
        aria-valuemax={target}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${(mounted ? progressRatio(consumed, target) : 0) * 100}%`,
            background: over ? '#ef4444' : color,
            transition: 'width 800ms var(--ease-out), background-color 300ms',
          }}
        />
      </div>
    </div>
  )
}
