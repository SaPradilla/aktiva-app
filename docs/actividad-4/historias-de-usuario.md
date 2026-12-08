# Historias de usuario — Actividad 4

Proyecto: **AKTIVA**, aplicación web para organizar tareas, hábitos y objetivos de estudio con puntos, rachas y un avatar que crece con la constancia.

Hoy la aplicación permite crear y editar tareas, hábitos y objetivos, pero no eliminarlos, desasociarlos de un objetivo ni cambiar la fecha meta de un objetivo. Estas cinco historias cubren esos vacíos de mantenimiento.

**Convenciones del equipo**

- Cada historia se implementa en su propia rama: `feature/hu-0X-descripcion-corta`.
- Los commits mencionan la historia, por ejemplo: `HU-01: agregar botón Eliminar en la hoja de edición`.
- La rama se integra a `main` mediante un *pull request* revisado por otro integrante.
- Una historia está terminada cuando cumple todos sus criterios de aceptación y `npm test` no tiene pruebas nuevas fallando.

| ID | Historia | Prioridad | Estimación | Responsable | Rama |
|----|----------|-----------|------------|-------------|------|
| HU-01 | Eliminar una tarea | Alta | 3 puntos | Andrés Santiago Garcés Pradilla | `feature/hu-01-eliminar-tarea` |
| HU-02 | Eliminar un hábito | Alta | 3 puntos | Integrante 2 (nombre por completar) | `feature/hu-02-eliminar-habito` |
| HU-03 | Quitar una tarea o un hábito de un objetivo | Media | 2 puntos | Integrante 2 (nombre por completar) | `feature/hu-03-desasociar` |
| HU-04 | Eliminar un objetivo | Media | 3 puntos | Integrante 3 (nombre por completar) | `feature/hu-04-eliminar-objetivo` |
| HU-05 | Cambiar la fecha meta de un objetivo | Baja | 2 puntos | Integrante 3 (nombre por completar) | `feature/hu-05-fecha-meta` |

---

## HU-01 — Eliminar una tarea

**Como** estudiante que usa AKTIVA,
**quiero** eliminar una tarea que ya no necesito,
**para** que mi lista de pendientes muestre solo lo que de verdad tengo que hacer.

**Criterios de aceptación**

1. **Dado** que abro la hoja de edición de una tarea pendiente, **cuando** pulso "Eliminar tarea", **entonces** la app me pide confirmación antes de borrarla.
2. **Dado** que confirmo la eliminación, **cuando** vuelvo a Hoy o al detalle de su objetivo, **entonces** la tarea ya no aparece y el avance del objetivo se recalcula sin ella.
3. **Dado** que una tarea fue completada en un día ya cerrado, **cuando** intento eliminarla, **entonces** la app no lo permite, igual que hoy no permite editarla, para no alterar puntos ni rachas pasadas.
4. **Dado** que falla el guardado, **cuando** intento eliminar, **entonces** la tarea sigue en la lista y aparece el aviso de error de guardado.

---

## HU-02 — Eliminar un hábito

**Como** estudiante que usa AKTIVA,
**quiero** eliminar un hábito que dejé de practicar,
**para** que no siga apareciendo cada día en mis hábitos de hoy.

**Criterios de aceptación**

1. **Dado** que abro la hoja de edición de un hábito, **cuando** pulso "Eliminar hábito" y confirmo, **entonces** el hábito desaparece de Hoy, de Mis hábitos y del detalle de su objetivo.
2. **Dado** que el hábito tenía días completados, **cuando** lo elimino, **entonces** mis puntos y mi racha de los días ya cerrados **no** disminuyen, porque lo ya completado se conserva en el historial. Si lo había completado hoy, solo se quita el punto de hoy.
3. **Dado** que cancelo la confirmación, **cuando** cierro el diálogo, **entonces** el hábito sigue igual.

---

## HU-03 — Quitar una tarea o un hábito de un objetivo

**Como** estudiante que usa AKTIVA,
**quiero** desasociar una tarea o un hábito de un objetivo sin eliminarlo,
**para** corregir una asociación equivocada.

**Criterios de aceptación**

1. **Dado** que estoy en el detalle de un objetivo, **cuando** elijo "Quitar del objetivo" en una tarea o un hábito, **entonces** el elemento deja de aparecer en ese objetivo y el porcentaje de avance se recalcula.
2. **Dado** que quité un elemento, **cuando** abro "Asociar tareas o hábitos", **entonces** el elemento aparece disponible para asociarlo de nuevo.
3. **Dado** que quité un elemento, **cuando** voy a Hoy, **entonces** el elemento sigue existiendo y conserva su estado de completado.
4. **Dado** que una tarea fue completada en un día ya cerrado, **cuando** veo el detalle del objetivo, **entonces** no aparece la opción de quitarla, para no alterar el avance de días pasados.

---

## HU-04 — Eliminar un objetivo

**Como** estudiante que usa AKTIVA,
**quiero** eliminar un objetivo que ya no persigo,
**para** mantener ordenada mi lista de objetivos.

**Criterios de aceptación**

1. **Dado** que estoy en el detalle de un objetivo, **cuando** pulso "Eliminar objetivo", **entonces** la app me pide confirmación e indica cuántas tareas y hábitos tiene asociados.
2. **Dado** que confirmo, **cuando** vuelvo a Objetivos, **entonces** el objetivo ya no aparece.
3. **Dado** que el objetivo tenía tareas y hábitos asociados, **cuando** lo elimino, **entonces** esas tareas y hábitos **no** se borran: quedan sin objetivo y siguen en Hoy.
4. **Dado** que elimino el objetivo, **cuando** reviso mis puntos y racha, **entonces** no cambian.

---

## HU-05 — Cambiar la fecha meta de un objetivo

**Como** estudiante que usa AKTIVA,
**quiero** cambiar o quitar la fecha meta de un objetivo,
**para** ajustarla cuando cambian mis plazos académicos.

**Criterios de aceptación**

1. **Dado** que estoy en el detalle de un objetivo, **cuando** toco la fecha meta (o "Agregar fecha meta" si no tiene) y guardo una fecha nueva, **entonces** la etiqueta "Fecha meta" muestra la nueva fecha en el detalle y en la lista de Objetivos.
2. **Dado** que dejo la fecha vacía y guardo, **cuando** vuelvo al objetivo, **entonces** la etiqueta "Fecha meta" ya no se muestra.
3. **Dado** que recargo la página, **cuando** vuelvo al objetivo, **entonces** la fecha guardada se mantiene.
