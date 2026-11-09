import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { ComingSoon } from './features/placeholder/ComingSoon'
import { OnboardingPage, SettingsPage } from './features/settings/SettingsPage'
import { TodayPage } from './features/today/TodayPage'
import { useSettings } from './hooks/data'

export default function App() {
  const settings = useSettings()

  // Cargando ajustes desde IndexedDB.
  if (settings === undefined) return null
  // Primera vez: onboarding hasta guardar los ajustes.
  if (settings === null || !settings.onboarded) return <OnboardingPage />

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<TodayPage />} />
          <Route path="entrenamiento" element={<ComingSoon title="Entrenamiento" phase={3} />} />
          <Route path="progreso" element={<ComingSoon title="Progreso" phase={4} />} />
          <Route path="ajustes" element={<SettingsPage />} />
          <Route path="*" element={<TodayPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
