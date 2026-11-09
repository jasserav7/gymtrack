import { useMemo, useState } from 'react'
import { newId } from '../../data/defaults'
import type { AmountUnit, DateKey, Food, MealCategory, MealEntry } from '../../data/types'
import { Modal } from '../../components/Modal'
import { NumberField } from '../../components/NumberField'
import { useFoods, repos } from '../../hooks/data'
import { MEAL_LABELS, scaleMacros, type MacroValues } from '../../lib/meals'

interface Props {
  date: DateKey
  category: MealCategory
  /** Si viene, se edita esa entrada; si no, se crea una nueva. */
  entry?: MealEntry
  onClose: () => void
}

interface Base {
  amount: number
  macros: MacroValues
}

const round1 = (n: number) => Math.round(n * 10) / 10

export function EntryDialog({ date, category, entry, onClose }: Props) {
  const editing = entry !== undefined
  const foods = useFoods()

  const [name, setName] = useState(entry?.name ?? '')
  const [unit, setUnit] = useState<AmountUnit>(entry?.unit ?? 'g')
  const [amount, setAmount] = useState(entry?.amount ?? 100)
  const [macros, setMacros] = useState<MacroValues>(
    entry ? { kcal: entry.kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat } : { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
  /** Referencia para reescalar al cambiar la cantidad. */
  const [base, setBase] = useState<Base | null>(
    entry ? { amount: entry.amount, macros: { kcal: entry.kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat } } : null,
  )
  const [foodId, setFoodId] = useState<string | undefined>(entry?.foodId)
  const [saveAsFood, setSaveAsFood] = useState(false)
  const [favorite, setFavorite] = useState(false)
  const [query, setQuery] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (foods ?? [])
      .filter((f) => q === '' || f.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.favorite) - Number(a.favorite) ||
          (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
          a.name.localeCompare(b.name),
      )
  }, [foods, query])

  const pickFood = (f: Food) => {
    const m = { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }
    setName(f.name)
    setUnit(f.unit)
    setAmount(f.baseAmount)
    setMacros(m)
    setBase({ amount: f.baseAmount, macros: m })
    setFoodId(f.id)
    setSaveAsFood(false)
  }

  const changeAmount = (a: number) => {
    setAmount(a)
    if (base && base.macros.kcal + base.macros.protein + base.macros.carbs + base.macros.fat > 0) {
      setMacros(scaleMacros(base.macros, base.amount, a))
    }
  }

  const changeMacro = (key: keyof MacroValues, v: number) => {
    const next = { ...macros, [key]: v }
    setMacros(next)
    setBase({ amount, macros: next })
  }

  const valid = name.trim() !== '' && amount > 0 && macros.kcal >= 0

  const save = async () => {
    const now = Date.now()
    let linkedFoodId = foodId
    if (saveAsFood && !editing) {
      const food: Food = {
        id: newId(),
        name: name.trim(),
        unit,
        baseAmount: amount,
        ...macros,
        favorite,
        lastUsedAt: now,
        createdAt: now,
      }
      await repos.foods.save(food)
      linkedFoodId = food.id
    } else if (linkedFoodId) {
      const f = await repos.foods.get(linkedFoodId)
      if (f) await repos.foods.save({ ...f, lastUsedAt: now })
    }
    const saved: MealEntry = {
      id: entry?.id ?? newId(),
      date,
      category,
      foodId: linkedFoodId,
      name: name.trim(),
      amount,
      unit,
      kcal: Math.round(macros.kcal),
      protein: round1(macros.protein),
      carbs: round1(macros.carbs),
      fat: round1(macros.fat),
      createdAt: entry?.createdAt ?? now,
    }
    await repos.meals.save(saved)
    onClose()
  }

  const remove = async () => {
    if (entry) await repos.meals.remove(entry.id)
    onClose()
  }

  const toggleFavorite = async (f: Food) => {
    await repos.foods.save({ ...f, favorite: !f.favorite })
  }

  return (
    <Modal title={`${editing ? 'Editar' : 'Añadir'} · ${MEAL_LABELS[category]}`} onClose={onClose}>
      <div className="space-y-4">
        {!editing && (
          <section aria-label="Tus alimentos" className="space-y-2">
            <label htmlFor="food-search" className="label">
              Tus alimentos
            </label>
            <input
              id="food-search"
              type="search"
              className="input"
              placeholder="Buscar en favoritos y recientes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {list.length === 0 ? (
              <p className="text-sm text-zinc-500">
                {(foods ?? []).length === 0
                  ? 'Aún no tienes alimentos guardados. Crea uno abajo y marca "Guardar como alimento".'
                  : 'Sin resultados.'}
              </p>
            ) : (
              <ul className="max-h-44 space-y-1 overflow-y-auto">
                {list.map((f) => (
                  <li key={f.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn btn-ghost flex-1 justify-between text-left"
                      onClick={() => pickFood(f)}
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 text-xs font-normal text-zinc-400">
                        {f.baseAmount}
                        {f.unit === 'g' ? ' g' : ' porc.'} · {f.kcal} kcal
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={f.favorite ? `Quitar ${f.name} de favoritos` : `Marcar ${f.name} como favorito`}
                      aria-pressed={f.favorite}
                      onClick={() => void toggleFavorite(f)}
                    >
                      {f.favorite ? '★' : '☆'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) void save()
          }}
        >
          <div>
            <label htmlFor="e-name" className="label">
              Alimento
            </label>
            <input
              id="e-name"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setFoodId(undefined)
              }}
              placeholder="Ej. Arroz cocido"
              autoFocus={editing}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="e-amount" label="Cantidad" value={amount} min={0.1} onChange={changeAmount} />
            <div>
              <label htmlFor="e-unit" className="label">
                Unidad
              </label>
              <select id="e-unit" className="input" value={unit} onChange={(e) => setUnit(e.target.value as AmountUnit)}>
                <option value="g">gramos</option>
                <option value="porcion">porción</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="e-kcal" label="Calorías" suffix="kcal" value={macros.kcal} min={0} onChange={(v) => changeMacro('kcal', v)} />
            <NumberField id="e-p" label="Proteína" suffix="g" value={macros.protein} min={0} onChange={(v) => changeMacro('protein', v)} />
            <NumberField id="e-c" label="Carbohidratos" suffix="g" value={macros.carbs} min={0} onChange={(v) => changeMacro('carbs', v)} />
            <NumberField id="e-f" label="Grasa" suffix="g" value={macros.fat} min={0} onChange={(v) => changeMacro('fat', v)} />
          </div>

          {!editing && !foodId && (
            <div className="space-y-1">
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5 accent-emerald-500" checked={saveAsFood} onChange={(e) => setSaveAsFood(e.target.checked)} />
                Guardar como alimento reutilizable
              </label>
              {saveAsFood && (
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5 accent-emerald-500" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
                  Marcar como favorito
                </label>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            {editing &&
              (confirmDelete ? (
                <button type="button" className="btn btn-danger" onClick={() => void remove()}>
                  ¿Seguro? Eliminar
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirmDelete(true)}>
                  Eliminar
                </button>
              ))}
            <button type="submit" className="btn btn-primary ml-auto flex-1 sm:flex-none" disabled={!valid}>
              {editing ? 'Guardar' : 'Añadir'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  )
}
