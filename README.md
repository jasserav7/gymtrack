# GymTrack

PWA instalable para recomposición corporal: **tracker de calorías/macros** + **tracker de entrenamiento** con temporizador de descanso. Interfaz en español (LatAm), mobile-first, tema oscuro. Funciona en PC, Android e iOS desde el navegador y se puede instalar en la pantalla de inicio.

Local-first con cuentas: los datos viven en el dispositivo (IndexedDB) y se accede con correo y contraseña (backend en Vercel Functions + Neon Postgres). Sin analítica. La sincronización de datos entre dispositivos está en desarrollo.

## Funciones

- **Metas de nutrición** (Mifflin-St Jeor): BMR × factor por tipo de día (entreno / descanso activo / descanso) − déficit. Proteína y grasa fijas por kg, carbohidratos = lo que sobra. Todo editable en Ajustes y recalculado al instante.
- **Hoy**: anillo de calorías y barras de macros, comidas por categoría, cambiar el tipo de un día puntual.
- **Búsqueda de alimentos**: al escribir el nombre aparecen opciones con su valor nutricional por 100 g y porciones habituales. Tres fuentes: tus alimentos guardados (favoritos y recientes), una **base propia de ~110 alimentos genéricos** que funciona sin conexión, y **Open Food Facts** para productos envasados (online, solo cuando lo pides).
- **Entrenamiento** (inspirado en el flujo de Hevy): biblioteca de ~135 ejercicios + ejercicios propios, rutinas editables (arrastrar para reordenar), sesión activa con kg/reps/RIR, columna "anterior", sugerencia de progresión y temporizador de descanso.
- **Fotos de ejercicios**: miniatura en la biblioteca, las rutinas y la sesión; al tocarla se ven las fotos de la posición inicial y final. 116 de los 135 ejercicios del catálogo tienen foto (incluidos todos los de Upper y Lower); el resto, y los propios, muestran un icono.
- **Historial** con gráfica de 1RM estimado o volumen por ejercicio.
- **Progreso corporal**: peso (promedio móvil 7 días) y cintura, con panel de **ajuste cada 3 semanas** que solo hace sugerencias.
- **Copia de seguridad**: exportar e importar todos los datos en JSON (Ajustes).

> Las cifras son estimaciones y no reemplazan a un profesional de la salud. La app no está pensada para menores de 18 años.

## Empezar

Requiere Node 20+.

```bash
npm install
npm run dev          # servidor de desarrollo (http://localhost:5173)
npm run build        # compila y genera el service worker
npm run preview      # sirve el build (para probar la PWA e instalar)
```

Calidad:

```bash
npm test             # Vitest (una pasada)
npm run test:watch
npm run lint         # oxlint
npm run typecheck    # tsc estricto
```

El service worker solo se genera en `build`; para probar la instalación y el modo sin conexión usa `npm run build && npm run preview`.

## Estructura

```
src/
  lib/          # lógica pura y probada: nutrition, timer, training, progress, history, meals, dates, platform
  data/         # tipos, Dexie (db.ts), repositorios, catálogo de ejercicios, alimentos genéricos, Open Food Facts, seed, backup JSON
  hooks/        # acceso a datos en vivo (useLiveQuery), reloj, wake lock, instalación
  platform/     # audio y descargas (APIs del navegador)
  components/   # AppShell, gráficas SVG, temporizador, diálogos
  features/     # onboarding/ajustes, hoy, entrenamiento, progreso
```

La UI nunca importa Dexie directamente: pasa por las interfaces de `src/data/repositories/index.ts`. El backend de cuentas está en `api/` y `server/` (ver CLAUDE.md, «Cuentas y backend»). Para ejecutarlo en local: crea `.env.local` con `DATABASE_URL` (Postgres/Neon), `npm run db:migrate` y `npm run dev`.

## Instalación como app

- **Android / PC (Chrome, Edge):** aparece un banner "Instalar" (también en Ajustes). Si lo descartas, vuelve a estar en Ajustes.
- **iOS (Safari):** el banner muestra los pasos: *Compartir → Añadir a pantalla de inicio*. En iOS la instalación solo se hace desde Safari.

## Limitaciones conocidas

| Plataforma | Limitación | Cómo se maneja |
| --- | --- | --- |
| iOS | El audio solo suena tras un gesto del usuario. | Se desbloquea el `AudioContext` al iniciar la sesión y al marcar cada serie. |
| iOS | `navigator.vibrate` no existe. | En iOS solo hay sonido y aviso visual; la vibración es opcional en Ajustes. |
| Android | `navigator.vibrate` no funciona con la app en segundo plano o la pantalla bloqueada. | Al terminar el descanso se muestra una **notificación del sistema** (el sistema la hace sonar y vibrar). Hace falta dar permiso (aviso al empezar a entrenar y opción en Ajustes). |
| Android (Xiaomi/MIUI, Samsung…) | El ahorro de batería puede detener la app y la notificación no llega. | Ajustes del teléfono → Apps → GymTrack → Ahorro de batería → «Sin restricciones» (y «Inicio automático» en MIUI). No cerrar la app deslizándola desde recientes. |
| Todas | Un navegador no puede garantizar avisos con la app cerrada del todo. | La notificación la programa el service worker, que espera el final del descanso (máx. ~4,5 min por límites del navegador; en descansos más largos avisa la página). **La fuente de verdad del descanso sigue siendo `endAt`**; no se promete aviso si el sistema mata la app. |
| Todas | Si el descanso terminó hace más de 5 s mientras la app estaba en segundo plano, no suena a destiempo. | Solo se muestra "¡Listo!" al volver. |
| Navegadores sin Wake Lock | La pantalla puede apagarse durante la sesión. | Se usa Wake Lock solo si existe y se vuelve a pedir al regresar a la pestaña. |
| iOS | El almacenamiento de sitios web puede borrarse si no usas la app durante semanas. | Exporta copias de seguridad con regularidad. |

## Datos y copia de seguridad

Ajustes → **Copia de seguridad**.

- **Exportar** descarga `gymtrack-backup-AAAA-MM-DD.json` con ajustes, alimentos, comidas, rutinas, ejercicios, sesiones y mediciones. El temporizador de descanso en curso no se exporta (es transitorio).
- **Importar** valida el archivo (formato, versión y registros), muestra un resumen y **reemplaza todos los datos actuales** tras confirmar. Un archivo inválido no cambia nada.
- El campo `schemaVersion` permite migrar copias antiguas si el modelo cambia.

## Valores nutricionales

- La base de alimentos genéricos (`src/data/genericFoods.ts`) usa valores **aproximados** por 100 g basados en tablas tipo USDA (ej. arroz blanco cocido: 130 kcal). Varían según marca, cocción y variedad. Un test comprueba que las calorías de cada alimento cuadren con sus macros.
- Open Food Facts es una base colaborativa: sus datos pueden tener errores. La API limita ~10 búsquedas/minuto, por eso solo se consulta al pulsar el botón, y los resultados se guardan en memoria durante la sesión. Se envía a ese servicio el texto que buscas.
- Los alimentos que registras guardan una copia de sus valores, así que editar o borrar un alimento no cambia tu historial.

## Fotos de ejercicios

- Vienen de [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), publicada como **dominio público (Unlicense)**. No pude comprobar el origen original de cada foto; si algún día publicas la app comercialmente, revisa ese punto.
- No van dentro de la app (pesan ~65 KB cada una, ~18 MB en total): se cargan desde el CDN **jsDelivr**, fijadas a un commit concreto, y el service worker las guarda al verlas (`CacheFirst`, 90 días, máx. 400). Sin conexión se ven solo las que ya habías abierto; la primera vez necesitan internet. jsDelivr ve tu IP al servir las imágenes.
- El emparejamiento catálogo → foto está en `src/data/exerciseImages.ts` y se hizo a mano, revisando los casos dudosos. Si añades ejercicios al catálogo, añade su entrada ahí.

## Decisiones técnicas

- React 19 + TypeScript estricto + Vite, Tailwind v4, React Router, Zustand (solo estado de UI), Dexie, `vite-plugin-pwa`, `@dnd-kit` para reordenar.
- Gráficas con SVG propio (sin librería de gráficos).
- Lint con oxlint (el de la plantilla de Vite).
- Más contexto y valores por defecto en [`CLAUDE.md`](./CLAUDE.md).

## Fuera del MVP

Escáner de código de barras; sincronización de datos entre dispositivos, recuperar contraseña y verificar correo; unidades en lb/in; imágenes de ejercicios y mapa muscular.
