## [BACKEND][AUTH] Autenticación real con Supabase Auth

> Reemplazar el inicio de sesión "solo con correo" del prototipo por cuentas autenticadas con Supabase Auth.

**Contexto:** Hoy `register` y `login` en `src/lib/app-store.tsx` solo comprueban si existe una llave en `localStorage` con ese correo. Cualquiera que escriba un correo entra a esa cuenta, y la sesión es el correo guardado en `constancia:session`. Con datos en el servidor (HU-01) esto no es aceptable: hace falta identidad verificada y una sesión que RLS pueda usar (`auth.uid()`).
**Fuera de alcance:** leer y escribir los datos de la app en Supabase (HU-03); inicio de sesión con redes sociales (Google, Apple).
**Dependencias:** HU-01 terminada (tabla `profiles` y su trigger). **Bloqueante por decidir:** el método de acceso (correo y contraseña, enlace mágico o ambos) y si el usuario de ejemplo sigue existiendo en producción.

---

### Alcance Técnico

**Componentes afectados:** `src/lib/app-store.tsx` (`register`, `login`, `loginExample`, `logout`, hidratación inicial), `src/routes/entrar.tsx`, `src/routes/_authenticated.tsx` (guardia de rutas), `src/lib/storage.ts` (deja de manejar la sesión) y un nuevo cliente `src/lib/supabase.ts`.
**Componentes NO afectados:** las pantallas autenticadas (Hoy, Objetivos, Progreso, Perfil, Ayuda) y el motor de gamificación.
**Stack:** `@supabase/supabase-js` v2 y Supabase Auth. Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.

---

### Tarea 1 — Crear el cliente de Supabase y la configuración por entorno

Crear `src/lib/supabase.ts` con un único cliente construido a partir de `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, tipado con `database.types.ts`. Agregar `.env.example` con ambas variables vacías y asegurar que `.env` y `.env.local` estén en `.gitignore`. Como TanStack Start renderiza también en el servidor, el cliente debe crearse solo en el navegador o usar un almacenamiento de sesión compatible con SSR; se elige uno y se documenta en el propio archivo.

**DoD:**
1. Sin variables definidas, la app muestra un error claro en desarrollo en lugar de una pantalla en blanco.
2. `.env.example` está versionado y ningún `.env` con valores reales lo está.

### Tarea 2 — Registro, inicio y cierre de sesión con Supabase Auth

Reemplazar `register(name, email)` y `login(email)` por llamadas a Supabase Auth según el método decidido. El nombre se guarda en `profiles.name`, ya sea en los metadatos del registro (y el trigger de HU-01 lo copia) o con un `update` posterior. La sesión pasa a ser la de Supabase (`onAuthStateChange`), y `getSession` y `setSession` de `src/lib/storage.ts` dejan de usarse. `logout` llama a `signOut`. Se conservan los mensajes de error de la pantalla `entrar` ("ya existe", "no se pudo guardar") y se mapean los códigos de error de Supabase a esos textos.

**Depende de:** Tarea 1.

**DoD:**
1. Registrarse crea el usuario en `auth.users` y su fila en `profiles` con el nombre escrito.
2. Recargar la página mantiene la sesión.
3. Cerrar sesión y volver a `/hoy` redirige a `/entrar`.
4. Intentar registrarse con un correo existente muestra el mismo mensaje que hoy.

### Tarea 3 — Recuperación de contraseña (solo si se elige correo y contraseña)

Agregar el enlace "¿Olvidaste tu contraseña?" en `entrar`, que envía el correo de recuperación de Supabase, y una ruta `/restablecer` que recibe el token y permite definir la nueva contraseña.

**Depende de:** Tarea 2 y la decisión del método de acceso.

**DoD:**
1. El correo de recuperación llega y su enlace abre `/restablecer` con sesión de recuperación.
2. Después de cambiar la contraseña, la anterior ya no sirve.

### Tarea 4 — Decidir y aplicar qué pasa con el usuario de ejemplo

`loginExample` crea hoy datos de demostración en el navegador (`exampleUserData` en `src/lib/seed.ts`) junto con las herramientas de simulación ("Avanzar al día siguiente", "Simular fallo de guardado"). Según la decisión del equipo, hay dos caminos. El primero restringe el botón y las herramientas al modo desarrollo (`import.meta.env.DEV`). El segundo crea una cuenta de demostración real que se reinicia con una función programada. En ambos casos, el desplazamiento de reloj (`constancia:clock`) no debe afectar los datos guardados en el servidor.

**Depende de:** Tarea 2.

**DoD:**
1. En un build de producción no aparecen "Avanzar al día siguiente" ni "Simular fallo de guardado".
2. El comportamiento del botón "Entrar con el usuario de ejemplo" coincide con la decisión documentada en esta tarea.

---

### Criterios de Aceptación

1. **[Seguridad]** No es posible entrar a una cuenta conociendo solo su correo.
2. **[Sesión]** La sesión sobrevive recargas y se cierra con "Cerrar sesión".
3. **[Rutas]** Las rutas bajo `_authenticated` redirigen a `/entrar` sin sesión válida de Supabase.
4. **[Perfil]** El nombre del registro aparece en el saludo de Hoy ("Hola, …").
5. **[Configuración]** Las llaves de Supabase solo vienen de variables de entorno.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| Diferencias de sesión entre el render del servidor y el del cliente producen parpadeos o redirecciones erróneas | Media | Medio | Mostrar "Cargando…" hasta que el cliente conozca la sesión, como hoy con `hydrated` | Frontend |
| Correos de Supabase (confirmación, recuperación) caen en spam o superan el límite gratuito | Alta | Medio | Configurar SMTP propio antes de producción | Backend |
| Se publica la llave `service_role` por error | Baja | Alto | Solo `anon` en el cliente; revisión de `.env` en CI (HU-04) | DevOps |
