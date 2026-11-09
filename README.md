# Recomp

PWA instalable para recomposición corporal: **tracker de calorías/macros** + **tracker de entrenamiento** con temporizador de descanso. Interfaz en español (LatAm), mobile-first, tema oscuro. Funciona en PC, Android e iOS desde el navegador y se puede instalar en la pantalla de inicio.

Local-first: todos los datos viven en el dispositivo (IndexedDB). No hay backend, cuentas ni analítica.

## Funciones

- **Metas de nutrición** (Mifflin-St Jeor): BMR × factor por tipo de día (entreno / descanso activo / descanso) − déficit. Proteína y grasa fijas por kg, carbohidratos = lo que sobra. Todo editable en Ajustes y recalculado al instante.
- **Hoy**: anillo de calorías y barras de macros, comidas por categoría, alimentos guardados (favoritos y recientes), cambiar el tipo de un día puntual.
- **Entrenamiento** (inspirado en el flujo de Hevy): biblioteca de ~135 ejercicios + ejercicios propios, rutinas editables (arrastrar para reordenar), sesión activa con kg/reps/RIR, columna "anterior", sugerencia de progresión y temporizador de descanso.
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
  data/         # tipos, Dexie (db.ts), repositorios, catálogo de ejercicios, seed, backup JSON
  hooks/        # acceso a datos en vivo (useLiveQuery), reloj, wake lock, instalación
  platform/     # audio y descargas (APIs del navegador)
  components/   # AppShell, gráficas SVG, temporizador, diálogos
  features/     # onboarding/ajustes, hoy, entrenamiento, progreso
```

La UI nunca importa Dexie directamente: pasa por las interfaces de `src/data/repositories/index.ts`. Para añadir un backend (FastAPI + Postgres) basta con otra implementación de esas interfaces.

## Instalación como app

- **Android / PC (Chrome, Edge):** aparece un banner "Instalar" (también en Ajustes). Si lo descartas, vuelve a estar en Ajustes.
- **iOS (Safari):** el banner muestra los pasos: *Compartir → Añadir a pantalla de inicio*. En iOS la instalación solo se hace desde Safari.

## Limitaciones conocidas

| Plataforma | Limitación | Cómo se maneja |
| --- | --- | --- |
| iOS | El audio solo suena tras un gesto del usuario. | Se desbloquea el `AudioContext` al iniciar la sesión y al marcar cada serie. |
| iOS | `navigator.vibrate` no existe. | En iOS solo hay sonido y aviso visual; la vibración es opcional en Ajustes. |
| Todas | Las notificaciones y temporizadores con la app cerrada o la pantalla bloqueada no son fiables. | **La fuente de verdad del descanso es `endAt` (timestamp)**, no un `setInterval`: al volver a la app el tiempo restante es siempre correcto. **No se promete aviso con la app cerrada.** |
| Todas | Si el descanso terminó hace más de 5 s mientras la app estaba en segundo plano, no suena a destiempo. | Solo se muestra "¡Listo!" al volver. |
| Navegadores sin Wake Lock | La pantalla puede apagarse durante la sesión. | Se usa Wake Lock solo si existe y se vuelve a pedir al regresar a la pestaña. |
| iOS | El almacenamiento de sitios web puede borrarse si no usas la app durante semanas. | Exporta copias de seguridad con regularidad. |

## Datos y copia de seguridad

Ajustes → **Copia de seguridad**.

- **Exportar** descarga `recomp-backup-AAAA-MM-DD.json` con ajustes, alimentos, comidas, rutinas, ejercicios, sesiones y mediciones. El temporizador de descanso en curso no se exporta (es transitorio).
- **Importar** valida el archivo (formato, versión y registros), muestra un resumen y **reemplaza todos los datos actuales** tras confirmar. Un archivo inválido no cambia nada.
- El campo `schemaVersion` permite migrar copias antiguas si el modelo cambia.

## Decisiones técnicas

- React 19 + TypeScript estricto + Vite, Tailwind v4, React Router, Zustand (solo estado de UI), Dexie, `vite-plugin-pwa`, `@dnd-kit` para reordenar.
- Gráficas con SVG propio (sin librería de gráficos).
- Lint con oxlint (el de la plantilla de Vite).
- Más contexto y valores por defecto en [`CLAUDE.md`](./CLAUDE.md).

## Fuera del MVP

Búsqueda en Open Food Facts y escáner de código de barras; backend y sincronización; unidades en lb/in; imágenes de ejercicios y mapa muscular.
