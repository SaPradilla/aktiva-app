import { gamification } from "@/config/gamification";
import { addDays, weekStart } from "./dates";
import { Habito, Objetivo, RegistroCompletados, type ProgresoObjetivo } from "./models";
import type { Completion, Goal, Habit, Task, UserData } from "./types";

export interface Stats {
  points: number;
  streak: number;
  stage: number;
  displayStage: number;
  todayCount: number;
  weekCount: number;
  streakReset: boolean;
  bonusWeeks: string[];
}

export type GoalProgress = ProgresoObjetivo;

type Ampliar<T> = T extends number
  ? number
  : T extends string
    ? string
    : T extends readonly (infer U)[]
      ? readonly Ampliar<U>[]
      : T;

export type ReglasGamificacion = {
  readonly [K in keyof typeof gamification]: Ampliar<(typeof gamification)[K]>;
};

export class MotorGamificacion {
  constructor(private readonly reglas: ReglasGamificacion = gamification) {}

  diaCuentaParaRacha(cantidad: number): boolean {
    return cantidad >= this.reglas.minTareasRacha;
  }

  rachaHasta(conteos: Map<string, number>, ultimoDiaCerrado: string): number {
    let racha = 0;
    let dia = ultimoDiaCerrado;
    while (this.diaCuentaParaRacha(conteos.get(dia) ?? 0)) {
      racha++;
      dia = addDays(dia, -1);
    }
    return racha;
  }

  rachaActual(registro: RegistroCompletados, hoy: string): number {
    return this.rachaHasta(registro.hasta(hoy).porDia(), addDays(hoy, -1));
  }

  rachaReiniciada(registro: RegistroCompletados, hoy: string): boolean {
    const conteos = registro.hasta(hoy).porDia();
    if (this.diaCuentaParaRacha(conteos.get(addDays(hoy, -1)) ?? 0)) return false;
    return this.rachaHasta(conteos, addDays(hoy, -2)) > 0;
  }

  semanasConBono(registro: RegistroCompletados, hoy: string): string[] {
    const porSemana = new Map<string, number>();
    for (const c of registro.hasta(hoy).lista) {
      const lunes = weekStart(c.localDay);
      porSemana.set(lunes, (porSemana.get(lunes) ?? 0) + 1);
    }
    const resultado: string[] = [];
    for (const [lunes, cantidad] of porSemana) {
      if (addDays(lunes, 6) < hoy && cantidad >= this.reglas.metaSemanalTareas)
        resultado.push(lunes);
    }
    return resultado.sort();
  }

  puntos(registro: RegistroCompletados, hoy: string): number {
    const base = registro.hasta(hoy).cantidad * this.reglas.puntosPorTarea;
    const bono = this.semanasConBono(registro, hoy).length * this.reglas.puntosMetaSemanal;
    return Math.max(0, base + bono);
  }

  etapaPara(puntos: number): number {
    return this.reglas.umbralesAvatar.filter((t) => puntos >= t).length;
  }

  puntosParaSiguienteEtapa(etapa: number, puntos: number): number | null {
    if (etapa >= this.reglas.umbralesAvatar.length) return null;
    return Math.max(0, (this.reglas.umbralesAvatar[etapa] ?? 0) - puntos);
  }

  completadosSemana(registro: RegistroCompletados, hoy: string): number {
    return registro.hasta(hoy).desde(weekStart(hoy));
  }

  estadisticas(datos: UserData, hoy: string): Stats {
    const registro = new RegistroCompletados(datos.completions);
    const puntos = this.puntos(registro, hoy);
    const etapa = this.etapaPara(puntos);
    return {
      points: puntos,
      streak: this.rachaActual(registro, hoy),
      stage: etapa,
      displayStage: Math.max(etapa, datos.maxStage),
      todayCount: registro.delDia(hoy),
      weekCount: this.completadosSemana(registro, hoy),
      streakReset: this.rachaReiniciada(registro, hoy),
      bonusWeeks: this.semanasConBono(registro, hoy),
    };
  }
}

export const motor = new MotorGamificacion();

export function countsByDay(completions: Completion[]): Map<string, number> {
  return new RegistroCompletados(completions).porDia();
}

export function dayCountsForStreak(count: number) {
  return motor.diaCuentaParaRacha(count);
}

export function streakEndingAt(counts: Map<string, number>, lastClosedDay: string): number {
  return motor.rachaHasta(counts, lastClosedDay);
}

export function currentStreak(completions: Completion[], today: string): number {
  return motor.rachaActual(new RegistroCompletados(completions), today);
}

export function streakJustReset(completions: Completion[], today: string): boolean {
  return motor.rachaReiniciada(new RegistroCompletados(completions), today);
}

export function bonusWeeks(completions: Completion[], today: string): string[] {
  return motor.semanasConBono(new RegistroCompletados(completions), today);
}

export function totalPoints(completions: Completion[], today: string): number {
  return motor.puntos(new RegistroCompletados(completions), today);
}

export function stageForPoints(points: number): number {
  return motor.etapaPara(points);
}

export function currentWeekCount(completions: Completion[], today: string): number {
  return motor.completadosSemana(new RegistroCompletados(completions), today);
}

export function todayCount(completions: Completion[], today: string): number {
  return new RegistroCompletados(completions).delDia(today);
}

export function isHabitScheduled(habit: Habit, day: string): boolean {
  return Habito.desde(habit).estaProgramadoEn(day);
}

export function taskCompletion(completions: Completion[], taskId: string) {
  return new RegistroCompletados(completions).deTarea(taskId);
}

export function habitCompletion(completions: Completion[], habitId: string, day: string) {
  return new RegistroCompletados(completions).deHabito(habitId, day);
}

export function habitCompletionCount(completions: Completion[], habitId: string) {
  return new RegistroCompletados(completions).vecesHabito(habitId);
}

export function goalProgress(
  goal: Goal,
  tasks: Task[],
  habits: Habit[],
  completions: Completion[],
): GoalProgress {
  return Objetivo.desde(goal).progreso(tasks, habits, new RegistroCompletados(completions));
}

export function computeStats(data: UserData, today: string): Stats {
  return motor.estadisticas(data, today);
}

export function pointsToNextStage(stage: number, points: number): number | null {
  return motor.puntosParaSiguienteEtapa(stage, points);
}
