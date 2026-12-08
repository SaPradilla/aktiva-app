import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SaveErrorNotice } from "@/components/constancia/SaveError";
import { AppProvider, useApp } from "@/lib/app-store";
import { emptyUserData } from "@/lib/seed";

const { getSession, onAuthStateChange, from, rpc, maybeSingle } = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ auth: { getSession, onAuthStateChange } }),
  supabaseForUser: () => ({ from, rpc }),
}));

const document = emptyUserData("Ana", "ana@example.test");
const user = { id: "user-1", email: document.email, user_metadata: { name: document.name } };

function Account() {
  const app = useApp();
  if (!app.hydrated) return <p>Cargando…</p>;
  return (
    <>
      <p>{app.data?.name}</p>
      <p>{app.data?.timezone}</p>
      <button onClick={() => app.updateProfile({ name: "Lucía" })}>Cambiar nombre</button>
      <button onClick={() => app.updateProfile({ timezone: "America/Lima" })}>Cambiar zona</button>
      <SaveErrorNotice />
    </>
  );
}

describe("real-account saves", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    getSession.mockResolvedValue({ data: { session: { user } }, error: null });
    onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle }) }) });
    maybeSingle.mockResolvedValue({ data: { data: document, version: 1 }, error: null });
  });

  it("reverts optimistic changes on failure and retries queued changes in order", async () => {
    let rejectSave!: (error: Error) => void;
    rpc.mockReturnValueOnce(new Promise((_, reject) => { rejectSave = reject; }));
    render(<AppProvider><Account /></AppProvider>);
    await screen.findByText("Ana");

    fireEvent.click(screen.getByRole("button", { name: "Cambiar nombre" }));
    fireEvent.click(screen.getByRole("button", { name: "Cambiar zona" }));
    expect(screen.getByText("Lucía")).toBeInTheDocument();
    expect(screen.getByText("America/Lima")).toBeInTheDocument();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));

    await act(async () => rejectSave(new TypeError("Failed to fetch")));
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText(document.timezone)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);

    rpc.mockResolvedValueOnce({ data: 2, error: null }).mockResolvedValueOnce({ data: 3, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(3));
    expect(rpc).toHaveBeenNthCalledWith(2, "save_user_data", {
      p_data: { ...document, name: "Lucía" },
      p_expected_version: 1,
    });
    expect(rpc).toHaveBeenNthCalledWith(3, "save_user_data", {
      p_data: { ...document, name: "Lucía", timezone: "America/Lima" },
      p_expected_version: 2,
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
