import { useMounted } from '../hooks/useMounted'
import { progressRatio } from '../lib/meals'
import { AnimatedNumber } from './AnimatedNumber'

interface RingProps {
  consumed: number
  target: number
}

/** Anillo de calorías: consumido vs meta; se pone rojo si te pasas. */
export function CalorieRing({ consumed, target }: RingProps) {
  const size = 140
  const stroke = 12
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const mounted = useMounted()
  // Al abrir la pantalla el anillo se llena desde 0; después sigue los cambios con suavidad.
  const ratio = mounted ? progressRatio(consumed, target) : 0
  const left = Math.round(target - consumed)
  const over = left < 0
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${Math.round(consumed)} de ${target} kcal consumidas`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#27272a" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? '#ef4444' : '#34d399'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          style={{ transition: 'stroke-dashoffset 800ms var(--ease-out), stroke 300ms' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-3xl font-bold tabular-nums ${over ? 'text-red-400' : ''}`}>
          <AnimatedNumber value={Math.abs(left)} />
        </span>
        <span className="text-xs text-zinc-400">{over ? 'kcal de más' : 'kcal restantes'}</span>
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
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className={`tabular-nums ${over ? 'text-red-400' : 'text-zinc-400'}`}>
          <AnimatedNumber value={consumed} /> / {target} g
        </span>
      </div>
      <div
        className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800"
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
