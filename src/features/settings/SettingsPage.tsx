import { InstallBanner } from '../../components/InstallBanner'
import { DEFAULT_SETTINGS } from '../../data/defaults'
import { useSettings } from '../../hooks/data'
import { AccountSection } from './AccountSection'
import { DataSection } from './DataSection'
import { SettingsForm } from './SettingsForm'

export function SettingsPage() {
  const settings = useSettings()
  if (settings === undefined) return null
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Ajustes</h1>
      <SettingsForm initial={settings ?? DEFAULT_SETTINGS} mode="settings" />
      <div className="mt-4 space-y-4">
        <AccountSection />
        <DataSection />
        <InstallBanner persistent />
      </div>
    </div>
  )
}

export function OnboardingPage() {
  return (
    <main className="mx-auto max-w-5xl p-4 md:p-6">
      <h1 className="text-3xl font-bold text-emerald-400">Bienvenido a GymTrack</h1>
      <p className="mb-4 mt-1 text-zinc-400">
        Cuéntanos tus datos para calcular tus metas. Todo se puede cambiar después en Ajustes.
      </p>
      <SettingsForm initial={{ ...DEFAULT_SETTINGS, weightKg: NaN, heightCm: NaN, age: NaN }} mode="onboarding" />
    </main>
  )
}
