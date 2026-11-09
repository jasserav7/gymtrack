import { DEFAULT_FACTORS, DEFAULT_WEEK_MAP } from '../lib/nutrition'
import type { Settings } from './types'

/** Ajustes iniciales (datos de ejemplo del usuario). Se editan en Onboarding/Ajustes. */
export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  onboarded: false,
  weightKg: 70,
  heightCm: 175,
  age: 25,
  sex: 'male',
  proteinPerKg: 1.7,
  fatPerKg: 1.0,
  deficit: 150,
  goal: 'recomp',
  goalKcal: 150,
  factors: { ...DEFAULT_FACTORS },
  weekMap: DEFAULT_WEEK_MAP,
  timerSound: true,
  timerSoundStyle: 'ding',
  timerVibration: true,
  timerNotification: true,
}

export function newId(): string {
  return crypto.randomUUID()
}
