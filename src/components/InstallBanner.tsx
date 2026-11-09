import { useInstall } from '../hooks/useInstall'

/**
 * Banner de instalación. `persistent` = versión fija para Ajustes (ignora que se haya descartado el banner).
 * Android/PC: botón que lanza el diálogo nativo. iOS: instrucciones "Añadir a pantalla de inicio".
 */
export function InstallBanner({ persistent = false }: { persistent?: boolean }) {
  const install = useInstall()
  const visible = (install.canPrompt || install.showIOSHelp) && (persistent || !install.dismissed)
  if (!visible) return null

  return (
    <aside
      className="relative mb-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4"
      aria-label="Instalar GymTrack"
    >
      {!persistent && (
        <button
          type="button"
          className="btn btn-ghost absolute right-1 top-1"
          aria-label="Descartar"
          onClick={install.dismiss}
        >
          ✕
        </button>
      )}
      <h2 className="pr-10 font-semibold text-emerald-300">Instala GymTrack en tu dispositivo</h2>
      {install.canPrompt ? (
        <>
          <p className="mt-1 text-sm text-zinc-300">
            Ábrela como una app, a pantalla completa y funcionando sin conexión.
          </p>
          <button type="button" className="btn btn-primary mt-3" onClick={() => void install.promptInstall()}>
            Instalar
          </button>
        </>
      ) : install.iosSafari ? (
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-zinc-300">
          <li>
            Toca el botón <strong>Compartir</strong> <span aria-hidden="true">(cuadro con flecha hacia arriba)</span> de Safari.
          </li>
          <li>
            Elige <strong>Añadir a pantalla de inicio</strong>.
          </li>
          <li>
            Pulsa <strong>Añadir</strong> y abre GymTrack desde el nuevo icono.
          </li>
        </ol>
      ) : (
        <p className="mt-1 text-sm text-zinc-300">
          Abre esta página en <strong>Safari</strong>, toca <strong>Compartir</strong> y elige{' '}
          <strong>Añadir a pantalla de inicio</strong>.
        </p>
      )}
    </aside>
  )
}
