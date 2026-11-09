import { useEffect, useRef, useState } from 'react'

export interface ChartPoint {
  /** Timestamp en ms. */
  x: number
  y: number
}

export interface ChartSeries {
  id: string
  label: string
  color: string
  points: ChartPoint[]
  /** 'line' dibuja línea + puntos; 'dots' solo puntos. */
  kind: 'line' | 'dots'
}

interface Props {
  series: ChartSeries[]
  ariaLabel: string
  yFormat?: (y: number) => string
  height?: number
}

const M = { top: 10, right: 12, bottom: 24, left: 44 }

const dateFmt = new Intl.DateTimeFormat('es-419', { day: 'numeric', month: 'short' })

/** Gráfica de líneas/puntos en SVG, sin dependencias. Se adapta al ancho de su contenedor. */
export function LineChart({ series, ariaLabel, yFormat = (y) => String(Math.round(y * 10) / 10), height = 220 }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(220, el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const all = series.flatMap((s) => s.points)
  // El contenedor con `ref` siempre se monta, para que el observador de ancho se enganche aunque no haya datos.
  if (all.length === 0) {
    return (
      <div ref={ref} className="w-full">
        <p className="text-sm text-zinc-400">Sin datos todavía.</p>
      </div>
    )
  }

  let minX = Math.min(...all.map((p) => p.x))
  let maxX = Math.max(...all.map((p) => p.x))
  if (minX === maxX) {
    minX -= 86_400_000
    maxX += 86_400_000
  }
  let minY = Math.min(...all.map((p) => p.y))
  let maxY = Math.max(...all.map((p) => p.y))
  const pad = Math.max((maxY - minY) * 0.15, maxY === minY ? Math.max(1, Math.abs(maxY) * 0.02) : 0)
  minY -= pad
  maxY += pad

  const w = width - M.left - M.right
  const h = height - M.top - M.bottom
  const sx = (x: number) => M.left + ((x - minX) / (maxX - minX)) * w
  const sy = (y: number) => M.top + (1 - (y - minY) / (maxY - minY)) * h

  const yTicks = Array.from({ length: 4 }, (_, i) => minY + ((maxY - minY) * i) / 3)
  const xTicks = [minX, (minX + maxX) / 2, maxX]

  return (
    <div ref={ref} className="w-full">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block">
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={width - M.right} y1={sy(t)} y2={sy(t)} stroke="#27272a" />
            <text x={M.left - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#a1a1aa">
              {yFormat(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text
            key={t}
            x={sx(t)}
            y={height - 6}
            textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            fontSize="11"
            fill="#a1a1aa"
          >
            {dateFmt.format(new Date(t))}
          </text>
        ))}
        {series.map((s) => {
          const pts = [...s.points].sort((a, b) => a.x - b.x)
          return (
            <g key={s.id}>
              {s.kind === 'line' && pts.length > 1 && (
                <path
                  d={pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {pts.map((p) => (
                <circle
                  key={p.x}
                  cx={sx(p.x)}
                  cy={sy(p.y)}
                  r={s.kind === 'dots' ? 3 : 3.5}
                  fill={s.kind === 'dots' ? 'transparent' : s.color}
                  stroke={s.color}
                  strokeWidth="1.5"
                >
                  <title>{`${s.label}: ${yFormat(p.y)} (${dateFmt.format(new Date(p.x))})`}</title>
                </circle>
              ))}
            </g>
          )
        })}
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
