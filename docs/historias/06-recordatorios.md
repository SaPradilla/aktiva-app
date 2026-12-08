## [PRODUCTO][RECORDATORIOS] Recordatorios de hábitos y tareas pendientes

> Avisar al usuario a la hora que elija si tiene hábitos programados o tareas con fecha de hoy sin completar.

**Contexto:** AKTIVA busca reducir la procrastinación, pero hoy solo funciona si el usuario abre la app por su cuenta. Las rachas exigen un mínimo diario de completados (`minTareasRacha` en `src/config/gamification.ts`), así que un aviso a tiempo protege la racha. Esto solo es posible con datos en el servidor: un proceso programado no puede leer el `localStorage` del navegador.
**Fuera de alcance:** recordatorios por hábito con hora individual (esta versión usa una sola hora diaria por usuario) y notificaciones nativas de móvil.
**Dependencias:** HU-03 (datos en Supabase) y HU-05 (URL pública con HTTPS, necesaria para Web Push). **Bloqueante por decidir:** el canal, entre Web Push, correo o ambos.

---

### Alcance Técnico

**Componentes afectados:** `profiles` (nuevas columnas `reminder_enabled boolean` y `reminder_time time`), una nueva tabla `push_subscriptions` si se elige Web Push, una Supabase Edge Function `send-reminders`, la programación con `pg_cron`, la pantalla `src/routes/_authenticated.perfil.tsx` y un service worker en `public/`.
**Componentes NO afectados:** el motor de gamificación. El recordatorio solo lee el estado.
**Stack:** Supabase Edge Functions (Deno), `pg_cron`, Web Push (VAPID) y/o el proveedor de correo configurado en HU-02.

---

### Tarea 1 — Preferencia de recordatorio en el perfil

Agregar las columnas a `profiles` con una migración (desactivado por defecto, hora 19:00) y, en Perfil, un interruptor "Recordarme lo pendiente" con selector de hora. La hora se interpreta en la zona horaria del perfil, que el usuario ya puede cambiar ahí. Si el canal es Web Push, activar el interruptor pide permiso de notificaciones al navegador y guarda la suscripción en `push_subscriptions`. Si el permiso se niega, el interruptor vuelve a apagarse con una explicación.

**DoD:**
1. Activar el recordatorio y recargar mantiene el interruptor y la hora.
2. Negar el permiso del navegador deja el interruptor apagado y muestra el motivo.

### Tarea 2 — Función programada que decide a quién avisar

Crear la Edge Function `send-reminders`, invocada cada 15 minutos por `pg_cron`. Selecciona los perfiles con recordatorio activo cuya hora local cayó en esa ventana y, para cada uno, cuenta los hábitos programados hoy sin completar y las tareas con `due_date` de hoy sin completar. "Programado hoy" debe usar la misma regla que `isHabitScheduled` y `habitScheduleOn` (frecuencia vigente según `schedule_history`). Para no duplicarla, se extrae `src/lib/habit-schedule.ts` a un módulo sin dependencias del navegador que importen tanto la app como la función. Si no hay nada pendiente, no se envía nada.

**Depende de:** Tarea 1.

**DoD:**
1. Un usuario con un hábito pendiente y recordatorio a las 19:00 recibe exactamente un aviso entre 19:00 y 19:15 de su hora local.
2. Un usuario sin pendientes no recibe aviso.
3. Un hábito que no toca hoy según su frecuencia vigente no cuenta como pendiente.

### Tarea 3 — Envío del aviso y apertura de la app

Enviar el mensaje por el canal elegido, por ejemplo "Te faltan 2 hábitos para mantener tu racha de 5 días". Al tocarlo se abre `/hoy`. Las suscripciones push que devuelven `410 Gone` se borran.

**Depende de:** Tarea 2 y HU-05 (HTTPS).

**DoD:**
1. Tocar la notificación abre `/hoy` de la app publicada.
2. Una suscripción caducada se elimina tras el primer envío fallido.

---

### Criterios de Aceptación

1. **[Preferencias]** El usuario activa, desactiva y elige la hora del recordatorio desde Perfil.
2. **[Precisión]** Solo se avisa si hay pendientes reales de hoy, según la frecuencia vigente de cada hábito.
3. **[Zona horaria]** La hora se respeta en la zona horaria del perfil.
4. **[Frecuencia]** Como máximo un recordatorio por usuario y día.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| La regla de "toca hoy" diverge entre la app y la función | Media | Alto | Un único módulo compartido con pruebas (Tarea 2) | Backend |
| Web Push en iOS solo funciona con la app instalada como PWA | Alta | Medio | Ofrecer correo como alternativa o documentar la limitación en Ayuda | Producto |
| Los avisos se perciben como molestos y el usuario desinstala | Media | Medio | Desactivado por defecto y un solo aviso diario | Producto |
