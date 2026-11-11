import { describe, expect, it } from 'vitest'
import { GENERIC_FOODS } from '../data/genericFoods'
import { parseOffProducts } from '../data/openFoodFacts'
import { normalize, searchGeneric } from './foodSearch'

describe('base de alimentos genéricos', () => {
  it('tiene ids únicos y al menos 100 alimentos', () => {
    expect(GENERIC_FOODS.length).toBeGreaterThanOrEqual(100)
    expect(new Set(GENERIC_FOODS.map((f) => f.id)).size).toBe(GENERIC_FOODS.length)
  })

  it('las calorías cuadran con los macros (Atwater, tolerancia 20 %) salvo alcohol', () => {
    const exempt = ['Cerveza', 'Vino tinto']
    for (const f of GENERIC_FOODS) {
      if (exempt.includes(f.name)) continue
      const calc = 4 * f.protein + 4 * f.carbs + 9 * f.fat
      // Los alimentos muy fibrosos (limón, verduras) tienen menos kcal de las que dan sus carbos totales.
      const tolerance = Math.max(18, f.kcal * 0.2)
      expect(Math.abs(f.kcal - calc), `${f.name}: ${f.kcal} kcal vs ${calc.toFixed(0)} por macros`).toBeLessThanOrEqual(tolerance)
    }
  })

  it('los valores son plausibles', () => {
    for (const f of GENERIC_FOODS) {
      expect(f.kcal).toBeGreaterThanOrEqual(0)
      expect(f.kcal).toBeLessThanOrEqual(900)
      expect(f.protein + f.carbs + f.fat).toBeLessThanOrEqual(100.5)
      if (f.portionG !== undefined) expect(f.portionLabel).toBeTruthy()
    }
  })
})

describe('búsqueda sin conexión', () => {
  it('normalize quita tildes y signos', () => {
    expect(normalize('  Plátano, MADURO! ')).toBe('platano maduro')
  })

  it('"arroz" devuelve arroz cocido primero (el caso de la captura)', () => {
    const r = searchGeneric('arroz')
    expect(r[0]!.name).toBe('Arroz blanco cocido')
    expect(r[0]!.per100).toEqual({ kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3 })
    expect(r.every((x) => /arroz/i.test(x.name))).toBe(true)
  })

  it('ignora tildes, mayúsculas y plurales', () => {
    // "plátano" es banana en unos países y plátano macho en otros: salen ambos.
    const platano = searchGeneric('PLATANO').map((x) => x.name)
    expect(platano).toContain('Banano')
    expect(platano).toContain('Plátano macho crudo')
    expect(searchGeneric('huevos').map((x) => x.name)).toContain('Huevo cocido (duro)')
    expect(searchGeneric('brocoli')[0]!.name).toMatch(/Brócoli/)
  })

  it('encuentra por regionalismos', () => {
    expect(searchGeneric('palta')[0]!.name).toBe('Aguacate')
    expect(searchGeneric('frutilla')[0]!.name).toBe('Fresas')
    expect(searchGeneric('poroto').some((x) => /Frijoles/.test(x.name))).toBe(true)
  })

  it('varias palabras deben coincidir todas', () => {
    const r = searchGeneric('pechuga pollo')
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((x) => /pechuga/i.test(x.name))).toBe(true)
    expect(searchGeneric('arroz zzz')).toEqual([])
  })

  it('consulta vacía = sin resultados; respeta el límite', () => {
    expect(searchGeneric('   ')).toEqual([])
    expect(searchGeneric('a', 3).length).toBeLessThanOrEqual(3)
  })

  it('incluye la porción habitual', () => {
    expect(searchGeneric('huevo cocido')[0]!.portion).toEqual({ grams: 50, label: '1 huevo' })
  })
})

describe('parseOffProducts', () => {
  const sample = {
    products: [
      {
        code: '111',
        product_name: 'Tortitas de arroz',
        brands: 'Hacendado, MERCADONA',
        nutriments: { 'energy-kcal_100g': 363, proteins_100g: 8.5, carbohydrates_100g: 75, fat_100g: 2.8 },
        serving_quantity: 31,
        serving_size: '1 portion (31 g)',
      },
      { code: '222', product_name: 'Sin nutrientes', nutriments: {} },
      { code: '333', product_name: '', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } },
      // kcal desde kJ y valores como texto
      { code: '444', product_name: 'Galletas', product_name_es: 'Galletas María', nutriments: { energy_100g: '1674', proteins_100g: '7', carbohydrates_100g: '72', fat_100g: '10' } },
      // dato imposible
      { code: '555', product_name: 'Error', nutriments: { 'energy-kcal_100g': 5000, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } },
      // duplicado
      { code: '666', product_name: 'Tortitas de arroz', brands: 'Hacendado', nutriments: { 'energy-kcal_100g': 363, proteins_100g: 8.5, carbohydrates_100g: 75, fat_100g: 2.8 } },
    ],
  }

  it('convierte, descarta datos incompletos o imposibles y quita duplicados', () => {
    const r = parseOffProducts(sample)
    expect(r.map((x) => x.name)).toEqual(['Tortitas de arroz', 'Galletas María'])
    expect(r[0]).toMatchObject({ source: 'off', brand: 'Hacendado', per100: { kcal: 363, protein: 8.5, carbs: 75, fat: 2.8 }, portion: { grams: 31, label: '1 portion (31 g)' } })
    expect(r[1]!.per100.kcal).toBe(400) // 1674 kJ / 4.184
  })

  it('respuestas raras no rompen', () => {
    expect(parseOffProducts(null)).toEqual([])
    expect(parseOffProducts({})).toEqual([])
    expect(parseOffProducts({ products: 'x' })).toEqual([])
  })
})

describe('alimentos de Colombia y suplementos', () => {
  const first = (q: string) => searchGeneric(q, 3).map((f) => f.name)
  it('encuentra los fritos y lácteos de la costa', () => {
    expect(first('arepa de huevo')[0]).toBe('Arepa de huevo (frita)')
    expect(first('carimañola')[0]).toBe('Carimañola (frita)')
    expect(first('patacon')[0]).toMatch(/Patacón/)
    expect(first('suero colechera')[0]).toMatch(/Suero costeño/)
    expect(first('klarens').length).toBeGreaterThan(0)
  })
  it('«suero» encuentra tanto el suero costeño como la whey', () => {
    const names = searchGeneric('suero', 8).map((f) => f.name).join('|')
    expect(names).toMatch(/Suero costeño/)
    expect(names).toMatch(/whey/i)
  })
})
