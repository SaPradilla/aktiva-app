import { addDays, weekdayIndex } from "./dates";
import type { Completion, Goal, Habit, HabitSchedule, Task } from "./types";

export class RegistroCompletados {
  constructor(private readonly completados: readonly Completion[]) {}

  hasta(dia: string): RegistroCompletados {
    return new RegistroCompletados(this.completados.filter((c) => c.localDay <= dia));
  }

  get lista(): readonly Completion[] {
    return this.completados;
  }

  get cantidad(): number {
    return this.completados.length;
  }

  delDia(dia: string): number {
    return this.completados.filter((c) => c.localDay === dia).length;
  }

  desde(dia: string): number {
    return this.completados.filter((c) => c.localDay >= dia).length;
  }

  porDia(): Map<string, number> {
    const m = new Map<string, number>();
    for (const c of this.completados) m.set(c.localDay, (m.get(c.localDay) ?? 0) + 1);
    return m;
  }

  deTarea(tareaId: string): Completion | undefined {
    return this.completados.find((c) => c.kind === "task" && c.refId === tareaId);
  }

  deHabito(habitoId: string, dia: string): Completion | undefined {
    return this.completados.find(
      (c) => c.kind === "habit" && c.refId === habitoId && c.localDay === dia,
    );
  }

  vecesHabito(habitoId: string): number {
    return this.completados.filter((c) => c.kind === "habit" && c.refId === habitoId).length;
  }
}

export abstract class Accion {
  abstract readonly tipo: "task" | "habit";

  protected constructor(
    readonly id: string,
    readonly titulo: string,
    readonly objetivoId: string | undefined,
    readonly creadoEn: string,
  ) {}

  abstract completadoEn(registro: RegistroCompletados, dia: string): Completion | undefined;

  abstract estaProgramadoEn(dia: string): boolean;

  perteneceA(objetivoId: string): boolean {
    return this.objetivoId === objetivoId;
  }
}

export class Tarea extends Accion {
  readonly tipo = "task" as const;

  constructor(private readonly datos: Task) {
    super(datos.id, datos.title, datos.goalId, datos.createdAt);
  }

  static desde(datos: Task): Tarea {
    return new Tarea(datos);
  }

  get fechaLimite(): string | undefined {
    return this.datos.dueDate;
  }

  completadoEn(registro: RegistroCompletados): Completion | undefined {
    return registro.deTarea(this.id);
  }

  estaProgramadoEn(): boolean {
    return true;
  }

  estaCerradaEn(registro: RegistroCompletados, hoy: string): boolean {
    const completado = this.completadoEn(registro);
    return completado !== undefined && completado.localDay !== hoy;
  }

  aDatos(): Task {
    return this.datos;
  }
}

export class Habito extends Accion {
  readonly tipo = "habit" as const;

  constructor(private readonly datos: Habit) {
    super(datos.id, datos.title, datos.goalId, datos.createdAt);
  }

  static desde(datos: Habit): Habito {
    return new Habito(datos);
  }

  get frecuencia(): Habit["frequency"] {
    return this.datos.frequency;
  }

  get dias(): number[] {
    return this.datos.days;
  }

  horarioEn(dia: string): Pick<Habit, "frequency" | "days"> {
    return (
      [...(this.datos.scheduleHistory ?? [])]
        .filter((s) => s.effectiveFrom <= dia)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? this.datos
    );
  }

  estaProgramadoEn(dia: string): boolean {
    const horario = this.horarioEn(dia);
    if (horario.frequency === "daily") return true;
    return horario.days.includes(weekdayIndex(dia));
  }

  completadoEn(registro: RegistroCompletados, dia: string): Completion | undefined {
    return registro.deHabito(this.id, dia);
  }

  historialRevisado(frecuencia: Habit["frequency"], dias: number[], hoy: string): HabitSchedule[] {
    const incluyeHoy = frecuencia === "daily" || dias.includes(weekdayIndex(hoy));
    const effectiveFrom = incluyeHoy ? hoy : addDays(hoy, 1);
    const anterior = this.datos.scheduleHistory ?? [
      { frequency: this.datos.frequency, days: [...this.datos.days], effectiveFrom: "" },
    ];
    return [
      ...anterior.filter((s) => s.effectiveFrom < effectiveFrom),
      {
        frequency: frecuencia,
        days: frecuencia === "daily" ? [] : [...dias].sort((a, b) => a - b),
        effectiveFrom,
      },
    ];
  }

  aDatos(): Habit {
    return this.datos;
  }
}

export interface ProgresoObjetivo {
  totalTasks: number;
  completedTasks: number;
  habitCount: number;
  habitInstances: number;
  actions: number;
  percent: number | null;
  empty: boolean;
}

export class Objetivo {
  constructor(private readonly datos: Goal) {}

  static desde(datos: Goal): Objetivo {
    return new Objetivo(datos);
  }

  get id(): string {
    return this.datos.id;
  }

  get titulo(): string {
    return this.datos.title;
  }

  get fechaMeta(): string | undefined {
    return this.datos.targetDate;
  }

  progreso(tareas: Task[], habitos: Habit[], registro: RegistroCompletados): ProgresoObjetivo {
    const propias = tareas.map(Tarea.desde).filter((t) => t.perteneceA(this.id));
    const habitosPropios = habitos.map(Habito.desde).filter((h) => h.perteneceA(this.id));
    const completedTasks = propias.filter((t) => t.completadoEn(registro)).length;
    const habitInstances = habitosPropios.reduce((suma, h) => suma + registro.vecesHabito(h.id), 0);
    const empty = propias.length === 0 && habitosPropios.length === 0;
    let percent: number | null;
    if (propias.length > 0) percent = Math.round((completedTasks / propias.length) * 100);
    else if (habitosPropios.length > 0) percent = null;
    else percent = 0;
    return {
      totalTasks: propias.length,
      completedTasks,
      habitCount: habitosPropios.length,
      habitInstances,
      actions: completedTasks + habitInstances,
      percent,
      empty,
    };
  }

  aDatos(): Goal {
    return this.datos;
  }
}
