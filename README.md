# GymTrack

[![CI](https://github.com/jasserav7/gymtrack/actions/workflows/ci.yml/badge.svg)](https://github.com/jasserav7/gymtrack/actions/workflows/ci.yml)

PWA instalable para recomposición corporal: **tracker de calorías/macros** + **tracker de entrenamiento** con temporizador de descanso. Interfaz en español (LatAm), mobile-first, tema oscuro. Funciona en PC, Android e iOS desde el navegador y se instala en la pantalla de inicio.

**Local-first con cuentas:** los datos viven en el dispositivo (IndexedDB) y se sincronizan con la cuenta del usuario (Vercel Functions + Neon Postgres). Todo funciona sin conexión y no hay analítica.

## Funciones

- **Metas de nutrición** (Mifflin-St Jeor): BMR × factor por tipo de día (entreno / entreno + cardio / descanso activo / descanso) ± el objetivo elegido (déficit, recomposición, mantenimiento o superávit). Proteína y grasa por kg; carbohidratos = lo que sobra. Todo editable y recalculado al instante.
- **Hoy:** anillo de calorías y barras de macros, comidas por categoría y **copiar comidas de otro día** (por defecto ayer, eligiendo cuáles).
- **Búsqueda de alimentos** en tres fuentes: tus alimentos guardados, una base propia sin conexión (genéricos, suplementos y comida de Colombia y el Caribe, valores aproximados), **Open Food Facts** (productos envasados) y **USDA FoodData Central** (genéricos). Incluye **escáner de código de barras** con la cámara (detector nativo del navegador o `zxing-wasm` como respaldo).
- **Entrenamiento** (inspirado en el flujo de Hevy): biblioteca de ~135 ejercicios con fotos, rutinas editables, sesión activa con kg/reps/RIR y columna «anterior», **series de calentamiento configurables**, temporizador de descanso con aviso en segundo plano (notificación del sistema en Android) y pantalla «Guardar entrenamiento».
- **Historial y récords personales:** gráfica de 1RM estimado o volumen por ejercicio y detección de récords (peso, 1RM estimado, mejor serie) al guardar.
- **Progreso corporal:** peso (promedio móvil de 7 días) y cintura, con un panel de ajuste cada 3 semanas que **solo sugiere**, nunca cambia nada solo.
- **Cuenta:** registro, inicio de sesión, **recuperar contraseña y verificar correo** (correo con Brevo), cambiar contraseña y eliminar la cuenta con todos sus datos.
- **Copia de seguridad** en JSON (exportar e importar) y aviso de **versión nueva** de la app.

> Las cifras son estimaciones y no reemplazan a un profesional de la salud. La app no está pensada para menores de 18 años.

## Arquitectura

```
Navegador (React + TypeScript, PWA)                    Vercel Functions (api/ → server/)
┌───────────────────────────────────────┐              ┌──────────────────────────────┐
│ UI ─► repositorios ─► Dexie (IndexedDB) │  POST /api/sync │ sesión (cookie HttpOnly)     │
│            ▲                            │ ◄────────────► │ sincronización por registro   │ ─► Neon Postgres
│     motor de sincronización             │              │ cuentas, correo, USDA (proxy) │
└───────────────────────────────────────┘              └──────────────────────────────┘
```

- La **UI nunca importa Dexie**: pasa por interfaces de repositorio (`src/data/repositories`).
- La lógica de negocio vive en funciones puras con pruebas (`src/lib/`); el servidor tiene la suya en `server/` y las rutas de `api/` son finas.
- La sincronización es por registro: gana la última modificación; los borrados viajan como lápidas; el servidor siempre filtra por el usuario de la sesión.

## Decisiones de diseño

| Decisión | Por qué |
| --- | --- |
| **Sesiones con cookie `HttpOnly` en vez de JWT** | El token no es legible por JavaScript (un XSS no lo roba), se puede revocar en el servidor (cerrar sesión, cambiar contraseña) y en la base solo se guarda su SHA-256. |
| **argon2id** (19 MiB, 2 pasadas) con NFKC | Parámetros mínimos de OWASP; la verificación ficticia iguala los tiempos cuando el correo no existe. |
| **Límites de intentos en la base de datos** | Las funciones serverless no comparten memoria. Por correo, por IP y por usuario; bloquean incluso con la clave correcta. |
| **Enlaces de correo de un solo uso** | Token de 256 bits, solo se guarda su hash, se gasta de forma atómica (`UPDATE … RETURNING`) y caduca (30 min / 24 h). |
| **Local-first** | Entrenar en el gimnasio sin cobertura es el caso de uso principal; la red es un extra. |
| **Última modificación gana** | Más simple que CRDTs y suficiente con un usuario y pocos dispositivos. Límite conocido: dos dispositivos editando el mismo registro a la vez pierden la edición más antigua. |
| **La clave de USDA solo en el servidor** | El navegador llama a `/api/foods/usda`, que exige sesión y limita las consultas por usuario. |

Más detalle técnico y reglas del proyecto en [`CLAUDE.md`](./CLAUDE.md).

## Stack

React 19 · TypeScript estricto · Vite · Tailwind v4 · React Router · Zustand (solo estado de UI) · Dexie · `vite-plugin-pwa` (Workbox) · `@dnd-kit` · `zxing-wasm` · Vercel Functions · Neon Postgres · argon2id (`@node-rs/argon2`) · Brevo (correo) · Vitest (+ PGlite y `fake-indexeddb`) · oxlint · GitHub Actions.

## Empezar

Requiere Node 22 o superior.

```bash
npm install
cp .env.example .env.local   # y rellena tus valores (ver abajo)
npm run db:migrate           # crea las tablas en tu base Postgres
npm run dev                  # http://localhost:5173 (sirve también /api)
```

### Variables de entorno

Se definen en `.env.local` (ignorado por git) y, en producción, como variables **Sensitive** de Vercel. Hay una plantilla en [`.env.example`](./.env.example).

| Variable | ¿Obligatoria? | Para qué |
| --- | --- | --- |
| `DATABASE_URL` | Sí | Postgres (Neon) con `sslmode=require`. |
| `USDA_API_KEY` | No | Búsqueda en USDA; sin ella solo se usa Open Food Facts. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | No | Correos de recuperar contraseña y verificación. La clave debe tener permiso solo de «Transactional email». |
| `APP_URL` | En producción | Base de los enlaces de los correos. Sin ella, en producción no se envían. |
| `VAPID_PRIVATE_KEY` | No | Firma los avisos push de iPhone. Si generas tu propio par, cambia también la clave pública en `src/platform/pushKey.ts`. |
| `MAIL_DRY_RUN=1` | No | Solo en local: imprime los correos en la consola en vez de enviarlos. |

> Nunca subas `.env.local`. Si una clave se expone, revócala y crea otra.

### Comandos

```bash
npm run build        # compila y genera el service worker
npm run preview      # sirve el build (para probar la PWA y el modo sin conexión)
npm test             # Vitest (una pasada); no necesita base de datos ni claves
npm run lint         # oxlint
npm run typecheck    # tsc estricto
```

El service worker solo se genera en `build`; para probar la instalación y el modo sin conexión usa `npm run build && npm run preview`.

### Despliegue

El proyecto se despliega en Vercel (`npx vercel deploy --prod`). Antes de desplegar un cambio con tablas nuevas, aplica `npm run db:migrate` (las migraciones son aditivas y se anotan en `schema_migrations`). La integración continua (`.github/workflows/ci.yml`) ejecuta tipos, lint, pruebas, build y `npm audit` de producción en cada push y pull request.

## Estructura

```
api/            # rutas de Vercel Functions (finas)
server/         # lógica del backend: cuentas, sesiones, sync, correo, USDA (+ pruebas con PGlite)
src/
  lib/          # lógica pura y probada: nutrition, training, records, meals, progress, history…
  data/         # tipos, Dexie, repositorios, catálogo, alimentos, backup JSON
  auth/ sync/   # cuentas en el cliente y motor de sincronización
  features/     # onboarding/ajustes, hoy, entrenamiento, progreso
  components/ hooks/ platform/
```

## Instalación como app

- **Android / PC (Chrome, Edge):** aparece un banner «Instalar» (también en Ajustes).
- **iOS (Safari):** *Compartir → Añadir a pantalla de inicio*. En iOS la instalación solo se hace desde Safari.

## Limitaciones conocidas

| Plataforma | Limitación | Cómo se maneja |
| --- | --- | --- |
| iOS | El audio solo suena tras un gesto del usuario. | Se desbloquea el `AudioContext` al iniciar la sesión y al marcar cada serie. |
| iOS | `navigator.vibrate` no existe. | Solo hay sonido y aviso visual. |
| Android | `navigator.vibrate` no funciona con la pantalla bloqueada. | Al terminar el descanso se muestra una **notificación del sistema** (requiere permiso). |
| Android (Xiaomi/MIUI, Samsung…) | El ahorro de batería puede detener la app. | Ajustes del teléfono → Apps → GymTrack → Ahorro de batería → «Sin restricciones». |
| Todas | Un navegador no garantiza avisos con la app cerrada del todo. | El service worker espera el final del descanso (máx. ~4,5 min); la fuente de verdad es `endAt`. |
| iOS | El almacenamiento de sitios web puede borrarse si no usas la app durante semanas. | Exporta copias de seguridad con regularidad; además los datos están en tu cuenta. |

## Datos, fuentes y licencias

- **Valores nutricionales:** la base propia (`src/data/genericFoods.ts`) usa valores **aproximados** por 100 g; los de comida regional son estimaciones, no la tabla oficial del ICBF. Open Food Facts es colaborativa (ODbL) y puede tener errores; USDA FoodData Central es de dominio público. Se envía a esos servicios el texto o el código de barras que buscas.
- **Fotos de ejercicios:** [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (dominio público / Unlicense), cargadas desde jsDelivr con un commit fijado y cacheadas por el service worker. No pude comprobar el origen original de cada foto; si publicas la app comercialmente, revisa ese punto.
- **Sonido del descanso:** sintetizado en el navegador (sin archivos de audio de terceros).

## Seguridad

- **Cuentas:** contraseñas con argon2id; sesiones en cookie `HttpOnly` de las que solo se guarda el hash; enlaces de correo de un solo uso.
- **Aislamiento:** cada consulta se acota al usuario de la sesión, con cuotas por cuenta.
- **Abuso:** límites atómicos en inicio de sesión, registro, correo, sincronización y búsquedas.
- **Navegador:** Content-Security-Policy estricta, HSTS y comprobación de origen en las peticiones que cambian datos.

Para reportar un problema, sigue [SECURITY.md](./SECURITY.md). Las claves nunca se guardan en el repositorio: `.gitignore` excluye `.env*`, llaves y archivos locales.
