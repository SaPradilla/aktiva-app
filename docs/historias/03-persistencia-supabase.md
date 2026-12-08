## [FRONTEND][DATOS] Leer y guardar los datos del usuario en Supabase en lugar de localStorage

> Cambiar la capa de persistencia de la app para que objetivos, tareas, hábitos y completados se guarden en Supabase, sin cambiar el comportamiento visible.

**Contexto:** `AppProvider` (`src/lib/app-store.tsx`) mantiene un `UserData` en memoria. Cada acción pasa por `commit(d => nuevo)`, que llama a `saveUser` (síncrono, `localStorage`) y, si falla, muestra `SaveErrorNotice` y conserva el estado anterior. Con el esquema de HU-01 y la sesión de HU-02, esa escritura pasa a ser asíncrona y por tablas. Además, quien ya usa el prototipo tiene datos en su navegador que no deberían perderse.
**Fuera de alcance:** funcionamiento sin conexión con cola de sincronización (se puede abordar después) y cambios de diseño.
**Dependencias:** HU-01 (tablas, RLS y tipos) y HU-02 (sesión de Supabase).

---

### Alcance Técnico

**Componentes afectados:** `src/lib/storage.ts` (pasa a ser un repositorio asíncrono), `src/lib/app-store.tsx` (`commit`, hidratación, todas las acciones) y las pruebas de `src/test/`, que pasan a usar un repositorio en memoria.
**Componentes NO afectados:** `src/lib/engine.ts`, `src/lib/habit-schedule.ts`, `src/config/gamification.ts` y las pantallas. Siguen recibiendo un `UserData` completo.
**Stack:** `@supabase/supabase-js` v2 y `@tanstack/react-query`, que ya es dependencia, para caché y reintentos.

---

### Tarea 1 — Introducir una interfaz de repositorio y adaptar `commit` a escritura asíncrona

Definir en `src/lib/storage.ts` una interfaz `UserRepository` con `load(): Promise<UserData>` y operaciones por entidad (`upsertTask`, `deleteCompletion`, `updateProfile`, etc.), con dos implementaciones: `localRepository` (el comportamiento actual) y `supabaseRepository`. `commit` deja de guardar el objeto completo. Cada acción del store aplica primero el cambio en memoria (actualización optimista), llama a la operación del repositorio y, si falla, revierte al estado anterior y muestra el `SaveErrorNotice` que ya existe. Las reglas que ya aplica el cliente (días cerrados, frecuencia vigente desde hoy o mañana) no cambian.

**DoD:**
1. Con `localRepository` las pruebas existentes pasan sin modificar sus expectativas.
2. Un fallo simulado en el repositorio revierte el cambio y muestra el aviso de error, igual que "Simular fallo de guardado" hoy.

### Tarea 2 — Implementar `supabaseRepository` y el mapeo de tipos

Implementar la carga inicial con cinco consultas en paralelo (perfil, objetivos, tareas, hábitos y completados) y armar el `UserData`, convirtiendo `snake_case` a `camelCase` y `null` a `undefined`. Cada operación escribe solo la fila afectada. Marcar un hábito inserta en `completions` y desmarcarlo borra esa fila. Los errores de restricción única (doble clic) se tratan como éxito idempotente, no como fallo.

**Depende de:** Tarea 1.

**DoD:**
1. Completar una tarea en un navegador y recargar en otro con la misma cuenta muestra la tarea completada.
2. Doble clic rápido en un hábito deja exactamente un completado en la tabla.
3. Puntos y racha en Hoy coinciden con los calculados a partir de los mismos datos con `localRepository`.

### Tarea 3 — Importar los datos locales del prototipo en el primer inicio de sesión

Si al iniciar sesión existe en el navegador una llave `constancia:user:<correo>` con el mismo correo y la cuenta de Supabase no tiene datos, ofrecer "Traer tus datos de este dispositivo". La importación genera UUID nuevos y reescribe las referencias (`goalId`, `refId`), inserta todo en una sola llamada a una función RPC transaccional y, si termina bien, borra la llave local. Si la cuenta remota ya tiene datos, no se mezcla nada y la llave local queda intacta.

**Depende de:** Tarea 2.

**DoD:**
1. Después de importar, los puntos, la racha y la etapa del avatar son iguales a los que había en el prototipo.
2. Un fallo a mitad de la importación no deja datos parciales en Supabase.
3. Rechazar la importación no borra los datos locales.

### Tarea 4 — Estados de carga y error de red

Mostrar el estado de carga mientras llega la primera lectura (hoy es instantánea) y un mensaje con "Reintentar" si la carga inicial falla. Las escrituras fallidas usan el aviso existente.

**Depende de:** Tarea 2.

**DoD:**
1. Con la red desactivada en el navegador, abrir `/hoy` muestra el mensaje de error con "Reintentar", no una pantalla en blanco.
2. Al reactivar la red y pulsar "Reintentar", la pantalla carga los datos.

---

### Criterios de Aceptación

1. **[Datos]** Toda lectura y escritura del usuario autenticado pasa por Supabase; `localStorage` solo conserva preferencias del navegador.
2. **[Paridad]** Las pantallas muestran los mismos valores con datos idénticos en ambos repositorios.
3. **[Errores]** Un error de guardado revierte el cambio y avisa al usuario.
4. **[Migración]** Los datos del prototipo se pueden importar una sola vez sin pérdida.
5. **[Pruebas]** La suite de pruebas corre contra el repositorio en memoria, sin red.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| La actualización optimista y la reversión dejan estados inconsistentes cuando hay escrituras concurrentes | Media | Medio | Encolar escrituras por entidad y probar dobles clics | Frontend |
| La carga inicial completa se vuelve lenta con años de completados | Baja | Medio | Medir; si supera `< 1 s` con 5 000 filas, limitar el historial a lo que necesita `engine.ts` (umbral por confirmar con el equipo) | Frontend |
| La importación duplica datos si se ejecuta dos veces | Media | Alto | Solo se ofrece con la cuenta remota vacía y se borra la llave local al terminar | Frontend |
