## [DEVOPS][DEPLOY] Despliegue del fork con entornos de preview y producción

> Publicar la app desde `SaPradilla/aktiva-app` con un preview por pull request y producción desde `main`, cada uno con su proyecto de Supabase.

**Contexto:** Hasta ahora la app se publicaba desde Lovable, que está conectado al repositorio `Web-No-Procrastinacion/no-procrastination-app`, no a este fork. Los cambios empujados al fork no llegan a ninguna URL pública. Con Supabase (HU-01 a HU-03) además hay que separar los datos de prueba de los reales.
**Fuera de alcance:** dominio propio y CDN de imágenes.
**Dependencias:** HU-01 (proyecto de Supabase) y, recomendado, HU-04 (CI) para no desplegar builds rotos. **Bloqueante por decidir:** el proveedor de hosting. TanStack Start necesita un destino con SSR o funciones (Vercel, Netlify o Cloudflare Pages/Workers).

---

### Alcance Técnico

**Componentes afectados:** `vite.config.ts` (destino del build de TanStack Start; hoy usa `@lovable.dev/vite-tanstack-config`), la configuración del proveedor elegido y las variables de entorno por entorno.
**Componentes NO afectados:** el código de la aplicación.
**Stack:** TanStack Start, el proveedor por definir y Supabase (dos proyectos).

---

### Entornos Objetivo

| Entorno | Origen | Supabase | Datos |
|---------|--------|----------|-------|
| Desarrollo | `npm run dev` local | Supabase local (`supabase start`) | Semilla de ejemplo |
| Preview | Cada pull request | Proyecto `aktiva-staging` | De prueba, se pueden borrar |
| Producción | `main` | Proyecto `aktiva-prod` | Reales |

---

### Tarea 1 — Configurar el build para el proveedor elegido

Ajustar `vite.config.ts` para que TanStack Start genere la salida del proveedor elegido. Hay que confirmar si `@lovable.dev/vite-tanstack-config` permite cambiar el preset o si conviene reemplazarlo por la configuración estándar de `@tanstack/react-start`, sin perder los plugins que usa hoy (`vite-tsconfig-paths`, Tailwind).

**DoD:**
1. `npm run build` genera una salida que el proveedor sirve, y `/`, `/entrar` y `/hoy` responden con HTTP 200.
2. Recargar directamente `/objetivos/<id>` no da 404.

### Tarea 2 — Conectar el repositorio y separar las variables por entorno

Conectar el fork al proveedor con despliegue automático desde `main` y previews por pull request. Definir `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` de staging para previews y de producción para `main`. Las migraciones de `supabase/` se aplican a staging al fusionar y a producción con un paso manual, que puede ser un workflow con aprobación.

**Depende de:** Tarea 1 y HU-01.

**DoD:**
1. Cada pull request publica una URL de preview que usa el proyecto de staging.
2. Un merge a `main` actualiza producción en menos de 10 minutos.
3. Ningún preview puede leer datos de producción.

---

### Criterios de Aceptación

1. **[Despliegue]** `main` se publica sola en producción y cada pull request tiene su preview.
2. **[Aislamiento]** Preview y producción usan proyectos de Supabase distintos.
3. **[Rutas]** Las rutas profundas cargan al recargar la página.
4. **[Migraciones]** Producción solo recibe migraciones mediante un paso explícito.

---

### Reversibilidad y Rollback

El proveedor permite volver al despliegue anterior con un clic. Las migraciones de base de datos no se revierten solas: cada migración que borre o renombre columnas debe acompañarse de su script inverso antes de aplicarse en producción.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| La configuración de Lovable para Vite no admite el destino elegido | Media | Medio | Probar el build en la Tarea 1 antes de conectar el proveedor | DevOps |
| Dos orígenes publicando la app (Lovable y el fork) confunden a los usuarios | Media | Medio | Decidir cuál es la URL oficial y retirar la otra | Equipo |
| Plan gratuito de Supabase pausa el proyecto tras inactividad | Alta | Medio | Asumirlo en staging; evaluar plan de pago o ping programado en producción | DevOps |
