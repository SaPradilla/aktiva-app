# Historias técnicas pendientes — AKTIVA

El prototipo actual es solo frontend: los datos viven en `localStorage` del navegador (`src/lib/storage.ts`), el inicio de sesión solo pide un correo y no hay pipeline ni despliegue propio del fork. Estas historias cubren el paso de prototipo a aplicación real.

| # | Historia | Depende de |
|---|----------|------------|
| 01 | [Esquema de datos y políticas RLS en Supabase](01-supabase-esquema-rls.md) | — |
| 02 | [Autenticación con Supabase Auth](02-supabase-auth.md) | 01 |
| 03 | [Persistencia en Supabase en lugar de localStorage](03-persistencia-supabase.md) | 01, 02 |
| 04 | [Pipeline de CI y entorno de pruebas](04-ci-pruebas.md) | — |
| 05 | [Despliegue del fork con entornos de preview y producción](05-despliegue.md) | 04 (recomendado), 01 |
| 06 | [Recordatorios de hábitos y tareas](06-recordatorios.md) | 03, 05 |

**Orden sugerido:** 04 puede arrancar en paralelo con 01, porque no depende de nada y deja la red de pruebas lista antes de tocar la persistencia. 02 y 03 se hacen en ese orden. 06 va al final.

## Decisiones abiertas (bloquean o condicionan historias)

- **Método de inicio de sesión:** correo y contraseña, enlace mágico o ambos (HU-02).
- **Usuario de ejemplo:** si se conserva en producción como cuenta de demostración o queda solo en desarrollo (HU-02, HU-03).
- **Proveedor de hosting** del fork; Lovable sigue conectado al repositorio de la organización, no a este fork (HU-05).
- **Canal de recordatorios:** notificación push web, correo o ambos (HU-06).
