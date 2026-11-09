import { useRef, useState } from 'react'
import { backupFilename, parseBackup, summarizeBackup, type Backup } from '../../data/backup'
import { repos } from '../../hooks/data'
import { downloadText } from '../../platform/download'

/** Copia de seguridad: exportar todo a JSON e importar reemplazando los datos actuales. */
export function DataSection() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, setPending] = useState<{ backup: Backup; name: string } | null>(null)

  const doExport = async () => {
    const backup = await repos.data.exportAll()
    downloadText(backupFilename(new Date()), JSON.stringify(backup, null, 2))
    const total = Object.values(backup.data).reduce((n, rows) => n + rows.length, 0)
    setMessage({ kind: 'ok', text: `Copia exportada (${total} registros).` })
  }

  const onFile = async (file: File | undefined) => {
    setMessage(null)
    setPending(null)
    if (!file) return
    const result = parseBackup(await file.text())
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error })
    } else {
      setPending({ backup: result.backup, name: file.name })
    }
    if (fileRef.current) fileRef.current.value = '' // permite volver a elegir el mismo archivo
  }

  const doImport = async () => {
    if (!pending) return
    await repos.data.importAll(pending.backup)
    setPending(null)
    setMessage({ kind: 'ok', text: 'Copia importada. Tus datos fueron reemplazados.' })
  }

  return (
    <section className="card space-y-3" aria-labelledby="data-h">
      <h2 id="data-h" className="font-semibold">
        Copia de seguridad
      </h2>
      <p className="text-sm text-zinc-400">
        Tus datos viven solo en este dispositivo. Exporta un archivo JSON para respaldarlos o pasarlos a otro dispositivo.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => void doExport()}>
          Exportar datos
        </button>
        <label className="btn cursor-pointer">
          Importar datos
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
      </div>

      {pending && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3" role="alert">
          <p className="text-sm font-medium text-amber-200">
            «{pending.name}» reemplazará TODOS tus datos actuales:
          </p>
          <ul className="text-sm text-zinc-300">
            {summarizeBackup(pending.backup).map((s) => (
              <li key={s.label}>
                {s.label}: <span className="tabular-nums">{s.count}</span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="btn btn-danger" onClick={() => void doImport()}>
              Reemplazar todo
            </button>
            <button type="button" className="btn" onClick={() => setPending(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className={`text-sm ${message.kind === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>
          {message.text}
        </p>
      )}
    </section>
  )
}
