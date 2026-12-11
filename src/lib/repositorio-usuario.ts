import type { UserData } from "./types";

export interface RepositorioUsuario {
  cargar(): Promise<UserData | null>;
  guardar(datos: UserData): Promise<void>;
}
