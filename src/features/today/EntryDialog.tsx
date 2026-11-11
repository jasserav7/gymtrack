import { useState } from 'react'
import { newId } from '../../data/defaults'
import type { AmountUnit, DateKey, Food, MealCategory, MealEntry } from '../../data/types'
import { Modal } from '../../components/Modal'
import { NumberField } from '../../components/NumberField'
import { useFoods, repos } from '../../hooks/data'
import type { FoodSuggestion } from '../../lib/foodSearch'
import { MEAL_LABELS, scaleMacros, type MacroValues } from '../../lib/meals'
import { BarcodeScanner } from './BarcodeScanner'
import { FoodPicker } from './FoodPicker'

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

const SOURCE_LABEL = { generic: 'base de alimentos (aproximado)', off: 'Open Food Facts', usda: 'USDA FoodData Central' } as const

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
  const [confirmDelete, setConfirmDelete] = useState(false)
  /** Ya se eligió una sugerencia: se ocultan las opciones hasta que se vuelva a editar el nombre. */
  const [picked, setPicked] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [portion, setPortion] = useState<{ grams: number; label: string } | null>(null)
  const [scanning, setScanning] = useState(false)

  const pickFood = (f: Food) => {
    const m = { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }
    setName(f.name)
    setUnit(f.unit)
    setAmount(f.baseAmount)
    setMacros(m)
    setBase({ amount: f.baseAmount, macros: m })
    setFoodId(f.id)
    setSaveAsFood(false)
    setPicked(true)
    setNote(null)
    setPortion(null)
  }

  /** Alimento de la base genérica o de Open Food Facts: valores por 100 g, con la porción habitual como cantidad inicial. */
  const pickSuggestion = (sg: FoodSuggestion) => {
    const grams = sg.portion?.grams ?? 100
    setName(sg.brand ? `${sg.name} (${sg.brand})` : sg.name)
    setUnit('g')
    setAmount(grams)
    setMacros(scaleMacros(sg.per100, 100, grams))
    setBase({ amount: 100, macros: sg.per100 })
    setFoodId(undefined)
    setSaveAsFood(false)
    setPicked(true)
    setScanning(false)
    setPortion(sg.portion ?? null)
    setNote(
      `Valores por 100 g: ${sg.per100.kcal} kcal · P ${sg.per100.protein} · C ${sg.per100.carbs} · G ${sg.per100.fat}. Fuente: ${SOURCE_LABEL[sg.source]}.`,
    )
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

  return (
    <Modal title={`${editing ? 'Editar' : 'Añadir'} · ${MEAL_LABELS[category]}`} onClose={onClose}>
      <div className="space-y-4">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) void save()
          }}
        >
          <div>
            <label htmlFor="e-name" className="label">
              {editing ? 'Alimento' : 'Buscar o escribir alimento'}
            </label>
            <input
              id="e-name"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setFoodId(undefined)
                setPicked(false)
                setNote(null)
                setPortion(null)
              }}
              placeholder="Escribe para buscar: arroz, pollo, banano…"
              autoComplete="off"
              autoFocus
            />
            {!editing && !scanning && (
              <button type="button" className="btn mt-2 w-full" onClick={() => setScanning(true)}>
                Escanear código de barras
              </button>
            )}
            {!editing && scanning && (
              <div className="mt-2">
                <BarcodeScanner
                  onFound={pickSuggestion}
                  onCancel={() => setScanning(false)}
                  onManual={(n) => {
                    if (n) setName(n)
                    setFoodId(undefined)
                    setScanning(false)
                    setPicked(true)
                    setNote('Escribe los valores que dice la etiqueta del producto.')
                  }}
                />
              </div>
            )}
            {!editing && !picked && !scanning && (
              <FoodPicker query={name} foods={foods} onPickSaved={pickFood} onPickSuggestion={pickSuggestion}
                onManual={(n) => {
                  setName(n)
                  setFoodId(undefined)
                  setPicked(true)
                  setNote('Escribe los valores que dice la etiqueta o la tabla nutricional del producto.')
                }}
              />
            )}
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
          {(portion || note) && (
            <div className="space-y-2">
              {portion && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Cantidades rápidas">
                  <button type="button" className="btn" onClick={() => changeAmount(100)}>
                    100 g
                  </button>
                  <button type="button" className="btn" onClick={() => changeAmount(portion.grams)}>
                    {portion.label} ({portion.grams} g)
                  </button>
                </div>
              )}
              {note && <p className="text-xs text-zinc-400">{note}</p>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="e-kcal" label="Calorías" suffix="kcal" value={macros.kcal} min={0} onChange={(v) => changeMacro('kcal', v)} />
            <NumberField id="e-p" label="Proteína" suffix="g" value={macros.protein} min={0} onChange={(v) => changeMacro('protein', v)} />
            <NumberField id="e-c" label="Carbohidratos" suffix="g" value={macros.carbs} min={0} onChange={(v) => changeMacro('carbs', v)} />
            <NumberField id="e-f" label="Grasa" suffix="g" value={macros.fat} min={0} onChange={(v) => changeMacro('fat', v)} />
          </div>

          {name.trim() !== '' && macros.kcal === 0 && (
            <p role="status" className="rounded-lg bg-amber-950 p-2 text-sm text-amber-200">
              Las calorías están en 0. Elige un alimento de la lista de arriba o escribe sus valores.
            </p>
          )}

          {!editing && !foodId && (
            <div className="space-y-1">
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5 shrink-0 accent-emerald-500" checked={saveAsFood} onChange={(e) => setSaveAsFood(e.target.checked)} />
                Guardar como alimento reutilizable
              </label>
              {saveAsFood && (
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5 shrink-0 accent-emerald-500" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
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
