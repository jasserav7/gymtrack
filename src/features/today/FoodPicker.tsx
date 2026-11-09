import { useEffect, useMemo, useRef, useState } from 'react'
import type { Food } from '../../data/types'
import { searchOpenFoodFacts } from '../../data/openFoodFacts'
import { normalize, searchGeneric, type FoodSuggestion } from '../../lib/foodSearch'
import { repos } from '../../hooks/data'

interface Props {
  /** Texto escrito en el campo "Alimento". */
  query: string
  foods: Food[] | undefined
  onPickSaved: (food: Food) => void
  onPickSuggestion: (suggestion: FoodSuggestion) => void
}

type OffState = { query: string; status: 'loading' | 'done' | 'error'; results: FoodSuggestion[]; error?: string }

/** Evita repetir búsquedas iguales (la API limita ~10 por minuto). */
const offCache = new Map<string, FoodSuggestion[]>()

const fmt = (m: FoodSuggestion['per100']) => `${m.kcal} kcal · P ${m.protein} · C ${m.carbs} · G ${m.fat}`

/**
 * Sugerencias bajo el campo de nombre: tus alimentos guardados, la base de alimentos genéricos (sin conexión)
 * y, solo si lo pides, productos envasados de Open Food Facts.
 */
export function FoodPicker({ query, foods, onPickSaved, onPickSuggestion }: Props) {
  const q = query.trim()
  const [off, setOff] = useState<OffState | null>(null)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => () => controller.current?.abort(), [])

  const saved = useMemo(() => {
    const nq = normalize(q)
    return (foods ?? [])
      .filter((f) => nq === '' || normalize(f.name).includes(nq))
      .sort(
        (a, b) =>
          Number(b.favorite) - Number(a.favorite) ||
          (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 5)
  }, [foods, q])

  const generic = useMemo(() => (q.length >= 2 ? searchGeneric(q, 6) : []), [q])

  // El resultado de Open Food Facts solo vale para la búsqueda que lo originó.
  const offNow = off && off.query === q ? off : null

  const searchOff = async () => {
    controller.current?.abort()
    const cached = offCache.get(q.toLowerCase())
    if (cached) {
      setOff({ query: q, status: 'done', results: cached })
      return
    }
    const c = new AbortController()
    controller.current = c
    setOff({ query: q, status: 'loading', results: [] })
    try {
      const results = await searchOpenFoodFacts(q, c.signal)
      offCache.set(q.toLowerCase(), results)
      if (!c.signal.aborted) setOff({ query: q, status: 'done', results })
    } catch {
      if (c.signal.aborted && controller.current !== c) return
      setOff({
        query: q,
        status: 'error',
        results: [],
        error: navigator.onLine
          ? 'No se pudo consultar Open Food Facts. Inténtalo de nuevo en un momento.'
          : 'Sin conexión: la búsqueda de productos envasados necesita internet.',
      })
    }
  }

  const toggleFavorite = (f: Food) => void repos.foods.save({ ...f, favorite: !f.favorite })

  if (q === '' && saved.length === 0) {
    return <p className="mt-2 text-sm text-zinc-400">Escribe el nombre de un alimento (ej. arroz, pollo, banano) y elige una opción con sus valores.</p>
  }

  return (
    <div className="mt-2 space-y-3 rounded-lg bg-zinc-950 p-2" aria-label="Sugerencias de alimentos">
      {saved.length > 0 && (
        <Group title={q === '' ? 'Favoritos y recientes' : 'Tus alimentos'}>
          {saved.map((f) => (
            <li key={f.id} className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost min-h-12 flex-1 justify-between gap-2 text-left" onClick={() => onPickSaved(f)}>
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-xs font-normal text-zinc-400">
                  {f.baseAmount} {f.unit === 'g' ? 'g' : 'porc.'} · {f.kcal} kcal
                </span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label={f.favorite ? `Quitar ${f.name} de favoritos` : `Marcar ${f.name} como favorito`}
                aria-pressed={f.favorite}
                onClick={() => toggleFavorite(f)}
              >
                {f.favorite ? '★' : '☆'}
              </button>
            </li>
          ))}
        </Group>
      )}

      {generic.length > 0 && (
        <Group title="Base de alimentos" caption="Valores aproximados por 100 g. Funciona sin conexión.">
          {generic.map((s) => (
            <SuggestionRow key={s.id} s={s} onPick={onPickSuggestion} />
          ))}
        </Group>
      )}

      {q.length >= 2 && generic.length === 0 && saved.length === 0 && !offNow && (
        <p className="px-2 text-sm text-zinc-400">No está en tu base de alimentos. Prueba con otro nombre o busca productos envasados.</p>
      )}

      {q.length >= 3 && (
        <div className="space-y-2">
          {!offNow && (
            <>
              <button type="button" className="btn w-full" onClick={() => void searchOff()}>
                Buscar «{q}» en productos envasados
              </button>
              <p className="px-1 text-xs text-zinc-400">Usa Open Food Facts (necesita internet). Se enviará tu búsqueda a ese servicio.</p>
            </>
          )}
          {offNow?.status === 'loading' && (
            <p role="status" className="px-2 text-sm text-zinc-400">
              Buscando en Open Food Facts…
            </p>
          )}
          {offNow?.status === 'error' && (
            <div className="space-y-2 px-2">
              <p role="alert" className="text-sm text-amber-300">
                {offNow.error}
              </p>
              <button type="button" className="btn" onClick={() => void searchOff()}>
                Reintentar
              </button>
            </div>
          )}
          {offNow?.status === 'done' && (
            <Group title="Productos envasados (Open Food Facts)" caption="Por 100 g. Datos aportados por la comunidad: pueden tener errores.">
              {offNow.results.length === 0 ? (
                <li className="px-2 text-sm text-zinc-400">Sin resultados con datos nutricionales completos.</li>
              ) : (
                offNow.results.slice(0, 10).map((s) => <SuggestionRow key={s.id} s={s} onPick={onPickSuggestion} />)
              )}
            </Group>
          )}
        </div>
      )}
    </div>
  )
}

function Group({ title, caption, children }: { title: string; caption?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="px-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">{title}</h3>
      {caption && <p className="px-2 text-xs text-zinc-400">{caption}</p>}
      <ul className="mt-1">{children}</ul>
    </section>
  )
}

function SuggestionRow({ s, onPick }: { s: FoodSuggestion; onPick: (s: FoodSuggestion) => void }) {
  return (
    <li>
      <button type="button" className="btn btn-ghost min-h-12 w-full flex-col items-start gap-0 py-1.5 text-left" onClick={() => onPick(s)}>
        <span className="w-full truncate">
          {s.name}
          {s.brand && <span className="font-normal text-zinc-400"> · {s.brand}</span>}
        </span>
        <span className="text-xs font-normal tabular-nums text-zinc-400">{fmt(s.per100)}</span>
      </button>
    </li>
  )
}
