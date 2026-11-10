import { useAppUpdate } from '../hooks/useAppUpdate'

/** «Hay una versión nueva»: se actualiza con un toque, cuando el usuario quiere (no a mitad de una serie). */
export function UpdateBanner() {
  const { available, update, dismiss } = useAppUpdate()
  if (!available) return null

  return (
    <aside
      role="status"
      className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-emerald-500/40 bg-zinc-900 p-3 shadow-lg shadow-black/50"
    >
      <p className="min-w-0 flex-1 text-sm text-zinc-200">
        <strong className="text-emerald-300">Hay una versión nueva.</strong> Actualiza para tener las últimas mejoras. Tu entrenamiento en curso se conserva.
      </p>
      <div className="flex shrink-0 flex-col gap-1">
        <button type="button" className="btn btn-primary" onClick={update}>
          Actualizar
        </button>
        <button type="button" className="btn btn-ghost" onClick={dismiss}>
          Luego
        </button>
      </div>
    </aside>
  )
}
