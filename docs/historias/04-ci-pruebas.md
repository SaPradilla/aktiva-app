## [DEVOPS][CI] Pipeline de CI en GitHub Actions y entorno de pruebas funcional

> Ejecutar tipos, lint, pruebas y build en cada push y pull request del fork, y arreglar el entorno de pruebas, que hoy deja 27 pruebas fallando.

**Contexto:** El fork `SaPradilla/aktiva-app` no tiene CI. Al ejecutar `npm test` localmente, `src/test/goal-detail.test.tsx` y `src/test/item-editing.test.tsx` (27 pruebas) fallan con `TypeError: Cannot read properties of undefined (reading 'clear')`: `localStorage` no existe en el entorno de Vitest. Así, cambios como el de la frecuencia de hábitos no quedan cubiertos por pruebas de interfaz. Antes de cambiar la persistencia (HU-03) hace falta esta red de seguridad.
**Fuera de alcance:** despliegue (HU-05) y pruebas end-to-end en navegador real.
**Dependencias:** ninguna.

---

### Tarea 1 — Diagnosticar y arreglar la falta de `localStorage` en Vitest

La causa raíz no está confirmada. Primero hay que revisar `vitest.config.ts` y `src/test/setup.ts`: si el `environment` es `jsdom` o `happy-dom` y si el archivo de setup reemplaza `globalThis.localStorage`. También influye la versión de Node: en Node 22 o superior existe un `localStorage` global experimental que puede quedar `undefined` y tapar el de jsdom. Con la causa identificada, se corrige en la configuración (entorno explícito o un `localStorage` en memoria en `setup.ts`) sin tocar las pruebas.

**DoD:**
1. `npm test` termina con 0 pruebas fallidas en local.
2. La causa raíz queda escrita en el mensaje del commit.

### Tarea 2 — Workflow de GitHub Actions

Crear `.github/workflows/ci.yml`, que se ejecuta en `push` a `main` y en cada `pull_request`. Los pasos son `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm test` y `npm run build`, con caché de npm y la versión de Node fijada en `.nvmrc`. El repositorio tiene `package-lock.json` y `bun.lock`: se decide un solo gestor y se borra el otro lockfile para que CI y local instalen lo mismo.

**Depende de:** Tarea 1 (si no, el workflow nace en rojo).

**DoD:**
1. Un pull request con un error de tipos queda marcado en rojo en GitHub.
2. El workflow completo dura menos de 5 minutos con caché.
3. Solo queda un lockfile en el repositorio.

### Tarea 3 — Proteger `main` en el fork

Activar la protección de rama en `main`: CI obligatorio para hacer merge y sin force push. Esto sigue además la advertencia de `AGENTS.md` sobre no reescribir el historial publicado.

**Depende de:** Tarea 2.

**DoD:**
1. Un pull request con CI fallido no se puede fusionar.
2. `git push --force` a `main` es rechazado por GitHub.

---

### Criterios de Aceptación

1. **[Pruebas]** La suite completa pasa en local y en CI.
2. **[CI]** Cada pull request muestra el resultado de tipos, lint, pruebas y build.
3. **[Reproducibilidad]** Un único lockfile y una versión de Node fijada.
4. **[Rama]** `main` exige CI en verde y no acepta force push.

---

### Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Owner |
|--------|-------------|---------|------------|-------|
| `npm run lint` tiene errores acumulados y bloquea el primer workflow | Alta | Bajo | Corregirlos en un pull request aparte o empezar con lint como advertencia y endurecerlo después | DevOps |
| Lovable sigue empujando cambios al repositorio de la organización y el fork diverge | Media | Medio | Definir si el fork reemplaza al repositorio original o se sincroniza desde `upstream` | Equipo |
