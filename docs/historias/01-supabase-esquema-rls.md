## [BACKEND][SUPABASE] Esquema de datos y políticas RLS para objetivos, tareas, hábitos y completados

> Crear en Supabase el modelo de datos de AKTIVA, con seguridad por fila, para que cada usuario solo lea y escriba lo suyo.

**Contexto:** Hoy todo el estado del usuario es un único objeto `UserData` serializado en `localStorage` bajo `constancia:user:<correo>` (`src/lib/storage.ts`). Se pierde al cambiar de navegador o borrar datos, y no se puede compartir entre dispositivos. Para pasar a una aplicación real se necesita una base de datos con el mismo modelo (`src/lib/types.ts`). Además, las reglas que hoy solo aplica el cliente (por ejemplo, que lo completado en un día cerrado no se modifica) tienen que protegerse en el servidor.
**Fuera de alcance:** autenticación de usuarios (HU-02) y cambiar el frontend para leer y escribir en Supabase (HU-03).
**Dependencias:** proyecto de Supabase creado con acceso para el equipo.

---

### Alcance Técnico

**Componentes afectados:** nuevo directorio `supabase/` (migraciones SQL y configuración de la CLI) y tipos generados en `src/lib/database.types.ts`.
**Componentes NO afectados:** `src/lib/engine.ts` y `src/config/gamification.ts`. Puntos, rachas, meta semanal y etapa del avatar se siguen calculando a partir del historial de completados y **no se guardan como totales** en la base.
**Stack:** Supabase (PostgreSQL 15+, Row Level Security) y Supabase CLI para migraciones y generación de tipos.

---

### Definición de Datos

| Tabla | Campos | Observaciones |
|-------|--------|---------------|
| `profiles` | `id uuid` (PK, FK `auth.users`), `name text`, `timezone text`, `max_stage int`, `seen_bonus_weeks date[]`, `created_at timestamptz` | Una fila por usuario, creada por trigger al registrarse. `timezone` por defecto `America/Bogota`. |
| `goals` | `id uuid`, `user_id uuid`, `title text`, `target_date date null`, `created_at timestamptz` | |
| `tasks` | `id uuid`, `user_id uuid`, `title text`, `due_date date null`, `goal_id uuid null` (FK `goals`, `on delete set null`), `created_at` | |
| `habits` | `id uuid`, `user_id uuid`, `title text`, `frequency text` (`daily` / `specific`), `days smallint[]` (lunes = 0 … domingo = 6), `schedule_history jsonb`, `goal_id uuid null`, `created_at` | `schedule_history` guarda las versiones de frecuencia con su `effectiveFrom`. |
| `completions` | `id uuid`, `user_id uuid`, `kind text` (`task` / `habit`), `ref_id uuid`, `local_day date`, `at_utc timestamptz`, `title text null` | Único `(kind, ref_id)` para tareas; único `(ref_id, local_day)` para hábitos. |

---

### Tarea 1 — Inicializar Supabase CLI y la migración base del esquema

Agregar el directorio `supabase/` con `supabase init` y escribir la primera migración con las cinco tablas de la definición de datos, sus llaves foráneas, restricciones `check` para `frequency`, `kind` y el rango de `days`, y los índices por `user_id`. La unicidad de completados se implementa con índices únicos parciales: uno sobre `ref_id` donde `kind = 'task'` y otro sobre `(ref_id, local_day)` donde `kind = 'habit'`. Un trigger sobre `auth.users` crea la fila de `profiles` al registrarse.

Los identificadores del prototipo (`newId()` en `src/lib/seed.ts`) no son UUID. La migración de datos existentes (HU-03) debe generar UUID nuevos, así que el esquema no tiene que aceptar los identificadores viejos.

**DoD:**
1. `supabase db reset` aplica la migración en local sin errores.
2. Insertar dos completados del mismo hábito en el mismo `local_day` falla por la restricción única.
3. Al crear un usuario en `auth.users` aparece su fila en `profiles` con `timezone = 'America/Bogota'`.

### Tarea 2 — Políticas RLS por usuario

Habilitar RLS en las cinco tablas, con políticas de `select`, `insert`, `update` y `delete` limitadas a `user_id = auth.uid()` (`id = auth.uid()` en `profiles`). Las inserciones deben verificar también que `goal_id` y `ref_id` pertenezcan al mismo usuario, para que nadie asocie una tarea a un objetivo ajeno.

**Depende de:** Tarea 1 (las tablas deben existir).

**DoD:**
1. Con la llave `anon` y sesión del usuario A, un `select` sobre `tasks` no devuelve filas del usuario B.
2. Un `insert` de una tarea del usuario A con `goal_id` de un objetivo del usuario B es rechazado.
3. Sin sesión, cualquier `select` devuelve 0 filas.

### Tarea 3 — Proteger en el servidor los completados de días cerrados

Hoy el cliente impide desmarcar o editar lo completado en un día ya cerrado (`toggleTask` y `updateTask` en `src/lib/app-store.tsx`). En la base, un trigger `before update or delete` sobre `completions` rechaza el cambio cuando `local_day` es anterior al día actual en la zona horaria del perfil (`now() at time zone profiles.timezone`). El mismo trigger bloquea editar el título de una tarea cuyo completado pertenece a un día cerrado.

**Depende de:** Tarea 1.

**DoD:**
1. Borrar un completado con `local_day` de ayer devuelve error y la fila sigue existiendo.
2. Borrar un completado de hoy funciona.
3. Insertar un completado con `local_day` futuro es rechazado.

**Riesgo:** si el usuario cambia su zona horaria, el "día actual" del servidor puede no coincidir con el del cliente durante unas horas. Mitigación: documentar el caso y aceptar el día del servidor como fuente de verdad.

### Tarea 4 — Generar tipos de TypeScript desde el esquema

Agregar un script `npm run db:types` que ejecute `supabase gen types typescript --local > src/lib/database.types.ts` y versionar el archivo generado. HU-03 mapeará estos tipos a los de `src/lib/types.ts`.

**DoD:**
1. `npm run db:types` regenera el archivo sin cambios cuando el esquema no cambió.
2. `npx tsc --noEmit` pasa con el archivo generado incluido.

---

### Criterios de Aceptación

1. **[Esquema]** Las cinco tablas existen con las restricciones de la definición de datos y se crean desde cero con `supabase db reset`.
2. **[Seguridad]** RLS está activa en todas las tablas y un usuario no puede leer ni modificar datos de otro (verificado con dos usuarios de prueba).
3. **[Reglas]** El servidor rechaza modificar o borrar completados de días cerrados.
4. **[Modelo]** No existe ninguna columna con totales de puntos, racha o meta semanal.
5. **[Tipos]** Los tipos generados están versionados y compilan.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| Una política RLS mal escrita expone datos entre usuarios | Media | Alto | Pruebas SQL con dos usuarios en cada política antes de producción | Backend |
| La lógica de "día cerrado" difiere entre cliente y servidor | Media | Medio | Un solo criterio (zona del perfil) y prueba con usuario en otra zona horaria | Backend |
| `schedule_history` en `jsonb` sin validar acepta formatos inválidos | Baja | Medio | `check` con `jsonb_typeof` y validación en HU-03 antes de escribir | Backend |
