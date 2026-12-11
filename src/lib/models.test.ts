import { describe, expect, it } from "vitest";
import { gamification } from "@/config/gamification";
import { CuentaUsuario } from "./cuenta";
import { MotorGamificacion } from "./engine";
import { Accion, Habito, Objetivo, RegistroCompletados, Tarea } from "./models";
import { emptyUserData } from "./seed";
import { RepositorioLocal, SaveError } from "./storage";
import type { Completion } from "./types";

const HOY = "2026-03-11";
const c = (refId: string, localDay: string, kind: "task" | "habit" = "task"): Completion => ({
  id: `c_${refId}_${localDay}`,
  kind,
  refId,
  localDay,
  atUTC: `${localDay}T15:00:00.000Z`,
});

describe("Accion: Tarea y Habito", () => {
  const tarea = Tarea.desde({ id: "t1", title: "Informe", goalId: "g1", createdAt: "" });
  const habito = Habito.desde({
    id: "h1",
    title: "Leer",
    frequency: "specific",
    days: [0, 2],
    createdAt: "",
  });

  it("comparten la base Accion y responden según su tipo", () => {
    const acciones: Accion[] = [tarea, habito];
    expect(acciones.map((a) => a.tipo)).toEqual(["task", "habit"]);
    expect(acciones.map((a) => a.estaProgramadoEn(HOY))).toEqual([true, true]);
    expect(habito.estaProgramadoEn("2026-03-12")).toBe(false);
    expect(tarea.perteneceA("g1")).toBe(true);
  });

  it("la tarea se completa una vez; el hábito, una vez por día", () => {
    const registro = new RegistroCompletados([c("t1", "2026-03-09"), c("h1", HOY, "habit")]);
    expect(tarea.completadoEn(registro)?.localDay).toBe("2026-03-09");
    expect(tarea.estaCerradaEn(registro, HOY)).toBe(true);
    expect(habito.completadoEn(registro, HOY)).toBeDefined();
    expect(habito.completadoEn(registro, "2026-03-09")).toBeUndefined();
  });
});

describe("MotorGamificacion", () => {
  it("usa las reglas que recibe sin cambiar su lógica", () => {
    const exigente = new MotorGamificacion({ ...gamification, minTareasRacha: 3 });
    const normal = new MotorGamificacion();
    const registro = new RegistroCompletados([c("a", "2026-03-10"), c("b", "2026-03-10")]);
    expect(normal.rachaActual(registro, HOY)).toBe(1);
    expect(exigente.rachaActual(registro, HOY)).toBe(0);
    expect(normal.puntos(registro, HOY)).toBe(2);
  });
});

describe("Objetivo", () => {
  it("calcula el progreso desde el historial", () => {
    const objetivo = Objetivo.desde({ id: "g1", title: "Semestre", createdAt: "" });
    const tareas = [
      { id: "t1", title: "A", goalId: "g1", createdAt: "" },
      { id: "t2", title: "B", goalId: "g1", createdAt: "" },
    ];
    const progreso = objetivo.progreso(tareas, [], new RegistroCompletados([c("t1", HOY)]));
    expect(progreso.percent).toBe(50);
  });
});

describe("CuentaUsuario", () => {
  it("devuelve los mismos datos cuando la regla no permite el cambio", () => {
    const datos = {
      ...emptyUserData("Ana", "ana@x.co"),
      tasks: [{ id: "t1", title: "Cerrada", createdAt: "" }],
      completions: [c("t1", "2026-03-09")],
    };
    const cuenta = new CuentaUsuario(datos, HOY);
    expect(cuenta.eliminarTarea("t1")).toBe(datos);
    expect(cuenta.editarTarea("t1", { title: "Otro" })).toBe(datos);
    expect(cuenta.eliminarObjetivo("no-existe")).toBe(datos);
    expect(cuenta.agregarTarea("t2", { title: "  Nueva " }, "").tasks[1]?.title).toBe("Nueva");
  });
});

describe("RepositorioLocal", () => {
  it("guarda y carga en el almacenamiento que recibe", () => {
    const mapa = new Map<string, string>();
    const almacen = {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => void mapa.set(k, v),
      removeItem: (k: string) => void mapa.delete(k),
    } as unknown as Storage;
    const repo = new RepositorioLocal(() => almacen);
    repo.guardarUsuario(emptyUserData("Ana", "ana@x.co"));
    expect(repo.cargarUsuario(" ANA@x.co ")?.name).toBe("Ana");
    repo.simularFalloSiguienteGuardado();
    expect(() => repo.guardarUsuario(emptyUserData("Ana", "ana@x.co"))).toThrow(SaveError);
  });
});
