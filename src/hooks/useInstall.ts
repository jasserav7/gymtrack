import { useCallback, useEffect, useState } from 'react'
import { isIOSDevice, isIOSSafari } from '../lib/platform'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'gymtrack:install-dismissed'
const DISMISS_DAYS = 14

function readDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000
  } catch {
    return false
  }
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

export interface InstallState {
  /** Android/PC: el navegador ofrece instalar y se puede lanzar el diálogo nativo. */
  canPrompt: boolean
  /** iOS fuera de la app instalada: hay que mostrar instrucciones manuales. */
  showIOSHelp: boolean
  iosSafari: boolean
  installed: boolean
  dismissed: boolean
  promptInstall: () => Promise<void>
  dismiss: () => void
}

/** Estado de instalación de la PWA: prompt nativo (Android/PC) o instrucciones (iOS). */
export function useInstall(): InstallState {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(() => isStandalone())
  const [dismissed, setDismissed] = useState(() => readDismissed())

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault() // evita la mini-barra automática; se ofrece desde nuestro banner
      setEvent(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setEvent(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const promptInstall = useCallback(async () => {
    if (!event) return
    await event.prompt()
    const { outcome } = await event.userChoice
    setEvent(null) // el evento solo se puede usar una vez
    if (outcome === 'accepted') setInstalled(true)
  }, [event])

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      /* sin almacenamiento: se oculta solo en esta sesión */
    }
    setDismissed(true)
  }, [])

  const ios = isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)

  return {
    canPrompt: event !== null && !installed,
    showIOSHelp: ios && !installed,
    iosSafari: isIOSSafari(navigator.userAgent),
    installed,
    dismissed,
    promptInstall,
    dismiss,
  }
}
