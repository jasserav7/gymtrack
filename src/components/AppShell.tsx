import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { InstallBanner } from './InstallBanner'
import { RestTimerBar } from './RestTimerBar'
import { UpdateBanner } from './UpdateBanner'
import { VerifyEmailBanner } from './VerifyEmailBanner'

const ICONS: Record<string, ReactNode> = {
  // Tenedor y cuchillo: comidas.
  hoy: <path d="M7 3v7M4.5 3v5a2.5 2.5 0 005 0V3M7 10.5V21M18 21V3c-2.6 1.4-4 4-4 7.5h4" />,
  // Mancuerna: entrenamiento.
  entreno: <path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" />,
  progreso: <path d="M3 17l5-5 4 4 8-9M15 7h5v5" />,
  ajustes: (
    <path d="M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2l.4 2.7h4l.4-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" />
  ),
}

/** Cada sección tiene su color: comidas verde, entrenamiento dorado, progreso terracota, ajustes violeta. */
const LINKS = [
  { to: '/', label: 'Comidas', icon: 'hoy', tone: '#8fae7b' },
  { to: '/entrenamiento', label: 'Entreno', icon: 'entreno', tone: '#c9a36b' },
  { to: '/progreso', label: 'Progreso', icon: 'progreso', tone: '#d27f5f' },
  { to: '/ajustes', label: 'Ajustes', icon: 'ajustes', tone: '#a99ee0' },
] as const

type Section = 'food' | 'train' | 'progress' | 'settings' | 'gold'

/** Color de acento de la pantalla (variables `--sec-*` de `index.css`, que se leen desde `<html data-section>`). */
function sectionFor(pathname: string): Section {
  if (pathname === '/') return 'food'
  if (pathname.startsWith('/entrenamiento')) return 'train'
  if (pathname.startsWith('/progreso')) return 'progress'
  if (pathname.startsWith('/ajustes')) return 'settings'
  return 'gold'
}

function Icon({ name }: { name: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

/** Paso del disco deslizante: ancho del botón (3rem) + hueco (0.25rem). */
const NAV_STEP_REM = 3.25

/** Barra lateral en escritorio (≥ md), navegación inferior flotante en móvil. */
export function AppShell() {
  // Durante el entrenamiento activo (móvil) se oculta la navegación inferior, como Hevy.
  const { pathname } = useLocation()
  const inSession = pathname === '/entrenamiento/sesion'
  const section = sectionFor(pathname)
  useLayoutEffect(() => {
    document.documentElement.dataset.section = section
    return () => {
      delete document.documentElement.dataset.section
    }
  }, [section])
  const activeIndex = LINKS.findIndex((l) => (l.to === '/' ? pathname === '/' : pathname.startsWith(l.to)))
  const activeTone = LINKS[activeIndex]?.tone ?? '#c9a36b'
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
          className="mb-8 -mx-1 block rounded-lg px-1 pt-1 font-display text-lg font-medium uppercase tracking-[0.22em] text-emerald-400 transition-colors duration-300 hover:text-emerald-300"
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
              style={({ isActive }) => (isActive ? { color: l.tone } : undefined)}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium transition-colors duration-200 ${isActive ? 'bg-zinc-900' : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-100'}`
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

      {/* Píldora flotante de vidrio, solo con iconos (cada uno con su color); un disco se desliza hasta la sección activa. */}
      <nav
        aria-label="Principal"
        className={`vt-bottom-nav pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 justify-center md:hidden ${inSession ? 'hidden' : 'flex'}`}
      >
        <div className="nav-pill pointer-events-auto relative flex gap-1 rounded-full p-2">
          <span
            aria-hidden="true"
            className="nav-thumb absolute left-2 top-2 size-12 rounded-full"
            style={{
              transform: `translateX(${Math.max(activeIndex, 0) * NAV_STEP_REM}rem)`,
              opacity: activeIndex < 0 ? 0 : 1,
              backgroundColor: `color-mix(in oklab, ${activeTone} 20%, transparent)`,
              boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${activeTone} 55%, transparent)`,
            }}
          />
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/'}
              viewTransition
              title={l.label}
              style={({ isActive }) => (isActive ? { color: l.tone } : undefined)}
              className={({ isActive }) =>
                `nav-item relative flex size-12 items-center justify-center rounded-full ${isActive ? '' : 'text-zinc-400'}`
              }
            >
              <Icon name={l.icon} />
              <span className="sr-only">{l.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
