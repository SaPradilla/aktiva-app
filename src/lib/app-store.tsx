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
import type { User } from "@supabase/supabase-js";
import { RepositorioSupabase } from "./repositorio-supabase";
import { getSupabase, supabaseForUser } from "./supabase";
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
} from "./storage";
import type { UserData } from "./types";

const DAY_MS = 86_400_000;

type Mutator = (d: UserData) => UserData;

interface SaveErrorState {
  retry: () => void;
}

type RegisterResult = "ok" | "exists" | "invalid-email" | "save" | "confirm" | "unconfigured";
type LoginResult = "ok" | "invalid" | "unconfigured";

interface PendingSave {
  mutator: Mutator;
  onSuccess: (() => void) | undefined;
  background: boolean;
}

interface RemoteAccount {
  id: string;
  repo: RepositorioSupabase;
  ready: Promise<boolean>;
  saves: Promise<void>;
  pending: PendingSave[];
  recovering: boolean;
  signingOut: boolean;
}

function isVersionConflict(error: unknown): boolean {
  if (!(error instanceof SaveError)) return false;
  const cause: unknown = error.cause;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "40001";
}

interface AppState {
  loadError: boolean;
  retryLoad: () => void;
  isExample: boolean;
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

  register: (name: string, email: string, password: string) => Promise<RegisterResult>;
  login: (email: string, password: string) => Promise<LoginResult>;
  loginExample: () => void;
  logout: () => Promise<boolean>;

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
  const remote = useRef<RemoteAccount | null>(null);
  const demo = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const publish = useCallback((next: UserData | null) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const clearAccount = useCallback(() => {
    remote.current = null;
    publish(null);
    setSaveError(null);
    setEditing(null);
    setCelebration(null);
    setPlusOneKey(0);
  }, [publish]);

  const loadAccount = useCallback((user?: User): Promise<boolean> => {
    if (demo.current) return Promise.resolve(true);
    if (user && remote.current?.id === user.id) return remote.current.ready;
    clearAccount();
    setOffsetDays(0);
    setLoadError(false);
    if (!user) {
      setHydrated(true);
      return Promise.resolve(true);
    }

    setHydrated(false);
    const client = getSupabase()!;
    const repo = new RepositorioSupabase(supabaseForUser(client, user.id), user.id);
    const account: RemoteAccount = {
      id: user.id,
      repo,
      saves: Promise.resolve(),
      pending: [],
      recovering: false,
      signingOut: false,
      ready: Promise.resolve().then(async () => {
        try {
          let initial = await repo.cargar();
          if (remote.current !== account) return false;
          if (!initial) {
            const name = user.user_metadata["name"];
            initial = emptyUserData(typeof name === "string" ? name : "", user.email ?? "");
            try {
              await repo.guardar(initial);
            } catch (error) {
              if (!isVersionConflict(error)) throw error;
              initial = await repo.cargar();
              if (!initial) throw error;
            }
          }
          if (remote.current !== account) return false;
          publish(initial);
          setHydrated(true);
          return true;
        } catch {
          if (remote.current === account) setLoadError(true);
          return false;
        }
      }),
    };
    remote.current = account;
    return account.ready;
  }, [clearAccount, publish]);

  useEffect(() => {
    let active = true;
    let authEvents = 0;
    let subscription: { unsubscribe: () => void } | undefined;
    setHydrated(false);
    setLoadError(false);
    try {
      const email = getSession();
      const example = email === EXAMPLE_EMAIL ? loadUser(email) : null;
      demo.current = Boolean(example);
      if (example) {
        publish(example);
        setOffsetDays(getClockOffset());
        setHydrated(true);
      } else {
        if (email) setSession(null);
        const client = getSupabase();
        if (!client) {
          void loadAccount();
        } else {
          subscription = client.auth.onAuthStateChange((event, session) => {
            if (!active || demo.current || event === "INITIAL_SESSION") return;
            authEvents++;
            void loadAccount(session?.user);
          }).data.subscription;
          void client.auth.getSession().then(({ data, error }) => {
            if (!active || authEvents || demo.current) return;
            if (error) setLoadError(true);
            else void loadAccount(data.session?.user);
          }).catch(() => {
            if (active && !authEvents && !demo.current) setLoadError(true);
          });
        }
      }
    } catch {
      setLoadError(true);
    }
    const id = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => {
      active = false;
      remote.current = null;
      subscription?.unsubscribe();
      window.clearInterval(id);
    };
  }, [loadAccount, loadAttempt, publish]);

  const now = useCallback(() => new Date(Date.now() + offsetDays * DAY_MS), [offsetDays]);

  const today = useMemo(
    () => localDayOf(now(), data?.timezone ?? "America/Bogota"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, data?.timezone, tick],
  );

  const stats = useMemo(() => (data ? motor.estadisticas(data, today) : null), [data, today]);

  const commit = useCallback(
    (mutator: Mutator, onSuccess?: () => void, background = false): boolean => {
      const before = dataRef.current;
      const account = remote.current;
      if (!before || account?.signingOut || account?.recovering) return false;
      const next = mutator(before);
      if (next === before) return false;

      if (!account) {
        try {
          saveUser(next, { ignoreSimulatedFailure: background });
        } catch (error) {
          if (!(error instanceof SaveError)) throw error;
          if (!background) setSaveError({ retry: () => {
            setSaveError(null);
            commit(mutator, onSuccess);
          } });
          return false;
        }
        if (!background) setSaveError(null);
        publish(next);
        onSuccess?.();
        return true;
      }

      const entry = { mutator, onSuccess, background };
      account.pending.push(entry);
      if (!background) setSaveError(null);
      publish(next);
      account.saves = account.saves.then(async () => {
        if (remote.current !== account || account.pending[0] !== entry) return;
        try {
          await account.repo.guardar(next);
        } catch (error) {
          if (remote.current !== account) return;
          // Later snapshots depend on the failed write. Invalidate them together.
          const failed = account.pending.splice(0);
          publish(before);
          const retry = async () => {
            if (remote.current !== account || account.signingOut || account.recovering) return;
            if (isVersionConflict(error)) {
              account.recovering = true;
              try {
                await account.saves;
                const latest = await account.repo.cargar();
                if (remote.current !== account || account.signingOut || !latest) return;
                publish(latest);
              } catch {
                return;
              } finally {
                account.recovering = false;
              }
            }
            setSaveError(null);
            for (const change of failed) {
              commit(change.mutator, change.onSuccess, change.background);
            }
          };
          setSaveError({ retry: () => void retry() });
          return;
        }
        if (remote.current !== account) return;
        account.pending.shift();
        onSuccess?.();
      });
      return true;
    },
    [publish],
  );

  useEffect(() => {
    if (!data || !stats || saveError || stats.stage <= data.maxStage) return;
    commit(
      (current) => stats.stage > current.maxStage
        ? new CuentaUsuario(current, today).alcanzarEtapa(stats.stage)
        : current,
      () => setCelebration(stats.stage),
      true,
    );
  }, [data, stats, today, saveError, commit]);

  const cuenta = useCallback((d: UserData) => CuentaUsuario.en(d, now()), [now]);

  const toggleTask = useCallback(
    (taskId: string) => {
      const current = dataRef.current;
      if (!current) return;
      const existing = new RegistroCompletados(current.completions).deTarea(taskId);
      if (existing) {
        if (existing.localDay !== today) return; // día cerrado: inmutable
        commit((d) => cuenta(d).quitarCompletado(existing.id));
      } else {
        const at = now();
        const id = newId("c");
        commit(
          (d) =>
            !d.tasks.some((task) => task.id === taskId) ||
            new RegistroCompletados(d.completions).deTarea(taskId)
              ? d
              : cuenta(d).registrarCompletado("task", taskId, id, at),
          () => setPlusOneKey((k) => k + 1),
        );
      }
    },
    [today, commit, now, cuenta],
  );

  const toggleHabit = useCallback(
    (habitId: string) => {
      const current = dataRef.current;
      if (!current) return;
      const habit = current.habits.find((h) => h.id === habitId);
      if (!habit || !Habito.desde(habit).estaProgramadoEn(today)) return;
      const existing = new RegistroCompletados(current.completions).deHabito(habitId, today);
      if (existing) {
        commit((d) => cuenta(d).quitarCompletado(existing.id));
      } else {
        const at = now();
        const id = newId("c");
        commit(
          (d) => {
            const day = localDayOf(at, d.timezone);
            const latest = d.habits.find((h) => h.id === habitId);
            if (
              !latest || !Habito.desde(latest).estaProgramadoEn(day) ||
              new RegistroCompletados(d.completions).deHabito(habitId, day)
            ) return d;
            return cuenta(d).registrarCompletado("habit", habitId, id, at);
          },
          () => setPlusOneKey((k) => k + 1),
        );
      }
    },
    [today, commit, now, cuenta],
  );

  const addTask: AppState["addTask"] = useCallback(
    (input, onSuccess) => {
      const createdAt = now().toISOString();
      const id = newId("task");
      return commit(
        (d) => d.tasks.some((task) => task.id === id) ? d : cuenta(d).agregarTarea(id, input, createdAt),
        onSuccess,
      );
    },
    [commit, now, cuenta],
  );

  const addHabit: AppState["addHabit"] = useCallback(
    (input, onSuccess) => {
      const createdAt = now().toISOString();
      const id = newId("habit");
      return commit(
        (d) => d.habits.some((habit) => habit.id === id) ? d : cuenta(d).agregarHabito(id, input, createdAt),
        onSuccess,
      );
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
      return commit(
        (d) => d.goals.some((goal) => goal.id === id) ? d : cuenta(d).agregarObjetivo(id, input, createdAt),
        onSuccess,
      );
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
      if (!data || saveError || weeks.length === 0) return;
      commit((current) => cuenta(current).marcarBonosVistos(weeks), undefined, true);
    },
    [data, saveError, cuenta, commit],
  );

  const register: AppState["register"] = useCallback(async (name, email, password) => {
    try {
      const client = getSupabase();
      if (!client) return "unconfigured";
      if (password.length < 8) return "save";
      const { data, error } = await client.auth.signUp({
        email: normalizeEmail(email),
        password,
        options: { data: { name: name.trim(), policy_accepted_at: new Date().toISOString() } },
      });
      if (error) {
        if (error.code === "email_address_invalid") return "invalid-email";
        return error.code === "user_already_exists" || /already registered/i.test(error.message)
          ? "exists" : "save";
      }
      if (!data.user) return "save";
      if (data.user.identities?.length === 0) return "exists";
      if (!data.session) return "confirm";
      return (await loadAccount(data.session.user)) ? "ok" : "save";
    } catch {
      return "save";
    }
  }, [loadAccount]);

  const login: AppState["login"] = useCallback(async (email, password) => {
    try {
      const client = getSupabase();
      if (!client) return "unconfigured";
      if (!password) return "invalid";
      const { data, error } = await client.auth.signInWithPassword({
        email: normalizeEmail(email), password,
      });
      if (error || !data.session) return "invalid";
      await loadAccount(data.session.user);
      return "ok";
    } catch {
      return "invalid";
    }
  }, [loadAccount]);

  const loginExample = useCallback(() => {
    const offset = getClockOffset();
    let example = loadUser(EXAMPLE_EMAIL);
    if (!example) {
      example = exampleUserData(new Date(Date.now() + offset * DAY_MS));
      saveUser(example, { ignoreSimulatedFailure: true });
    }
    setSession(EXAMPLE_EMAIL);
    demo.current = true;
    clearAccount();
    publish(example);
    setOffsetDays(offset);
    setLoadError(false);
    setHydrated(true);
  }, [clearAccount, publish]);

  const logout = useCallback(async () => {
    const account = remote.current;
    try {
      if (!demo.current) {
        if (account) {
          account.signingOut = true;
          await account.saves;
        }
        const result = await getSupabase()?.auth.signOut({ scope: "local" });
        if (result?.error) return false;
      }
      setSession(null);
      demo.current = false;
      clearAccount();
      setOffsetDays(0);
      return true;
    } catch {
      return false;
    } finally {
      if (account) account.signingOut = false;
    }
  }, [clearAccount]);

  const advanceDay = useCallback(() => {
    if (!demo.current) return;
    const next = offsetDays + 1;
    setClockOffset(next);
    setOffsetDays(next);
  }, [offsetDays]);

  const resetExample = useCallback(() => {
    if (!demo.current) return;
    setClockOffset(0);
    setOffsetDays(0);
    const example = exampleUserData(new Date());
    saveUser(example, { ignoreSimulatedFailure: true });
    setSaveError(null);
    publish(example);
  }, [publish]);

  const value: AppState = {
    hydrated,
    loadError,
    retryLoad: () => setLoadAttempt((attempt) => attempt + 1),
    isExample: demo.current && data !== null,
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
    simulateFailure: () => {
      if (demo.current) simulateNextSaveFailure();
    },
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp debe usarse dentro de AppProvider");
  return ctx;
}
