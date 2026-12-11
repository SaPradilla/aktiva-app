// Persistencia del prototipo en localStorage (solo navegador).
import type { UserData } from "./types";
import type { RepositorioUsuario } from "./repositorio-usuario";
import { EXAMPLE_EMAIL } from "./seed";

export class SaveError extends Error {}

export class RepositorioLocal implements RepositorioUsuario {
  private static readonly PREFIJO_USUARIO = "constancia:user:";
  private static readonly CLAVE_SESION = "constancia:session";
  private static readonly CLAVE_RELOJ = "constancia:clock";

  private fallarSiguienteGuardado = false;

  constructor(private readonly almacen: () => Storage = () => localStorage) {}

  async cargar(): Promise<UserData | null> {
    return this.cargarUsuario(EXAMPLE_EMAIL);
  }

  async guardar(datos: UserData): Promise<void> {
    this.guardarUsuario(datos);
  }

  static normalizarCorreo(correo: string): string {
    return correo.trim().toLowerCase();
  }

  private claveUsuario(correo: string): string {
    return RepositorioLocal.PREFIJO_USUARIO + RepositorioLocal.normalizarCorreo(correo);
  }

  simularFalloSiguienteGuardado(): void {
    this.fallarSiguienteGuardado = true;
  }

  existeUsuario(correo: string): boolean {
    return this.almacen().getItem(this.claveUsuario(correo)) !== null;
  }

  cargarUsuario(correo: string): UserData | null {
    const raw = this.almacen().getItem(this.claveUsuario(correo));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserData;
    } catch {
      return null;
    }
  }

  guardarUsuario(datos: UserData, opts: { ignoreSimulatedFailure?: boolean } = {}): void {
    if (this.fallarSiguienteGuardado && !opts.ignoreSimulatedFailure) {
      this.fallarSiguienteGuardado = false;
      throw new SaveError("Fallo de guardado simulado");
    }
    try {
      this.almacen().setItem(this.claveUsuario(datos.email), JSON.stringify(datos));
    } catch {
      throw new SaveError("No se pudo escribir en el almacenamiento");
    }
  }

  sesion(): string | null {
    return this.almacen().getItem(RepositorioLocal.CLAVE_SESION);
  }

  cambiarSesion(correo: string | null): void {
    if (correo)
      this.almacen().setItem(
        RepositorioLocal.CLAVE_SESION,
        RepositorioLocal.normalizarCorreo(correo),
      );
    else this.almacen().removeItem(RepositorioLocal.CLAVE_SESION);
  }

  desfaseReloj(): number {
    const n = Number(this.almacen().getItem(RepositorioLocal.CLAVE_RELOJ) ?? "0");
    return Number.isFinite(n) ? n : 0;
  }

  cambiarDesfaseReloj(dias: number): void {
    if (dias === 0) this.almacen().removeItem(RepositorioLocal.CLAVE_RELOJ);
    else this.almacen().setItem(RepositorioLocal.CLAVE_RELOJ, String(dias));
  }
}

export const repositorio = new RepositorioLocal();

export function simulateNextSaveFailure() {
  repositorio.simularFalloSiguienteGuardado();
}

export function normalizeEmail(email: string) {
  return RepositorioLocal.normalizarCorreo(email);
}

export function userExists(email: string): boolean {
  return repositorio.existeUsuario(email);
}

export function loadUser(email: string): UserData | null {
  return repositorio.cargarUsuario(email);
}

export function saveUser(data: UserData, opts: { ignoreSimulatedFailure?: boolean } = {}) {
  repositorio.guardarUsuario(data, opts);
}

export function getSession(): string | null {
  return repositorio.sesion();
}

export function setSession(email: string | null) {
  repositorio.cambiarSesion(email);
}

export function getClockOffset(): number {
  return repositorio.desfaseReloj();
}

export function setClockOffset(days: number) {
  repositorio.cambiarDesfaseReloj(days);
}
