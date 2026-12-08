import { localDayOf } from "./dates";
import { Habito, RegistroCompletados } from "./models";
import type { Completion, Goal, Habit, Task, UserData } from "./types";

export type TipoAccion = "task" | "habit";

export interface DatosTarea {
  title: string;
  dueDate?: string;
  goalId?: string;
}

export interface DatosHabito {
  title: string;
  frequency: Habit["frequency"];
  days: number[];
  goalId?: string;
}

export class CuentaUsuario {
  constructor(
    private readonly datos: UserData,
    private readonly hoy: string,
  ) {}

  static en(datos: UserData, ahora: Date): CuentaUsuario {
    return new CuentaUsuario(datos, localDayOf(ahora, datos.timezone));
  }

  private get registro(): RegistroCompletados {
    return new RegistroCompletados(this.datos.completions);
  }

  tareaCerrada(id: string): boolean {
    const completado = this.registro.deTarea(id);
    return completado !== undefined && completado.localDay !== this.hoy;
  }

  registrarCompletado(tipo: TipoAccion, refId: string, id: string, en: Date): UserData {
    const lista: Array<Task | Habit> = tipo === "task" ? this.datos.tasks : this.datos.habits;
    const completado: Completion = {
      id,
      kind: tipo,
      refId,
      localDay: localDayOf(en, this.datos.timezone),
      atUTC: en.toISOString(),
      title: lista.find((i) => i.id === refId)?.title,
    };
    return { ...this.datos, completions: [...this.datos.completions, completado] };
  }

  quitarCompletado(id: string): UserData {
    return { ...this.datos, completions: this.datos.completions.filter((c) => c.id !== id) };
  }

  agregarTarea(id: string, entrada: DatosTarea, creadoEn: string): UserData {
    const tarea: Task = {
      id,
      title: entrada.title.trim(),
      dueDate: entrada.dueDate || undefined,
      goalId: entrada.goalId || undefined,
      createdAt: creadoEn,
    };
    return { ...this.datos, tasks: [...this.datos.tasks, tarea] };
  }

  editarTarea(id: string, entrada: DatosTarea): UserData {
    if (!this.datos.tasks.some((t) => t.id === id) || this.tareaCerrada(id)) return this.datos;
    return {
      ...this.datos,
      tasks: this.datos.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              title: entrada.title.trim(),
              dueDate: entrada.dueDate || undefined,
              goalId: entrada.goalId || undefined,
            }
          : t,
      ),
    };
  }

  eliminarTarea(id: string): UserData {
    if (!this.datos.tasks.some((t) => t.id === id) || this.tareaCerrada(id)) return this.datos;
    const completado = this.registro.deTarea(id);
    return {
      ...this.datos,
      tasks: this.datos.tasks.filter((t) => t.id !== id),
      completions: this.datos.completions.filter((c) => c !== completado),
    };
  }

  agregarHabito(id: string, entrada: DatosHabito, creadoEn: string): UserData {
    const habito: Habit = {
      id,
      title: entrada.title.trim(),
      frequency: entrada.frequency,
      days: entrada.frequency === "daily" ? [] : [...entrada.days].sort(),
      goalId: entrada.goalId || undefined,
      createdAt: creadoEn,
    };
    return { ...this.datos, habits: [...this.datos.habits, habito] };
  }

  editarHabito(id: string, entrada: DatosHabito): UserData {
    if (!this.datos.habits.some((h) => h.id === id)) return this.datos;
    return {
      ...this.datos,
      habits: this.datos.habits.map((h) => {
        if (h.id !== id) return h;
        const days = entrada.frequency === "daily" ? [] : [...entrada.days].sort((a, b) => a - b);
        const siguiente = { ...h, frequency: entrada.frequency, days };
        const actual = Habito.desde(h);
        const cambio =
          h.frequency !== entrada.frequency ||
          h.days.join(",") !== days.join(",") ||
          Habito.desde({ ...siguiente, scheduleHistory: undefined }).estaProgramadoEn(this.hoy) !==
            actual.estaProgramadoEn(this.hoy);
        return {
          ...siguiente,
          title: entrada.title.trim(),
          goalId: entrada.goalId || undefined,
          scheduleHistory: cambio
            ? actual.historialRevisado(entrada.frequency, days, this.hoy)
            : h.scheduleHistory,
        };
      }),
    };
  }

  eliminarHabito(id: string): UserData {
    if (!this.datos.habits.some((h) => h.id === id)) return this.datos;
    return {
      ...this.datos,
      habits: this.datos.habits.filter((h) => h.id !== id),
      completions: this.datos.completions.filter(
        (c) => !(c.kind === "habit" && c.refId === id && c.localDay === this.hoy),
      ),
    };
  }

  agregarObjetivo(
    id: string,
    entrada: { title: string; targetDate?: string },
    creadoEn: string,
  ): UserData {
    const objetivo: Goal = {
      id,
      title: entrada.title.trim(),
      targetDate: entrada.targetDate || undefined,
      createdAt: creadoEn,
    };
    return { ...this.datos, goals: [...this.datos.goals, objetivo] };
  }

  private cambiarObjetivo(id: string, cambio: (g: Goal) => Goal): UserData {
    if (!this.datos.goals.some((g) => g.id === id)) return this.datos;
    return { ...this.datos, goals: this.datos.goals.map((g) => (g.id === id ? cambio(g) : g)) };
  }

  renombrarObjetivo(id: string, titulo: string): UserData {
    return this.cambiarObjetivo(id, (g) => ({ ...g, title: titulo }));
  }

  cambiarFechaMeta(id: string, fecha: string): UserData {
    return this.cambiarObjetivo(id, (g) => ({ ...g, targetDate: fecha || undefined }));
  }

  eliminarObjetivo(id: string): UserData {
    if (!this.datos.goals.some((g) => g.id === id)) return this.datos;
    return {
      ...this.datos,
      goals: this.datos.goals.filter((g) => g.id !== id),
      tasks: this.datos.tasks.map((t) => (t.goalId === id ? { ...t, goalId: undefined } : t)),
      habits: this.datos.habits.map((h) => (h.goalId === id ? { ...h, goalId: undefined } : h)),
    };
  }

  asociar(tipo: TipoAccion, id: string, objetivoId: string): UserData {
    return tipo === "task"
      ? {
          ...this.datos,
          tasks: this.datos.tasks.map((t) => (t.id === id ? { ...t, goalId: objetivoId } : t)),
        }
      : {
          ...this.datos,
          habits: this.datos.habits.map((h) => (h.id === id ? { ...h, goalId: objetivoId } : h)),
        };
  }

  desasociar(tipo: TipoAccion, id: string): UserData {
    if (tipo === "habit") {
      return {
        ...this.datos,
        habits: this.datos.habits.map((h) => (h.id === id ? { ...h, goalId: undefined } : h)),
      };
    }
    if (this.tareaCerrada(id)) return this.datos;
    return {
      ...this.datos,
      tasks: this.datos.tasks.map((t) => (t.id === id ? { ...t, goalId: undefined } : t)),
    };
  }

  actualizarPerfil(cambios: Partial<Pick<UserData, "name" | "timezone">>): UserData {
    return { ...this.datos, ...cambios };
  }

  marcarBonosVistos(semanas: string[]): UserData {
    return {
      ...this.datos,
      seenBonusWeeks: Array.from(new Set([...this.datos.seenBonusWeeks, ...semanas])),
    };
  }

  alcanzarEtapa(etapa: number): UserData {
    return { ...this.datos, maxStage: etapa };
  }
}
