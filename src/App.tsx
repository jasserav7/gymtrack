import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { ProgressPage } from './features/progress/ProgressPage'
import { HistoryPage } from './features/training/HistoryPage'
import { SessionPage } from './features/training/SessionPage'
import { TrainingPage } from './features/training/TrainingPage'
import { ExercisesPage, RoutineEditorPage } from './features/training/TrainingRoutes'
import { OnboardingPage, SettingsPage } from './features/settings/SettingsPage'
import { TodayPage } from './features/today/TodayPage'
import { ensureSeed } from './data/seed'
import { repos, useSettings } from './hooks/data'

export default function App() {
  const settings = useSettings()
  const onboarded = settings?.onboarded === true

  // Tras el onboarding: carga el catálogo de ejercicios y tus rutinas Upper/Lower (idempotente).
  useEffect(() => {
    if (onboarded) void ensureSeed(repos)
  }, [onboarded])

  // Cargando ajustes desde IndexedDB.
  if (settings === undefined) return null
  // Primera vez: onboarding hasta guardar los ajustes.
  if (settings === null || !settings.onboarded) return <OnboardingPage />

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<TodayPage />} />
          <Route path="entrenamiento" element={<TrainingPage />} />
          <Route path="entrenamiento/ejercicios" element={<ExercisesPage />} />
          <Route path="entrenamiento/rutina/:id" element={<RoutineEditorPage />} />
          <Route path="entrenamiento/sesion" element={<SessionPage />} />
          <Route path="entrenamiento/historial" element={<HistoryPage />} />
          <Route path="progreso" element={<ProgressPage />} />
          <Route path="ajustes" element={<SettingsPage />} />
          <Route path="*" element={<TodayPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
