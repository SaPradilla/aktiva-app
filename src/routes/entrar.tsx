import { useEffect, useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError, FieldLabel } from "@/components/constancia/Field";
import { PublicShell } from "@/components/constancia/PublicShell";
import { LoadErrorNotice } from "@/components/constancia/LoadError";
import { useApp } from "@/lib/app-store";

export const Route = createFileRoute("/entrar")({
  head: () => ({
    meta: [
      { title: "Inicia sesión — AKTIVA" },
      { name: "description", content: "Entra a AKTIVA y retoma tus tareas, hábitos y objetivos donde los dejaste." },
      { property: "og:title", content: "Inicia sesión — AKTIVA" },
      { property: "og:description", content: "Retoma tu progreso en AKTIVA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Entrar,
});

function Entrar() {
  const { hydrated, data, login, loginExample, loadError } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (hydrated && data) navigate({ to: "/hoy" });
  }, [hydrated, data, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !hydrated) return;
    let eErr = "";
    let pErr = "";
    if (!email.trim()) eErr = "Escribe tu correo.";
    if (!password) pErr = "Escribe tu contraseña.";
    if (!eErr && !pErr) {
      setSubmitting(true);
      const result = await login(email, password);
      setSubmitting(false);
      if (result === "invalid") eErr = "Correo o contraseña incorrectos.";
      if (result === "unconfigured") eErr = "El servidor no está configurado. Puedes usar la cuenta de ejemplo.";
    }
    setEmailError(eErr);
    setPasswordError(pErr);
    if (eErr) document.getElementById("login-email")?.focus();
    else if (pErr) document.getElementById("login-password")?.focus();
  };

  return (
    <PublicShell title="Qué bueno verte" subtitle="Entra para seguir donde lo dejaste.">
      <form onSubmit={submit} noValidate className="space-y-5">
        <div>
          <FieldLabel htmlFor="login-email">Correo</FieldLabel>
          <Input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            aria-invalid={!!emailError}
            aria-describedby={emailError ? "login-email-error" : undefined}
          />
          <FieldError id="login-email-error">{emailError}</FieldError>
        </div>
        <div>
          <FieldLabel htmlFor="login-password">Contraseña</FieldLabel>
          <Input
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? "login-password-error" : undefined}
          />
          <FieldError id="login-password-error">{passwordError}</FieldError>
        </div>
        {loadError && <LoadErrorNotice />}
        <Button type="submit" size="lg" className="w-full" disabled={submitting || !hydrated}>
          Entrar
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          disabled={submitting}
          onClick={() => {
            loginExample();
            navigate({ to: "/hoy" });
          }}
        >
          Entrar con el usuario de ejemplo
        </Button>
        <p className="text-center">
          ¿Aún no tienes cuenta?{" "}
          <Link to="/" className="font-bold text-foreground underline underline-offset-4">
            Crea una cuenta
          </Link>
        </p>
      </form>
    </PublicShell>
  );
}
