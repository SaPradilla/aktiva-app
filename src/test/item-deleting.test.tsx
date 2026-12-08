import { EXAMPLE_EMAIL } from "@/lib/seed";
import { useState, type ComponentType, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "@/lib/app-store";
import { EditSheet } from "@/components/constancia/EditSheet";
import { SaveErrorNotice } from "@/components/constancia/SaveError";
import { loadUser, saveUser, setSession } from "@/lib/storage";
import { computeStats, goalProgress } from "@/lib/engine";
import type { UserData } from "@/lib/types";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({ options, useParams: () => ({ goalId: "g1" }) }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => navigate,
}));
import { Route as GoalRoute } from "@/routes/_authenticated.objetivos.$goalId";
import { Route as TodayRoute } from "@/routes/_authenticated.hoy";
const Goal = GoalRoute.options.component as ComponentType;
const Today = TodayRoute.options.component as ComponentType;
const email = EXAMPLE_EMAIL;
const createdAt = "2026-11-02T17:00:00.000Z";
const today = "2026-11-05";

function fixture(): UserData {
  return {
    name: "Ana", email, timezone: "America/Bogota", maxStage: 0, seenBonusWeeks: [],
    goals: [{ id: "g1", title: "Parcial", targetDate: "2026-11-20", createdAt }],
    tasks: [
      { id: "pending", title: "Leer", goalId: "g1", createdAt },
      { id: "done", title: "Resumir", goalId: "g1", createdAt },
      { id: "closed", title: "Repasar", goalId: "g1", createdAt },
    ],
    habits: [
      { id: "on", title: "Estudiar", frequency: "daily", days: [], goalId: "g1", createdAt },
    ],
    completions: [
      { id: "ct", kind: "task", refId: "closed", localDay: "2026-11-04", atUTC: "2026-11-04T17:00:00.000Z" },
      { id: "cd", kind: "task", refId: "done", localDay: today, atUTC: "2026-11-05T16:00:00.000Z" },
      { id: "ch", kind: "habit", refId: "on", localDay: "2026-11-04", atUTC: "2026-11-04T18:00:00.000Z" },
    ],
  };
}

function Harness({ initial }: { initial: string }) {
  const app = useApp();
  const [view, setView] = useState(initial);
  if (!app.hydrated) return null;
  return <>
    <button onClick={() => setView(view === "goal" ? "today" : "goal")}>Cambiar vista</button>
    <button onClick={app.simulateFailure}>Simular fallo de guardado</button>
    <button onClick={() => app.deleteTask("closed")}>Intentar eliminar cerrada</button>
    {view === "today" ? <Today /> : <Goal />}
    <EditSheet />
    {!app.editing && <SaveErrorNotice />}
  </>;
}
async function open(view = "goal", data = fixture()) {
  saveUser(data); setSession(email);
  render(<AppProvider><Harness initial={view} /></AppProvider>);
  await screen.findAllByRole("button", { name: "Estudiar" });
}
function user() { const data = loadUser(email); if (!data) throw new Error("No fixture"); return data; }
function missing(): never { throw new Error("Missing item"); }
function sheet() { return within(screen.getByRole("dialog")); }
function confirmBox() { return within(screen.getByRole("alertdialog")); }
async function closed() { await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument()); }
function progress() { const d = user(); return goalProgress(d.goals[0] ?? missing(), d.tasks, d.habits, d.completions); }
function confirmDelete(label: string) {
  fireEvent.click(sheet().getByRole("button", { name: label }));
  fireEvent.click(confirmBox().getByRole("button", { name: "Eliminar" }));
}

beforeEach(() => { navigate.mockClear(); localStorage.clear(); vi.spyOn(Date, "now").mockReturnValue(new Date("2026-11-05T17:00:00.000Z").getTime()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe("HU-01 Eliminar una tarea", () => {
  it.each(["goal", "today"])("pide confirmación y elimina una tarea pendiente desde %s", async view => {
    await open(view);
    fireEvent.click(screen.getByRole("button", { name: "Leer" }));
    fireEvent.click(sheet().getByRole("button", { name: "Eliminar tarea" }));
    expect(user().tasks).toHaveLength(3);
    fireEvent.click(confirmBox().getByRole("button", { name: "Eliminar" }));
    await closed();
    expect(user().tasks.map(t => t.id)).toEqual(["done", "closed"]);
    expect(screen.queryByRole("button", { name: "Leer" })).not.toBeInTheDocument();
    expect(user().completions).toEqual(fixture().completions);
  });

  it("cancelar la confirmación no borra nada", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Leer" }));
    fireEvent.click(sheet().getByRole("button", { name: "Eliminar tarea" }));
    fireEvent.click(confirmBox().getByRole("button", { name: "Cancelar" }));
    expect(user()).toEqual(fixture());
  });

  it("recalcula el avance del objetivo sin la tarea eliminada", async () => {
    await open();
    expect(progress()).toMatchObject({ totalTasks: 3, completedTasks: 2, percent: 67 });
    fireEvent.click(screen.getByRole("button", { name: "Leer" }));
    confirmDelete("Eliminar tarea");
    await closed();
    expect(progress()).toMatchObject({ totalTasks: 2, completedTasks: 2, percent: 100 });
  });

  it("una tarea completada hoy se elimina junto con su punto de hoy", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Resumir" }));
    confirmDelete("Eliminar tarea");
    await closed();
    expect(user().completions.map(c => c.id)).toEqual(["ct", "ch"]);
    expect(computeStats(user(), today).points).toBe(computeStats(fixture(), today).points - 1);
  });

  it("no elimina una tarea completada en un día cerrado, ni desde la fila ni desde el store", async () => {
    await open();
    fireEvent.click(screen.getByText("Repasar", { exact: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Intentar eliminar cerrada"));
    expect(user()).toEqual(fixture());
  });

  it("si falla el guardado la tarea sigue y aparece el aviso con Reintentar", async () => {
    await open();
    fireEvent.click(screen.getByText("Simular fallo de guardado"));
    fireEvent.click(screen.getByRole("button", { name: "Leer" }));
    confirmDelete("Eliminar tarea");
    expect(user()).toEqual(fixture());
    expect(sheet().getByRole("alert")).toBeVisible();
    fireEvent.click(sheet().getByRole("button", { name: "Reintentar" }));
    await closed();
    expect(user().tasks.some(t => t.id === "pending")).toBe(false);
  });
});

describe("HU-02 Eliminar un hábito", () => {
  it.each(["goal", "today"])("confirma y elimina el hábito desde %s sin bajar puntos ni racha", async view => {
    await open(view);
    const before = computeStats(user(), today);
    fireEvent.click(screen.getAllByRole("button", { name: "Estudiar" })[0] ?? missing());
    confirmDelete("Eliminar hábito");
    await closed();
    expect(user().habits).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Estudiar" })).not.toBeInTheDocument();
    expect(user().completions).toEqual(fixture().completions);
    expect(computeStats(user(), today)).toEqual(before);
    expect(progress().habitCount).toBe(0);
  });

  it("si lo completé hoy solo se quita el punto de hoy", async () => {
    const data = fixture();
    data.completions.push({ id: "hoy", kind: "habit", refId: "on", localDay: today, atUTC: "2026-11-05T16:30:00.000Z" });
    await open("goal", data);
    fireEvent.click(screen.getAllByRole("button", { name: "Estudiar" })[0] ?? missing());
    confirmDelete("Eliminar hábito");
    await closed();
    expect(user().completions.map(c => c.id)).toEqual(["ct", "cd", "ch"]);
    expect(computeStats(user(), today).streak).toBe(computeStats(data, today).streak);
  });

  it("cancelar deja el hábito igual", async () => {
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Estudiar" })[0] ?? missing());
    fireEvent.click(sheet().getByRole("button", { name: "Eliminar hábito" }));
    fireEvent.click(confirmBox().getByRole("button", { name: "Cancelar" }));
    expect(user()).toEqual(fixture());
  });
});

describe("HU-03 Quitar una tarea o un hábito de un objetivo", () => {
  it("quita una tarea del objetivo, recalcula el avance y la deja disponible para asociar", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Quitar Leer del objetivo" }));
    expect(user().tasks.find(t => t.id === "pending")?.goalId).toBeUndefined();
    expect(progress()).toMatchObject({ totalTasks: 2, percent: 100 });
    expect(screen.queryByRole("button", { name: "Leer" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Asociar tareas o hábitos" }));
    expect(sheet().getByText("Leer")).toBeVisible();
    fireEvent.click(sheet().getByRole("button", { name: "Asociar" }));
    expect(user().tasks.find(t => t.id === "pending")?.goalId).toBe("g1");
  });

  it("quita un hábito del objetivo y sigue en Hoy con su historial", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Quitar Estudiar del objetivo" }));
    expect(user().habits[0]?.goalId).toBeUndefined();
    expect(user().completions).toEqual(fixture().completions);
    expect(progress().habitCount).toBe(0);
    fireEvent.click(screen.getByText("Cambiar vista"));
    expect(screen.getAllByRole("button", { name: "Estudiar" })[0]).toBeVisible();
  });

  it("una tarea completada en un día cerrado no se puede quitar del objetivo", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Quitar Repasar del objetivo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar Resumir del objetivo" })).toBeVisible();
  });
});

describe("HU-04 Eliminar un objetivo", () => {
  it("confirma indicando lo asociado, elimina el objetivo, conserva lo asociado y vuelve a Objetivos", async () => {
    await open();
    const before = computeStats(user(), today);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar objetivo" }));
    expect(confirmBox().getByText(/tiene 3 tareas y 1 hábito asociados/)).toBeVisible();
    fireEvent.click(confirmBox().getByRole("button", { name: "Eliminar" }));
    expect(user().goals).toHaveLength(0);
    expect(user().tasks.map(t => t.goalId)).toEqual([undefined, undefined, undefined]);
    expect(user().habits[0]?.goalId).toBeUndefined();
    expect(user().completions).toEqual(fixture().completions);
    expect(computeStats(user(), today)).toEqual(before);
    expect(navigate).toHaveBeenCalledWith({ to: "/objetivos" });
  });

  it("cancelar no elimina el objetivo", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar objetivo" }));
    fireEvent.click(confirmBox().getByRole("button", { name: "Cancelar" }));
    expect(user()).toEqual(fixture());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("si falla el guardado el objetivo sigue y se puede reintentar", async () => {
    await open();
    fireEvent.click(screen.getByText("Simular fallo de guardado"));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar objetivo" }));
    fireEvent.click(confirmBox().getByRole("button", { name: "Eliminar" }));
    expect(user()).toEqual(fixture());
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(user().goals).toHaveLength(0);
    expect(navigate).toHaveBeenCalledWith({ to: "/objetivos" });
  });
});

describe("HU-05 Cambiar la fecha meta de un objetivo", () => {
  it("cambia la fecha meta y se mantiene al recargar", async () => {
    await open();
    expect(screen.getByText(/Fecha meta: /)).toHaveTextContent("20");
    fireEvent.click(screen.getByRole("button", { name: /^Fecha meta: / }));
    expect(sheet().getByLabelText(/Fecha meta/)).toHaveValue("2026-11-20");
    fireEvent.change(sheet().getByLabelText(/Fecha meta/), { target: { value: "2026-12-15" } });
    fireEvent.click(sheet().getByRole("button", { name: "Guardar fecha" }));
    await closed();
    expect(user().goals[0]?.targetDate).toBe("2026-12-15");
    expect(screen.getByText(/Fecha meta: /)).toHaveTextContent("15");
    const persisted = user(); cleanup();
    await open("goal", persisted);
    expect(screen.getByText(/Fecha meta: /)).toHaveTextContent("15");
  });

  it("dejar la fecha vacía quita la etiqueta Fecha meta", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Fecha meta: / }));
    fireEvent.change(sheet().getByLabelText(/Fecha meta/), { target: { value: "" } });
    fireEvent.click(sheet().getByRole("button", { name: "Guardar fecha" }));
    await closed();
    expect(user().goals[0]?.targetDate).toBeUndefined();
    expect(screen.queryByText(/^Fecha meta: /)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar fecha meta" })).toBeVisible();
    expect(user().goals[0]?.title).toBe("Parcial");
  });
});
