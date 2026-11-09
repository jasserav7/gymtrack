import { useEffect, useState } from 'react'
import { onNotificationError, scheduleTestNotification } from '../../platform/notify'
import { useNotifyStatus } from '../../hooks/useNotifyStatus'

/** Estado del permiso de notificaciones, con el botón para pedirlo y ayuda si no llegan los avisos. */
export function NotificationPermission() {
  const { status, request } = useNotifyStatus()
  const [testMsg, setTestMsg] = useState<string | null>(null)

  useEffect(() => onNotificationError((reason) => setTestMsg(`El sistema rechazó la notificación: ${reason}`)), [])

  const sendTest = async () => {
    const r = await scheduleTestNotification(8000)
    setTestMsg(r.ok ? 'Enviada en 8 segundos. Bloquea la pantalla o sal de la app ahora.' : r.reason)
  }

  return (
    <div className="space-y-2 rounded-lg bg-zinc-950 p-3 text-sm">
      {status === 'unsupported' && <p className="text-zinc-400">Este navegador no admite notificaciones.</p>}

      {status === 'granted' && (
        <p role="status" className="text-emerald-400">
          Notificaciones permitidas ✓
        </p>
      )}

      {status === 'granted' && (
        <div className="space-y-1">
          <button type="button" className="btn" onClick={() => void sendTest()}>
            Probar notificación
          </button>
          {testMsg && (
            <p role="status" className="text-zinc-300">
              {testMsg}
            </p>
          )}
        </div>
      )}

      {status === 'default' && (
        <>
          <p className="text-zinc-300">
            Para avisarte con la app en segundo plano o el teléfono bloqueado, GymTrack necesita tu permiso.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => void request()}>
            Permitir notificaciones
          </button>
        </>
      )}

      {status === 'denied' && (
        <p role="alert" className="text-amber-300">
          Las notificaciones están bloqueadas. Actívalas en los ajustes del teléfono: Ajustes → Apps → GymTrack → Notificaciones.
        </p>
      )}

      {status !== 'unsupported' && (
        <details className="text-zinc-400">
          <summary className="cursor-pointer py-1 font-medium text-zinc-300">¿No llega el aviso con la pantalla apagada?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              En Android, la app puede ser detenida por el ahorro de batería. En Xiaomi/MIUI: Ajustes → Apps → Administrar apps →
              GymTrack → Ahorro de batería → <strong>Sin restricciones</strong>, y activa <strong>Inicio automático</strong>.
            </li>
            <li>En Notificaciones → GymTrack, activa el sonido, la vibración y «Mostrar en pantalla de bloqueo».</li>
            <li>No cierres GymTrack deslizándola desde las apps recientes mientras descansas.</li>
          </ul>
        </details>
      )}
    </div>
  )
}
