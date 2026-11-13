import type { ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { InstallBanner } from './InstallBanner'
import { RestTimerBar } from './RestTimerBar'
import { UpdateBanner } from './UpdateBanner'
import { VerifyEmailBanner } from './VerifyEmailBanner'

const ICONS: Record<string, ReactNode> = {
  hoy: <path d="M12 3v2m0 14v2M3 12h2m14 0h2M12 8a4 4 0 100 8 4 4 0 000-8z" />,
  entreno: <path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" />,
  progreso: <path d="M3 17l5-5 4 4 8-9M15 7h5v5" />,
  ajustes: (
    <path d="M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2l.4 2.7h4l.4-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" />
  ),
}

const LINKS = [
  { to: '/', label: 'Hoy', icon: 'hoy' },
  { to: '/entrenamiento', label: 'Entreno', icon: 'entreno' },
  { to: '/progreso', label: 'Progreso', icon: 'progreso' },
  { to: '/ajustes', label: 'Ajustes', icon: 'ajustes' },
] as const

function Icon({ name }: { name: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-100'

/** Barra lateral en escritorio (≥ md), navegación inferior en móvil. */
export function AppShell() {
  // Durante el entrenamiento activo (móvil) se oculta la navegación inferior, como Hevy.
  const { pathname } = useLocation()
  const inSession = pathname === '/entrenamiento/sesion'
  // Ancho de página según la pantalla: la sesión es estrecha (como en el móvil), Ajustes necesita más aire.
  const maxWidth = inSession ? 'max-w-2xl' : pathname === '/ajustes' ? 'max-w-5xl' : 'max-w-4xl'
  return (
    <div className="min-h-dvh md:flex">
      {/* Tamaño fijo (alto de pantalla) y pegada arriba: así su caja es idéntica en todas las rutas y la
          transición entre pantallas no la deforma (antes se estiraba a la altura de cada página). */}
      <aside className="vt-sidebar hidden h-dvh w-56 shrink-0 self-start overflow-y-auto border-r border-zinc-800 p-4 md:sticky md:top-0 md:block">
        <Link
          to="/"
          viewTransition
          className="mb-6 -mx-1 block rounded-lg px-1 text-xl font-bold text-emerald-400 transition-colors duration-200 hover:text-emerald-300"
        >
          GymTrack
        </Link>
        <nav aria-label="Principal" className="flex flex-col gap-1">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/'}
              viewTransition
              className={(s) =>
                `flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium transition-colors duration-200 ${linkClass(s)} ${s.isActive ? 'bg-zinc-900' : 'hover:bg-zinc-900/60'}`
              }
            >
              <Icon name={l.icon} />
              {l.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className={`mx-auto w-full min-w-0 ${maxWidth} flex-1 p-4 pb-44 md:p-6 md:pb-28`}>
        <VerifyEmailBanner />
        <InstallBanner />
        <Outlet />
      </main>

      <UpdateBanner />
      <RestTimerBar navHidden={inSession} />

      <nav
        aria-label="Principal"
        className={`vt-bottom-nav fixed inset-x-0 bottom-0 z-10 border-t border-zinc-800 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden ${inSession ? 'hidden' : 'flex'}`}
      >
        {LINKS.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.to === '/'}
            viewTransition
            className={(s) =>
              `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors duration-200 ${linkClass(s)}`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-7 w-14 items-center justify-center rounded-full transition-colors duration-300 ${isActive ? 'bg-emerald-500/15' : ''}`}
                >
                  <Icon name={l.icon} />
                </span>
                {l.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
