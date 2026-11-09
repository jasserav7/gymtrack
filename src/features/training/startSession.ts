import { newId } from '../../data/defaults'
import type { Template } from '../../data/types'
import { repos } from '../../hooks/data'
import { unlockAudio } from '../../platform/audio'
import { emptySession, previousByExercise, sessionFromTemplate } from '../../lib/training'

/**
 * Crea y guarda una sesión nueva (de una rutina o vacía). Debe llamarse desde un toque del usuario:
 * así se desbloquea el audio del temporizador (iOS). Los kg y reps de la sesión anterior se rellenan de entrada.
 */
export async function startSession(template?: Template): Promise<void> {
  unlockAudio()
  const now = Date.now()
  const previous = previousByExercise(await repos.sessions.list())
  await repos.sessions.save(template ? sessionFromTemplate(template, newId(), now, previous) : emptySession(newId(), now))
}
