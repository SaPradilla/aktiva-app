import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Context,
  type ReactNode,
} from "react";
import { localDayOf } from "./dates";
import { CuentaUsuario } from "./cuenta";
import { motor, type Stats } from "./engine";
import { Habito, RegistroCompletados } from "./models";
import { EXAMPLE_EMAIL, emptyUserData, exampleUserData, newId } from "./seed";
import {
  SaveError,
  getClockOffset,
  getSession,
  loadUser,
  normalizeEmail,
  saveUser,
  setClockOffset,
  setSession,
  simulateNextSaveFailure,
  userExists,
} from "./storage";
import type { UserData } from "./types";

const DAY_MS = 86_400_000;

type Mutator = (d: UserData) => UserData;

interface SaveErrorState {
  retry: () => void;
}

interface AppState {
  hydrated: boolean;
  data: UserData | null;
  stats: Stats | null;
  today: string;
  offsetDays: number;
  now: () => Date;
  saveError: SaveErrorState | null;
  dismissSaveError: () => void;
  celebration: number | null;
  closeCelebration: () => void;
  plusOneKey: number;
  editing: { kind: "task" | "habit"; id: string } | null;
  openEdit: (kind: "task" | "habit", id: string) => void;
  closeEdit: () => void;
  updateTask: (
    id: string,
    input: { title: string; dueDate?: string; goalId?: string },
    onSuccess?: () => void,
  ) => boolean;
  updateHabit: (
    id: string,
    input: { title: string; frequency: "daily" | "specific"; days: number[]; goalId?: string },
    onSuccess?: () => void,
  ) => boolean;
  /** Elimina una tarea pendiente o completada hoy; las de un día cerrado no se tocan. */
  deleteTask: (id: string, onSuccess?: () => void) => boolean;
  /** Elimina un hábito; los días cerrados que completó siguen sumando puntos y racha. */
  deleteHabit: (id: string, onSuccess?: () => void) => boolean;

  register: (name: string, email: string) => "ok" | "exists" | "save";
  login: (email: string) => boolean;
  loginExample: () => void;
  logout: () => void;

  commit: (mutator: Mutator, onSuccess?: () => void) => boolean;
  toggleTask: (taskId: string) => void;
  toggleHabit: (habitId: string) => void;
  addTask: (
    input: { title: string; dueDate?: string; goalId?: string },
    onSuccess?: () => void,
  ) => boolean;
  addHabit: (
    input: { title: string; frequency: "daily" | "specific"; days: number[]; goalId?: string },
    onSuccess?: () => void,
  ) => boolean;
  addGoal: (input: { title: string; targetDate?: string }, onSuccess?: () => void) => boolean;
  /** Cambia solo el nombre del objetivo; la fecha meta y lo asociado no se tocan. */
  renameGoal: (id: string, title: string, onSuccess?: () => void) => boolean;
  associate: (kind: "task" | "habit", id: string, goalId: string) => boolean;
  /** Quita la tarea o el hábito de su objetivo sin eliminarlo; una tarea de un día cerrado no cambia. */
  dissociate: (kind: "task" | "habit", id: string) => boolean;
  /** Elimina el objetivo; sus tareas y hábitos quedan sin objetivo y nada del historial cambia. */
  deleteGoal: (id: string, onSuccess?: () => void) => boolean;
  /** Cambia la fecha meta del objetivo; una fecha vacía la quita. */
  setGoalTargetDate: (id: string, targetDate: string, onSuccess?: () => void) => boolean;
  updateProfile: (patch: Partial<Pick<UserData, "name" | "timezone">>) => boolean;
  markBonusSeen: (weeks: string[]) => void;

  advanceDay: () => void;
  resetExample: () => void;
  simulateFailure: () => void;
}

// The context lives on globalThis so a hot reload of this file reuses the same
// context object; otherwise the provider and the consumers can end up on two
// different copies and useApp() throws "debe usarse dentro de AppProvider".
const globalForCtx = globalThis as unknown as {
  __constanciaAppContext?: Context<AppState | null>;
};
const AppContext =
  globalForCtx.__constanciaAppContext ??
  (globalForCtx.__constanciaAppContext = createContext<AppState | null>(null));

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<UserData | null>(null);
  const [offsetDays, setOffsetDays] = useState(0);
  const [tick, setTick] = useState(0);
  const [saveError, setSaveError] = useState<SaveErrorState | null>(null);
  const [celebration, setCelebration] = useState<number | null>(null);
  const [plusOneKey, setPlusOneKey] = useState(0);
  const [editing, setEditing] = useState<AppState["editing"]>(null);
  const dataRef = useRef<UserData | null>(null);
  dataRef.current = data;

  // Carga inicial desde localStorage (solo en el navegador).
  useEffect(() => {
    setOffsetDays(getClockOffset());
    const email = getSession();
    if (email) {
      const u = loadUser(email);
      if (u) setData(u);
      else setSession(null);
    }
    setHydrated(true);
    const id = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const now = useCallback(() => new Date(Date.now() + offsetDays * DAY_MS), [offsetDays]);

  const today = useMemo(
    () => localDayOf(now(), data?.timezone ?? "America/Bogota"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, data?.timezone, tick],
  );

  const stats = useMemo(() => (data ? motor.estadisticas(data, today) : null), [data, today]);

  // El avatar nunca retrocede: si se alcanza una etapa nueva, se guarda y se celebra.
  useEffect(() => {
    if (!data || !stats) return;
    if (stats.stage > data.maxStage) {
      const next = new CuentaUsuario(data, today).alcanzarEtapa(stats.stage);
      try {
        saveUser(next, { ignoreSimulatedFailure: true });
      } catch {
        return;
      }
      setData(next);
      setCelebration(stats.stage);
    }
  }, [data, stats, today]);

  const commit = useCallback(
    (mutator: Mutator, onSuccess?: () => void): boolean => {
      if (!data) return false;
      const attempt = (): boolean => {
        const current = dataRef.current;
        if (!current) return false;
        const next = mutator(current);
        if (next === current) return false;
        try {
          saveUser(next);
        } catch (e) {
          if (e instanceof SaveError) {
            setSaveError({
              retry: () => {
                setSaveError(null);
                attempt();
              },
            });
            return false;
          }
          throw e;
        }
        setSaveError(null);
        dataRef.current = next;
        setData(next);
        onSuccess?.();
        return true;
      };
      return attempt();
    },
    [data],
  );

  const cuenta = useCallback((d: UserData) => CuentaUsuario.en(d, now()), [now]);

  const toggleTask = useCallback(
    (taskId: string) => {
      if (!data) return;
      const existing = new RegistroCompletados(data.completions).deTarea(taskId);
      if (existing) {
        if (existing.localDay !== today) return; // día cerrado: inmutable
        commit((d) => cuenta(d).quitarCompletado(existing.id));
      } else {
        const at = now();
        commit(
          (d) => cuenta(d).registrarCompletado("task", taskId, newId("c"), at),
          () => setPlusOneKey((k) => k + 1),
        );
      }
    },
    [data, today, commit, now, cuenta],
  );

  const toggleHabit = useCallback(
    (habitId: string) => {
      if (!data) return;
      const habit = data.habits.find((h) => h.id === habitId);
      if (!habit || !Habito.desde(habit).estaProgramadoEn(today)) return;
      const existing = new RegistroCompletados(data.completions).deHabito(habitId, today);
      if (existing) {
        commit((d) => cuenta(d).quitarCompletado(existing.id));
      } else {
        const at = now();
        commit(
          (d) => cuenta(d).registrarCompletado("habit", habitId, newId("c"), at),
          () => setPlusOneKey((k) => k + 1),
        );
      }
    },
    [data, today, commit, now, cuenta],
  );

  const addTask: AppState["addTask"] = useCallback(
    (input, onSuccess) => {
      const createdAt = now().toISOString();
      const id = newId("task");
      return commit((d) => cuenta(d).agregarTarea(id, input, createdAt), onSuccess);
    },
    [commit, now, cuenta],
  );

  const addHabit: AppState["addHabit"] = useCallback(
    (input, onSuccess) => {
      const createdAt = now().toISOString();
      const id = newId("habit");
      return commit((d) => cuenta(d).agregarHabito(id, input, createdAt), onSuccess);
    },
    [commit, now, cuenta],
  );

  const updateTask: AppState["updateTask"] = useCallback(
    (id, input, onSuccess) => {
      if (!input.title.trim()) return false;
      return commit((d) => cuenta(d).editarTarea(id, input), onSuccess);
    },
    [commit, cuenta],
  );

  const updateHabit: AppState["updateHabit"] = useCallback(
    (id, input, onSuccess) => {
      if (!input.title.trim() || (input.frequency === "specific" && input.days.length === 0))
        return false;
      return commit((d) => cuenta(d).editarHabito(id, input), onSuccess);
    },
    [commit, cuenta],
  );

  const deleteTask: AppState["deleteTask"] = useCallback(
    (id, onSuccess) => commit((d) => cuenta(d).eliminarTarea(id), onSuccess),
    [commit, cuenta],
  );

  const deleteHabit: AppState["deleteHabit"] = useCallback(
    (id, onSuccess) => commit((d) => cuenta(d).eliminarHabito(id), onSuccess),
    [commit, cuenta],
  );

  const openEdit = useCallback(
    (kind: "task" | "habit", id: string) => {
      const current = dataRef.current;
      if (!current) return;
      if (kind === "task" && cuenta(current).tareaCerrada(id)) return;
      setSaveError(null);
      setEditing({ kind, id });
    },
    [cuenta],
  );

  const addGoal: AppState["addGoal"] = useCallback(
    (input, onSuccess) => {
      const createdAt = now().toISOString();
      const id = newId("goal");
      return commit((d) => cuenta(d).agregarObjetivo(id, input, createdAt), onSuccess);
    },
    [commit, now, cuenta],
  );

  const renameGoal: AppState["renameGoal"] = useCallback(
    (id, title, onSuccess) => {
      const next = title.trim();
      if (!next) return false;
      return commit((d) => cuenta(d).renombrarObjetivo(id, next), onSuccess);
    },
    [commit, cuenta],
  );

  const associate: AppState["associate"] = useCallback(
    (kind, id, goalId) => commit((d) => cuenta(d).asociar(kind, id, goalId)),
    [commit, cuenta],
  );

  const dissociate: AppState["dissociate"] = useCallback(
    (kind, id) => commit((d) => cuenta(d).desasociar(kind, id)),
    [commit, cuenta],
  );

  const deleteGoal: AppState["deleteGoal"] = useCallback(
    (id, onSuccess) => commit((d) => cuenta(d).eliminarObjetivo(id), onSuccess),
    [commit, cuenta],
  );

  const setGoalTargetDate: AppState["setGoalTargetDate"] = useCallback(
    (id, targetDate, onSuccess) =>
      commit((d) => cuenta(d).cambiarFechaMeta(id, targetDate), onSuccess),
    [commit, cuenta],
  );

  const updateProfile: AppState["updateProfile"] = useCallback(
    (patch) => commit((d) => cuenta(d).actualizarPerfil(patch)),
    [commit, cuenta],
  );

  const markBonusSeen = useCallback(
    (weeks: string[]) => {
      if (!data || weeks.length === 0) return;
      const next = cuenta(data).marcarBonosVistos(weeks);
      try {
        saveUser(next, { ignoreSimulatedFailure: true });
        setData(next);
      } catch {
        /* se reintentará en la próxima visita */
      }
    },
    [data, cuenta],
  );

  const register: AppState["register"] = useCallback((name, email) => {
    if (userExists(email)) return "exists";
    const fresh = emptyUserData(name.trim(), normalizeEmail(email));
    try {
      saveUser(fresh);
    } catch {
      return "save";
    }
    setSession(fresh.email);
    setData(fresh);
    return "ok";
  }, []);

  const login = useCallback((email: string) => {
    const u = loadUser(email);
    if (!u) return false;
    setSession(u.email);
    setData(u);
    return true;
  }, []);

  const loginExample = useCallback(() => {
    let u = loadUser(EXAMPLE_EMAIL);
    if (!u) {
      u = exampleUserData(new Date(Date.now() + offsetDays * DAY_MS));
      saveUser(u, { ignoreSimulatedFailure: true });
    }
    setSession(u.email);
    setData(u);
  }, [offsetDays]);

  const logout = useCallback(() => {
    setSession(null);
    setData(null);
    setSaveError(null);
  }, []);

  const advanceDay = useCallback(() => {
    const next = offsetDays + 1;
    setClockOffset(next);
    setOffsetDays(next);
  }, [offsetDays]);

  const resetExample = useCallback(() => {
    setClockOffset(0);
    setOffsetDays(0);
    const u = exampleUserData(new Date());
    saveUser(u, { ignoreSimulatedFailure: true });
    setSession(u.email);
    setSaveError(null);
    setData(u);
  }, []);

  const value: AppState = {
    hydrated,
    data,
    stats,
    today,
    offsetDays,
    now,
    saveError,
    dismissSaveError: () => setSaveError(null),
    celebration,
    closeCelebration: () => setCelebration(null),
    plusOneKey,
    editing,
    openEdit,
    closeEdit: () => {
      setEditing(null);
      setSaveError(null);
    },
    updateTask,
    updateHabit,
    deleteTask,
    deleteHabit,
    register,
    login,
    loginExample,
    logout,
    commit,
    toggleTask,
    toggleHabit,
    addTask,
    addHabit,
    addGoal,
    renameGoal,
    associate,
    dissociate,
    deleteGoal,
    setGoalTargetDate,
    updateProfile,
    markBonusSeen,
    advanceDay,
    resetExample,
    simulateFailure: simulateNextSaveFailure,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp debe usarse dentro de AppProvider");
  return ctx;
}
