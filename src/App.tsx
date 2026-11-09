import { useEffect } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { ProgressPage } from './features/progress/ProgressPage'
import { HistoryPage } from './features/training/HistoryPage'
import { RoutineDetailPage } from './features/training/RoutineDetail'
import { SessionPage } from './features/training/SessionPage'
import { TrainingPage } from './features/training/TrainingPage'
import { ExercisesPage, RoutineEditorPage } from './features/training/TrainingRoutes'
import { OnboardingPage, SettingsPage } from './features/settings/SettingsPage'
import { TodayPage } from './features/today/TodayPage'
import { ensureSeed, shouldSeedRoutines } from './data/seed'
import { useAuth } from './auth/AuthContext'
import { repos, useSettings } from './hooks/data'

/**
 * Router de datos (no <BrowserRouter>): es el único que ejecuta las transiciones entre pantallas
 * (View Transitions) cuando un enlace o navigate() lleva `viewTransition`.
 */
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <TodayPage /> },
      { path: 'entrenamiento', element: <TrainingPage /> },
      { path: 'entrenamiento/ejercicios', element: <ExercisesPage /> },
      { path: 'entrenamiento/rutina/:id', element: <RoutineEditorPage /> },
      { path: 'entrenamiento/rutina/:id/detalle', element: <RoutineDetailPage /> },
      { path: 'entrenamiento/sesion', element: <SessionPage /> },
      { path: 'entrenamiento/historial', element: <HistoryPage /> },
      { path: 'progreso', element: <ProgressPage /> },
      { path: 'ajustes', element: <SettingsPage /> },
      { path: '*', element: <TodayPage /> },
    ],
  },
])

export default function App() {
  const settings = useSettings()
  const { user } = useAuth()
  const seedRoutines = shouldSeedRoutines(user?.email)
  const onboarded = settings?.onboarded === true

  // Tras el onboarding: carga el catálogo de ejercicios y tus rutinas Upper/Lower (idempotente).
  useEffect(() => {
    if (onboarded) void ensureSeed(repos, { routines: seedRoutines })
  }, [onboarded, seedRoutines])

  // Cargando ajustes desde IndexedDB.
  if (settings === undefined) return null
  // Primera vez: onboarding hasta guardar los ajustes.
  if (settings === null || !settings.onboarded) return <OnboardingPage />

  return <RouterProvider router={router} />
}
