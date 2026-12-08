import type { SupabaseClient } from "@supabase/supabase-js";
import type { RepositorioUsuario } from "./repositorio-usuario";
import { SaveError } from "./storage";
import type { UserData } from "./types";

export class RepositorioSupabase implements RepositorioUsuario {
  private version = 0;

  constructor(
    private readonly cliente: Pick<SupabaseClient, "from" | "rpc">,
    private readonly idUsuario: string,
  ) {}

  async cargar(): Promise<UserData | null> {
    try {
      const { data, error } = await this.cliente
        .from("user_data")
        .select("data, version")
        .eq("user_id", this.idUsuario)
        .maybeSingle<{ data: UserData; version: number }>();
      if (error) throw error;
      this.version = data?.version ?? 0;
      return data?.data ?? null;
    } catch (cause) {
      throw new SaveError("No se pudieron cargar los datos", { cause });
    }
  }

  async guardar(datos: UserData): Promise<void> {
    try {
      const { data, error } = await this.cliente.rpc("save_user_data", {
        p_data: datos,
        p_expected_version: this.version,
      });
      if (error) throw error;
      if (data !== this.version + 1) throw new Error("Versión de guardado inesperada");
      this.version = data;
    } catch (cause) {
      throw new SaveError("No se pudieron guardar los datos", { cause });
    }
  }
}
