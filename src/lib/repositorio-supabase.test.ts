import { describe, expect, it, vi } from "vitest";
import { RepositorioSupabase } from "./repositorio-supabase";
import { emptyUserData } from "./seed";
import { SaveError } from "./storage";

const document = emptyUserData("Ana", "ana@example.test");

function fakeClient() {
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn();
  const client = { from, rpc } as unknown as ConstructorParameters<typeof RepositorioSupabase>[0];
  return { repo: new RepositorioSupabase(client, "user-1"), from, eq, maybeSingle, rpc };
}

describe("RepositorioSupabase", () => {
  it("loads the caller's document and uses its version", async () => {
    const { repo, from, eq, maybeSingle, rpc } = fakeClient();
    maybeSingle.mockResolvedValue({ data: { data: document, version: 4 }, error: null });
    rpc.mockResolvedValue({ data: 5, error: null });

    await expect(repo.cargar()).resolves.toEqual(document);
    await repo.guardar(document);

    expect(from).toHaveBeenCalledWith("user_data");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(rpc).toHaveBeenCalledWith("save_user_data", {
      p_data: document,
      p_expected_version: 4,
    });
  });

  it("returns null when the user has no document", async () => {
    const { repo, maybeSingle } = fakeClient();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(repo.cargar()).resolves.toBeNull();
  });

  it("increments the expected version after each successful save", async () => {
    const { repo, rpc } = fakeClient();
    rpc.mockResolvedValueOnce({ data: 1, error: null }).mockResolvedValueOnce({ data: 2, error: null });
    await repo.guardar(document);
    await repo.guardar(document);

    expect(rpc.mock.calls.map(([, args]) => args.p_expected_version)).toEqual([0, 1]);
  });

  it("maps a conflict to SaveError and keeps the expected version", async () => {
    const { repo, rpc } = fakeClient();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001" } })
      .mockResolvedValueOnce({ data: 1, error: null });
    await expect(repo.guardar(document)).rejects.toBeInstanceOf(SaveError);
    await repo.guardar(document);
    expect(rpc.mock.calls.map(([, args]) => args.p_expected_version)).toEqual([0, 0]);
  });

  it("maps transport and PostgREST errors to SaveError", async () => {
    const { repo, rpc, maybeSingle } = fakeClient();
    rpc.mockRejectedValue(new TypeError("Failed to fetch"));
    maybeSingle.mockResolvedValue({ data: null, error: { message: "Network unavailable" } });
    await expect(repo.guardar(document)).rejects.toBeInstanceOf(SaveError);
    await expect(repo.cargar()).rejects.toBeInstanceOf(SaveError);
  });
});
