import { describe, expect, it } from 'vitest'
import { EXERCISE_CATALOG } from './exerciseCatalog'
import { EXERCISE_IMAGE_MAP, EXERCISE_IMAGES_BASE, exerciseImageUrls } from './exerciseImages'
import { seedTemplates } from './seed'

describe('fotos de ejercicios', () => {
  it('cada ejercicio con foto existe en el catálogo', () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id))
    for (const id of Object.keys(EXERCISE_IMAGE_MAP)) expect(ids.has(id), `${id} no está en el catálogo`).toBe(true)
  })

  it('al menos 100 ejercicios tienen foto', () => {
    expect(Object.keys(EXERCISE_IMAGE_MAP).length).toBeGreaterThanOrEqual(100)
  })

  it('todos los ejercicios de tus rutinas Upper y Lower tienen foto', () => {
    for (const t of seedTemplates(0)) {
      for (const row of t.exercises) {
        expect(exerciseImageUrls(row.exerciseId), `sin foto: ${row.exerciseId}`).not.toBeNull()
      }
    }
  })

  it('las URLs apuntan a la versión fijada del CDN y cubren inicio y fin', () => {
    const urls = exerciseImageUrls('bench-press-smith-machine')
    expect(urls).toEqual([
      `${EXERCISE_IMAGES_BASE}/Smith_Machine_Bench_Press/0.jpg`,
      `${EXERCISE_IMAGES_BASE}/Smith_Machine_Bench_Press/1.jpg`,
    ])
    expect(EXERCISE_IMAGES_BASE).toMatch(/@[0-9a-f]{40}\/exercises$/)
  })

  it('ejercicios sin equivalente o propios no tienen foto', () => {
    expect(exerciseImageUrls('burpee')).toBeNull()
    expect(exerciseImageUrls('id-de-ejercicio-propio')).toBeNull()
  })
})
