import { create } from 'zustand'
import { todayKey } from '../lib/dates'

interface UiState {
  /** Día que se está viendo en la pantalla Hoy. */
  selectedDate: string
  setSelectedDate: (date: string) => void
}

export const useUi = create<UiState>((set) => ({
  selectedDate: todayKey(),
  setSelectedDate: (selectedDate) => set({ selectedDate }),
}))
