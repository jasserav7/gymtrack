import { useState } from 'react'
import { exerciseImageUrls } from '../data/exerciseImages'
import type { Exercise } from '../data/types'
import { Modal } from './Modal'

/** Detalle del ejercicio: fotos de la posición inicial y final, músculo y equipo. */
export function ExerciseInfoDialog({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const urls = exerciseImageUrls(exercise.id)
  const [failed, setFailed] = useState<Set<string>>(new Set())
  const labels = ['Posición inicial', 'Posición final']

  return (
    <Modal title={exercise.name} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-zinc-300">
          {exercise.muscle} · {exercise.equipment}
        </p>
        {urls ? (
          <div className="space-y-3">
            {urls.map((u, i) =>
              failed.has(u) ? (
                <p key={u} className="rounded-lg bg-zinc-950 p-3 text-sm text-zinc-400">
                  No se pudo cargar la foto (necesita internet la primera vez).
                </p>
              ) : (
                <figure key={u}>
                  <img
                    src={u}
                    alt={`${exercise.name}: ${labels[i] ?? `foto ${i + 1}`}`}
                    crossOrigin="anonymous"
                    className="w-full rounded-lg bg-zinc-950"
                    onError={() => setFailed((s) => new Set(s).add(u))}
                  />
                  <figcaption className="mt-1 text-xs text-zinc-400">{labels[i] ?? `Foto ${i + 1}`}</figcaption>
                </figure>
              ),
            )}
            <p className="text-xs text-zinc-400">
              Fotos de Free Exercise DB (dominio público). Se descargan al verlas y quedan guardadas para usarlas sin conexión.
            </p>
          </div>
        ) : (
          <p className="rounded-lg bg-zinc-950 p-3 text-sm text-zinc-400">Este ejercicio no tiene foto de referencia.</p>
        )}
      </div>
    </Modal>
  )
}
